//! Synthetic iPhone backups, laid out like Finder's: the property lists, the
//! `Manifest.db` index and the two files the app reads, optionally encrypted.
//!
//! Test data only. The encrypted form uses fixed keys and almost no PBKDF2
//! rounds so tests are fast.

use std::path::{Path, PathBuf};

use aes_kw::{KeyInit, KwAes256};
use crabapple::backup::crypto::{aes_encrypt_cbc_with_padding, derive_key_from_password};
use crabapple::backup::models::keyring::EncryptionKey;
use imessage_database::rusqlite::{Connection, params};
use plist::{Dictionary, Uid, Value};

use crate::FakeCard;

pub const BACKUP_DIR: &str = "backup";
pub const ENCRYPTED_BACKUP_DIR: &str = "backup-encrypted";
pub const PASSWORD: &str = "fixture";
pub const DEVICE_NAME: &str = "Made-up iPhone";
/// The phone's own number, as `Info.plist` writes it (a fictional 555 number).
pub const PHONE_NUMBER: &str = "+1 (201) 555-0100";

pub const MESSAGES_PATH: &str = "Library/SMS/sms.db";
pub const MESSAGES_ID: &str = "3d0d7e5fb2ce288813306e4d4636395e047a3d28";
pub const ADDRESS_BOOK_PATH: &str = "Library/AddressBook/AddressBook.sqlitedb";
pub const ADDRESS_BOOK_ID: &str = "31bb7ba8914766d4ba40d6dfb6113c8b614be442";

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

/// The protection class the fixture puts everything in.
const CLASS: u32 = 3;
const CLASS_KEY: [u8; 32] = [0x11; 32];
const INDEX_KEY: [u8; 32] = [0x22; 32];
const DPSL: &[u8] = b"made-up-first-salt--";
const SALT: &[u8] = b"made-up-second-salt-";
const ROUNDS: u32 = 2;

/// One file inside a backup's `HomeDomain`.
pub struct BackupFile {
    pub path: &'static str,
    pub id: &'static str,
    pub bytes: Vec<u8>,
}

pub struct Backup<'a> {
    pub files: &'a [BackupFile],
    /// `Some` encrypts the backup.
    pub password: Option<&'a str>,
    pub device_name: &'a str,
    pub ios_version: &'a str,
}

/// An iPhone's Messages database: `chat_db`'s contents, in WAL mode.
pub fn phone_messages(chat_db: &Path, scratch: &Path) -> Result<Vec<u8>> {
    let copy = scratch.join("sms.tmp");
    std::fs::copy(chat_db, &copy)?;
    let conn = Connection::open(&copy)?;
    conn.pragma_update(None, "journal_mode", "wal")?;
    conn.close().map_err(|(_, e)| e)?; // commits the WAL into the file
    let bytes = std::fs::read(&copy)?;
    std::fs::remove_file(&copy)?;
    Ok(bytes)
}

/// An `AddressBook.sqlitedb` holding these cards.
pub fn address_book(cards: &[FakeCard], scratch: &Path) -> Result<Vec<u8>> {
    let path = scratch.join("ab.tmp");
    let _ = std::fs::remove_file(&path);
    let conn = Connection::open(&path)?;
    conn.execute_batch(
        "CREATE TABLE ABPerson (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, First TEXT,
             Last TEXT, Middle TEXT, Organization TEXT, Nickname TEXT);
         CREATE TABLE ABMultiValue (UID INTEGER PRIMARY KEY, record_id INTEGER,
             property INTEGER, identifier INTEGER, label INTEGER, value TEXT);",
    )?;
    for card in cards {
        conn.execute(
            "INSERT INTO ABPerson (First, Last, Nickname) VALUES (?1, ?2, ?3)",
            params![card.given_name, card.family_name, card.nickname],
        )?;
        let person = conn.last_insert_rowid();
        let values = card
            .phones
            .iter()
            .map(|v| (3, v))
            .chain(card.emails.iter().map(|v| (4, v)));
        for (property, value) in values {
            conn.execute(
                "INSERT INTO ABMultiValue (record_id, property, value) VALUES (?1, ?2, ?3)",
                params![person, property, value],
            )?;
        }
    }
    conn.close().map_err(|(_, e)| e)?;
    let bytes = std::fs::read(&path)?;
    std::fs::remove_file(&path)?;
    Ok(bytes)
}

fn wrap(kek: &[u8], key: &[u8]) -> Result<Vec<u8>> {
    let kek = KwAes256::new_from_slice(kek).map_err(|_| "bad key length")?;
    let mut out = vec![0u8; key.len() + 8];
    kek.wrap_key(key, &mut out).map_err(|_| "key wrap failed")?;
    Ok(out)
}

fn encrypt(data: &[u8], key: &[u8]) -> Result<Vec<u8>> {
    Ok(aes_encrypt_cbc_with_padding(
        data,
        &EncryptionKey::from(key.to_vec()),
    )?)
}

/// A class number followed by a key wrapped with that class's key.
fn wrapped_with_class(key: &[u8]) -> Result<Vec<u8>> {
    let mut out = CLASS.to_le_bytes().to_vec();
    out.extend(wrap(&CLASS_KEY, key)?);
    Ok(out)
}

/// The keybag: tag, length, value. Bag-wide entries first, then each class.
fn keybag(password: &str) -> Result<Vec<u8>> {
    let master = derive_key_from_password(password.as_bytes(), DPSL, ROUNDS, SALT, ROUNDS)?;
    let wrapped = wrap(master.as_ref(), &CLASS_KEY)?;
    let word = u32::to_be_bytes;
    let entries: [(&[u8; 4], &[u8]); 12] = [
        (b"TYPE", &word(1)),
        (b"UUID", &[1; 16]),
        (b"WRAP", &word(0)),
        (b"DPSL", DPSL),
        (b"DPIC", &word(ROUNDS)),
        (b"SALT", SALT),
        (b"ITER", &word(ROUNDS)),
        (b"UUID", &[2; 16]),
        (b"CLAS", &word(CLASS)),
        (b"WRAP", &word(2)),
        (b"KTYP", &word(0)),
        (b"WPKY", &wrapped),
    ];
    let mut out = Vec::new();
    for (tag, value) in entries {
        out.extend_from_slice(tag);
        out.extend(word(value.len() as u32));
        out.extend_from_slice(value);
    }
    Ok(out)
}

fn dict(entries: Vec<(&str, Value)>) -> Value {
    Value::Dictionary(
        entries
            .into_iter()
            .map(|(k, v)| (k.to_owned(), v))
            .collect::<Dictionary>(),
    )
}

/// A file's record in `Manifest.db`: an `NSKeyedArchiver` property list.
fn record(size: usize, key: Option<Vec<u8>>) -> Result<Vec<u8>> {
    let mut file = vec![
        ("ProtectionClass", Value::from(CLASS)),
        ("Size", Value::from(size as u64)),
    ];
    let mut objects = vec![Value::from("$null")];
    if let Some(key) = key {
        file.push(("EncryptionKey", Value::Uid(Uid::new(2))));
        objects.push(dict(file));
        objects.push(dict(vec![("NS.data", Value::Data(key))]));
    } else {
        objects.push(dict(file));
    }
    let root = dict(vec![
        ("$archiver", Value::from("NSKeyedArchiver")),
        ("$top", dict(vec![("root", Value::Uid(Uid::new(1)))])),
        ("$objects", Value::Array(objects)),
    ]);
    let mut out = Vec::new();
    root.to_writer_binary(&mut out)?;
    Ok(out)
}

/// Write one backup into `dir`, replacing what's there.
pub fn write_backup(dir: &Path, backup: &Backup<'_>) -> Result<()> {
    let _ = std::fs::remove_dir_all(dir);
    std::fs::create_dir_all(dir)?;
    let encrypted = backup.password.is_some();
    let date = Value::Date(
        std::time::SystemTime::UNIX_EPOCH
            .checked_add(std::time::Duration::from_secs(1_796_400_000))
            .ok_or("bad date")?
            .into(),
    );

    let index_path: PathBuf = dir.join("Manifest.db");
    let index = Connection::open(&index_path)?;
    index.execute_batch(
        "CREATE TABLE Files (fileID TEXT PRIMARY KEY, domain TEXT, relativePath TEXT,
             flags INTEGER, file BLOB);",
    )?;
    for (i, file) in backup.files.iter().enumerate() {
        let (stored, wrapped) = if encrypted {
            let key = [0x40 + i as u8; 32];
            (encrypt(&file.bytes, &key)?, Some(wrapped_with_class(&key)?))
        } else {
            (file.bytes.clone(), None)
        };
        index.execute(
            "INSERT INTO Files VALUES (?1, 'HomeDomain', ?2, 1, ?3)",
            params![file.id, file.path, record(file.bytes.len(), wrapped)?],
        )?;
        let folder = dir.join(&file.id[..2]);
        std::fs::create_dir_all(&folder)?;
        std::fs::write(folder.join(file.id), stored)?;
    }
    index.close().map_err(|(_, e)| e)?;

    let mut manifest = vec![
        ("IsEncrypted", Value::from(encrypted)),
        ("Date", date.clone()),
        ("Applications", dict(vec![])),
        (
            "Lockdown",
            dict(vec![
                ("BuildVersion", Value::from("22B83")),
                ("DeviceName", Value::from(backup.device_name)),
                ("ProductType", Value::from("iPhone0,0")),
                ("ProductVersion", Value::from(backup.ios_version)),
                ("SerialNumber", Value::from("MADEUP000000")),
                ("UniqueDeviceID", Value::from("00000000-made-up")),
            ]),
        ),
    ];
    if let Some(password) = backup.password {
        manifest.push(("BackupKeyBag", Value::Data(keybag(password)?)));
        manifest.push(("ManifestKey", Value::Data(wrapped_with_class(&INDEX_KEY)?)));
        let plain = std::fs::read(&index_path)?;
        std::fs::write(&index_path, encrypt(&plain, &INDEX_KEY)?)?;
    }
    dict(manifest).to_file_binary(dir.join("Manifest.plist"))?;
    dict(vec![
        ("Device Name", Value::from(backup.device_name)),
        ("Product Version", Value::from(backup.ios_version)),
        ("Phone Number", Value::from(PHONE_NUMBER)),
        ("Last Backup Date", date),
    ])
    .to_file_xml(dir.join("Info.plist"))?;
    dict(vec![("SnapshotState", Value::from("finished"))])
        .to_file_binary(dir.join("Status.plist"))?;
    Ok(())
}

/// The two fixture backups, `backup/` and `backup-encrypted/`, holding the
/// synthetic messages and contacts.
pub fn write_fixtures(dir: &Path, chat_db: &Path, cards: &[FakeCard]) -> Result<()> {
    let files = [
        BackupFile {
            path: MESSAGES_PATH,
            id: MESSAGES_ID,
            bytes: phone_messages(chat_db, dir)?,
        },
        BackupFile {
            path: ADDRESS_BOOK_PATH,
            id: ADDRESS_BOOK_ID,
            bytes: address_book(cards, dir)?,
        },
    ];
    for (name, password) in [(BACKUP_DIR, None), (ENCRYPTED_BACKUP_DIR, Some(PASSWORD))] {
        write_backup(
            &dir.join(name),
            &Backup {
                files: &files,
                password,
                device_name: DEVICE_NAME,
                ios_version: "18.1",
            },
        )?;
    }
    Ok(())
}
