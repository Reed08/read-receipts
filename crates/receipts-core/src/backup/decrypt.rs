//! Reading the two files out of an encrypted backup, entirely in memory.
//!
//! The format: `Manifest.plist` holds a keybag. The password unlocks the
//! keybag's class keys; a class key unwraps a file's own key; the file is
//! AES-256-CBC with a zero IV. `Manifest.db` (the index of files) is encrypted
//! the same way.

use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::Path;

use aes::Aes256;
use aes::cipher::{BlockModeDecrypt, KeyIvInit, block_padding::Pkcs7};
use aes_kw::{KeyInit, KwAes256};
use crabapple::Authentication;
use crabapple::backup::models::manifest::manifest_plist::{Manifest, ManifestData};
use crabapple::error::BackupError as CrabError;
use rusqlite::{Connection, OptionalExtension, params};
use zeroize::{Zeroize, Zeroizing};

use super::{ADDRESS_BOOK_PATH, BackupError, MESSAGES_PATH, file_path, read_file};
use crate::source::MemoryDb;

/// The unlocked keybag. The keys it holds are wiped when it's dropped.
/// (crabapple's own intermediate copies aren't, so don't promise that no trace
/// of a derived key is left in memory.)
struct Unlocked(Manifest);

impl Drop for Unlocked {
    fn drop(&mut self) {
        if let Some(key) = &mut self.0.main_decryption_key {
            key.zeroize();
        }
        for class in self.0.unlocked_class_keys.iter_mut().flatten() {
            class.1.key.zeroize();
        }
    }
}

/// Derive the key from the password (slow on purpose: several seconds for a
/// real backup) and unlock the keybag.
fn unlock(dir: &Path, password: &str) -> Result<Unlocked, BackupError> {
    let plist = dir.join("Manifest.plist");
    crate::guard::check_path(&plist)?;
    // crabapple's keybag parser indexes without checking, so a damaged file
    // can panic it.
    catch_unwind(AssertUnwindSafe(|| {
        let data = ManifestData::from_plist(&plist).map_err(|_| BackupError::Damaged)?;
        let mut auth = Authentication::Password(password.to_owned());
        let unlocked = Manifest::from_manifest_data(data, &auth);
        if let Authentication::Password(copy) = &mut auth {
            copy.zeroize();
        }
        unlocked.map(Unlocked).map_err(|e| match e {
            CrabError::PasswordOrKeyIncorrect => BackupError::WrongPassword,
            _ => BackupError::Damaged,
        })
    }))
    .unwrap_or(Err(BackupError::Damaged))
}

impl Unlocked {
    /// Unwrap a file's key with the key of its protection class. `blob` is the
    /// class number (4 bytes) followed by the wrapped key.
    fn file_key(&self, class: u32, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, BackupError> {
        let wrapped = blob.get(4..).ok_or(BackupError::Damaged)?;
        let class_key = self
            .0
            .get_class_key(class)
            .map_err(|_| BackupError::Damaged)?;
        let kek =
            KwAes256::new_from_slice(class_key.key.as_ref()).map_err(|_| BackupError::Damaged)?;
        let mut key = Zeroizing::new(vec![0u8; wrapped.len().saturating_sub(8)]);
        kek.unwrap_key(wrapped, &mut key)
            .map_err(|_| BackupError::Damaged)?;
        Ok(key)
    }

    /// The key for `Manifest.db`, whose class is stored in front of it.
    fn index_key(&self) -> Result<Zeroizing<Vec<u8>>, BackupError> {
        let blob: &[u8] = self
            .0
            .manifest_data
            .manifest_key
            .as_ref()
            .ok_or(BackupError::Damaged)?
            .as_ref();
        let class = blob
            .first_chunk::<4>()
            .map(|c| u32::from_le_bytes(*c))
            .ok_or(BackupError::Damaged)?;
        self.file_key(class, blob)
    }
}

/// Decrypt in place, so there's never a second copy of the file in memory.
fn decrypt(mut data: Vec<u8>, key: &[u8]) -> Result<Vec<u8>, BackupError> {
    data.truncate(data.len() - data.len() % 16);
    let cipher = cbc::Decryptor::<Aes256>::new_from_slices(key, &[0u8; 16])
        .map_err(|_| BackupError::Damaged)?;
    let len = cipher
        .decrypt_padded::<Pkcs7>(&mut data)
        .map_err(|_| BackupError::Damaged)?
        .len();
    data.truncate(len);
    Ok(data)
}

/// A file's protection class and wrapped key, from its record in the index (an
/// `NSKeyedArchiver` property list).
fn parse_record(record: &[u8]) -> Option<(u32, Vec<u8>)> {
    let root: plist::Value = plist::from_bytes(record).ok()?;
    let root = root.as_dictionary()?;
    let objects = root.get("$objects")?.as_array()?;
    let object = |v: &plist::Value| objects.get(usize::try_from(v.as_uid()?.get()).ok()?);
    let file = object(root.get("$top")?.as_dictionary()?.get("root")?)?.as_dictionary()?;
    let class = u32::try_from(file.get("ProtectionClass")?.as_unsigned_integer()?).ok()?;
    let key = object(file.get("EncryptionKey")?)?
        .as_dictionary()?
        .get("NS.data")?
        .as_data()?;
    Some((class, key.to_vec()))
}

/// Find a file in the index and decrypt it, or `None` if the index doesn't
/// list it. A file that's listed but not there means a partial backup.
fn read_entry(
    dir: &Path,
    keys: &Unlocked,
    index: &Connection,
    relative_path: &str,
) -> Result<Option<Vec<u8>>, BackupError> {
    let row: Option<(String, Vec<u8>)> = index
        .query_row(
            "SELECT fileID, file FROM Files WHERE domain = 'HomeDomain' AND relativePath = ?1",
            params![relative_path],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|_| BackupError::Damaged)?;
    let Some((id, record)) = row else {
        return Ok(None);
    };
    // The ID becomes part of a path, so it must be exactly a SHA-1.
    if id.len() != 40 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(BackupError::Damaged);
    }
    let (class, wrapped) = parse_record(&record).ok_or(BackupError::Damaged)?;
    let data = read_file(&file_path(dir, &id))?.ok_or(BackupError::Incomplete)?;
    decrypt(data, &keys.file_key(class, &wrapped)?).map(Some)
}

/// The decrypted Messages database and (if present) address book.
pub(super) fn read_files(
    dir: &Path,
    password: &str,
) -> Result<(Vec<u8>, Option<Vec<u8>>), BackupError> {
    let keys = unlock(dir, password)?;
    let encrypted = read_file(&dir.join("Manifest.db"))?.ok_or(BackupError::Incomplete)?;
    let image = decrypt(encrypted, &keys.index_key()?)?;
    let index = MemoryDb::open(image).map_err(|_| BackupError::Damaged)?;
    let messages = read_entry(dir, &keys, &index, MESSAGES_PATH)?.ok_or(BackupError::NoMessages)?;
    // A damaged address book isn't fatal; a damaged Messages database is.
    let address_book = read_entry(dir, &keys, &index, ADDRESS_BOOK_PATH).unwrap_or(None);
    Ok((messages, address_book))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn junk_records_and_ciphertext_are_errors_not_panics() {
        assert_eq!(parse_record(b"not a plist"), None);
        assert!(decrypt(vec![1; 40], &[0; 32]).is_err());
        assert!(decrypt(vec![1; 32], &[0; 5]).is_err());
        assert!(decrypt(Vec::new(), &[0; 32]).is_err());
    }
}
