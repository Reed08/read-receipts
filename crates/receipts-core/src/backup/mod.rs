//! iPhone backups made by Finder on any Mac.
//!
//! Only two of the phone's files are ever read from a backup: the Messages
//! database and the address book. Both are read (and, for an encrypted backup,
//! decrypted) straight into memory. Nothing is written anywhere, and nothing in
//! the backup folder is opened for writing or by SQLite. (The backup's own
//! property lists and index are read too, to describe it and find those two.)
//!
//! `crabapple` parses the keybag and checks the password. Its `Backup::open` is
//! deliberately not used: it writes the decrypted `Manifest.db` to a temporary
//! file, and opens an unencrypted one read-write.

mod contacts;
mod decrypt;

use std::fmt;
use std::fs::File;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Utc};

pub use contacts::BackupContacts;

use crate::stats::{Progress, StatsOptions, WrappedStats};
use crate::{RunContext, guard, people, source};

/// The two files, as iOS names them inside `HomeDomain`, with the file names
/// an unencrypted backup stores them under (the SHA-1 of `domain-path`).
pub const MESSAGES_PATH: &str = "Library/SMS/sms.db";
pub const MESSAGES_ID: &str = "3d0d7e5fb2ce288813306e4d4636395e047a3d28";
pub const ADDRESS_BOOK_PATH: &str = "Library/AddressBook/AddressBook.sqlitedb";
pub const ADDRESS_BOOK_ID: &str = "31bb7ba8914766d4ba40d6dfb6113c8b614be442";

/// The oldest iOS whose backups are supported.
const OLDEST_IOS: u32 = 13;

/// Why a backup couldn't be used. None of these carry a path, a name or
/// anything typed by the user.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum BackupError {
    #[error(transparent)]
    Guard(#[from] guard::GuardError),
    #[error("no permission to read iPhone backups (Full Disk Access)")]
    NoAccess,
    #[error("that folder isn't an iPhone backup")]
    NotABackup,
    #[error("this backup isn't finished")]
    Incomplete,
    #[error("this backup was made by a version of iOS that's too old")]
    TooOld,
    #[error("this backup has no Messages database")]
    NoMessages,
    #[error("this backup is encrypted and needs its password")]
    PasswordRequired,
    #[error("that password didn't unlock the backup")]
    WrongPassword,
    #[error("this backup looks damaged")]
    Damaged,
    #[error("this iPhone's Messages format isn't supported yet")]
    Unsupported,
}

impl BackupError {
    /// A stable code the front end turns into plain language.
    pub fn code(&self) -> &'static str {
        match self {
            BackupError::Guard(_) => "backup/blocked",
            BackupError::NoAccess => "backup/no-access",
            BackupError::NotABackup => "backup/not-a-backup",
            BackupError::Incomplete => "backup/incomplete",
            BackupError::TooOld => "backup/too-old",
            BackupError::NoMessages => "backup/no-messages",
            BackupError::PasswordRequired => "backup/password-required",
            BackupError::WrongPassword => "backup/wrong-password",
            BackupError::Damaged => "backup/damaged",
            BackupError::Unsupported => "backup/unsupported",
        }
    }
}

/// An I/O failure while reading a file that should be there.
fn io_error(e: &std::io::Error) -> BackupError {
    match e.kind() {
        ErrorKind::PermissionDenied => BackupError::NoAccess,
        _ => BackupError::Damaged,
    }
}

/// What a backup says about itself in its unencrypted property lists. The
/// device name is personal, so `Debug` leaves it out.
#[derive(Clone, Default, PartialEq, Eq)]
pub struct BackupInfo {
    pub device_name: Option<String>,
    pub ios_version: Option<String>,
    pub last_backup: Option<DateTime<Utc>>,
    pub encrypted: bool,
}

impl fmt::Debug for BackupInfo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("BackupInfo")
            .field("encrypted", &self.encrypted)
            .finish_non_exhaustive()
    }
}

/// An opened backup: everything needed to compute stats, all in memory.
pub struct BackupData {
    pub messages: source::Db,
    /// The phone's own contacts (not the Mac's).
    pub contacts: BackupContacts,
    pub encrypted: bool,
    /// The country of the phone's own number (`GB`), if the backup says.
    pub region: Option<String>,
}

impl BackupData {
    /// [`crate::compute_stats_from`] on this backup. Numbers saved without a
    /// country code are read as the phone's country's; `run.region` (the
    /// Mac's, which may be someone else's) is only the fallback.
    pub fn compute_stats(
        &self,
        opts: &StatsOptions,
        run: &RunContext<'_>,
        progress: &mut dyn FnMut(Progress),
    ) -> Result<WrappedStats, crate::Error> {
        let run = RunContext {
            region: self.region.as_deref().or(run.region),
            ..*run
        };
        crate::compute_stats_from(&self.messages, opts, &self.contacts, &run, progress)
    }
}

/// `Ok(true)` if there's something at `path`. A permission error is reported,
/// not mistaken for "not there".
fn exists(path: &Path) -> Result<bool, BackupError> {
    match std::fs::metadata(path) {
        Ok(_) => Ok(true),
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Ok(false),
        Err(e) => Err(io_error(&e)),
    }
}

/// A property list's top-level dictionary, or `None` if the file isn't there.
fn read_plist(path: &Path) -> Result<Option<plist::Dictionary>, BackupError> {
    guard::check_path(path)?;
    let file = match File::open(path) {
        Ok(f) => f,
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
            return Ok(None);
        }
        Err(e) => return Err(io_error(&e)),
    };
    plist::Value::from_reader(std::io::BufReader::new(file))
        .ok()
        .and_then(plist::Value::into_dictionary)
        .map(Some)
        .ok_or(BackupError::Damaged)
}

/// Read a backup's name, date and so on, without unlocking it.
pub fn inspect(dir: &Path) -> Result<BackupInfo, BackupError> {
    guard::check_path(dir)?;
    // A half-written list shouldn't hide the backup: opening it explains why.
    let tolerant = |name: &str| match read_plist(&dir.join(name)) {
        Err(BackupError::Damaged) => Ok(Some(plist::Dictionary::new())),
        other => other,
    };
    let info = tolerant("Info.plist")?;
    let manifest = tolerant("Manifest.plist")?;
    if info.is_none() && manifest.is_none() {
        return Err(BackupError::NotABackup);
    }
    let info = info.unwrap_or_default();
    let manifest = manifest.unwrap_or_default();
    let lockdown = manifest
        .get("Lockdown")
        .and_then(plist::Value::as_dictionary);
    let text = |in_info: &str, in_lockdown: &str| {
        info.get(in_info)
            .or_else(|| lockdown.and_then(|l| l.get(in_lockdown)))
            .and_then(plist::Value::as_string)
            .map(str::to_owned)
    };
    Ok(BackupInfo {
        device_name: text("Device Name", "DeviceName"),
        ios_version: text("Product Version", "ProductVersion"),
        last_backup: info
            .get("Last Backup Date")
            .or_else(|| manifest.get("Date"))
            .and_then(plist::Value::as_date)
            .map(|d| DateTime::<Utc>::from(std::time::SystemTime::from(d))),
        encrypted: manifest
            .get("IsEncrypted")
            .and_then(plist::Value::as_boolean)
            .unwrap_or(false),
    })
}

/// The backups inside `roots` (one subfolder each), newest first.
pub fn list_backups(roots: &[PathBuf]) -> Result<Vec<(PathBuf, BackupInfo)>, BackupError> {
    let mut found = Vec::new();
    for root in roots {
        guard::check_path(root)?;
        let entries = match std::fs::read_dir(root) {
            Ok(e) => e,
            Err(e) if e.kind() == ErrorKind::PermissionDenied => {
                return Err(BackupError::NoAccess);
            }
            // No folder means no backups have ever been made here.
            Err(_) => continue,
        };
        for path in entries.flatten().map(|e| e.path()) {
            // One folder that can't be read (say, copied from another account)
            // mustn't hide the rest. Missing Full Disk Access shows up above,
            // when the root itself can't be listed.
            if path.is_dir()
                && let Ok(info) = inspect(&path)
            {
                found.push((path, info));
            }
        }
    }
    found.sort_by(|(a_path, a), (b_path, b)| {
        b.last_backup
            .cmp(&a.last_backup)
            .then_with(|| a_path.cmp(b_path))
    });
    Ok(found)
}

/// Check that `dir` is a finished backup from a supported iOS.
fn check_usable(dir: &Path) -> Result<BackupInfo, BackupError> {
    guard::check_path(dir)?;
    if !exists(dir)? || !dir.is_dir() {
        return Err(BackupError::NotABackup);
    }
    let has_plist = exists(&dir.join("Manifest.plist"))?;
    if !has_plist && !exists(&dir.join("Info.plist"))? {
        return Err(BackupError::NotABackup);
    }
    let has_index = exists(&dir.join("Manifest.db"))?;
    // Before iOS 10 the index was `Manifest.mbdb`.
    if !has_index && exists(&dir.join("Manifest.mbdb"))? {
        return Err(BackupError::TooOld);
    }
    if !has_plist || !has_index {
        return Err(BackupError::Incomplete);
    }
    // Finder marks the backup "finished" last.
    let status = read_plist(&dir.join("Status.plist"))?.ok_or(BackupError::Incomplete)?;
    if status
        .get("SnapshotState")
        .and_then(plist::Value::as_string)
        .is_some_and(|s| s != "finished")
    {
        return Err(BackupError::Incomplete);
    }
    // Listing makes do with a damaged `Manifest.plist`, but here it decides
    // whether the backup is encrypted, so it has to be readable.
    read_plist(&dir.join("Manifest.plist"))?.ok_or(BackupError::Incomplete)?;
    let info = inspect(dir)?;
    let major = info
        .ios_version
        .as_deref()
        .and_then(|v| v.split('.').next())
        .and_then(|v| v.parse::<u32>().ok());
    if major.is_some_and(|m| m < OLDEST_IOS) {
        return Err(BackupError::TooOld);
    }
    Ok(info)
}

/// Where a backup keeps the file with this ID: `ab/abcdef…`.
fn file_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(&id[..2]).join(id)
}

/// Read one of the backup's files into memory, or `None` if it isn't there.
fn read_file(path: &Path) -> Result<Option<Vec<u8>>, BackupError> {
    guard::check_path(path)?;
    match std::fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(io_error(&e)),
    }
}

/// Whether an unencrypted backup's index lists this file.
fn index_lists(dir: &Path, relative_path: &str) -> bool {
    let Ok(Some(image)) = read_file(&dir.join("Manifest.db")) else {
        return false;
    };
    let Ok(index) = source::MemoryDb::open(image) else {
        return false;
    };
    index
        .query_row(
            "SELECT 1 FROM Files WHERE domain = 'HomeDomain' AND relativePath = ?1",
            [relative_path],
            |_| Ok(()),
        )
        .is_ok()
}

/// The country of the phone's own number. Only the country leaves this
/// function; the number is dropped.
fn phone_region(dir: &Path) -> Option<String> {
    let info = read_plist(&dir.join("Info.plist")).ok()??;
    people::region_of_number(info.get("Phone Number")?.as_string()?)
}

/// Open a backup, reading its messages and contacts into memory. `password` is
/// only needed (and only used) for an encrypted backup, and is never saved.
pub fn open_backup(dir: &Path, password: Option<&str>) -> Result<BackupData, BackupError> {
    let info = check_usable(dir)?;
    let (messages, address_book) = if info.encrypted {
        let password = password
            .filter(|p| !p.is_empty())
            .ok_or(BackupError::PasswordRequired)?;
        decrypt::read_files(dir, password)?
    } else {
        let messages = match read_file(&file_path(dir, MESSAGES_ID))? {
            Some(bytes) => bytes,
            // Listed but not there: only part of the backup is here.
            None if index_lists(dir, MESSAGES_PATH) => return Err(BackupError::Incomplete),
            None => return Err(BackupError::NoMessages),
        };
        // As below, an address book that can't be read isn't fatal.
        let address_book = read_file(&file_path(dir, ADDRESS_BOOK_ID)).unwrap_or(None);
        (messages, address_book)
    };
    let messages = source::Db::from_image(messages).map_err(|_| BackupError::Unsupported)?;
    // Like the Mac's Contacts, a missing or unreadable address book isn't
    // fatal: people show as numbers.
    let contacts = address_book
        .and_then(BackupContacts::from_image)
        .unwrap_or_default();
    tracing::info!(
        encrypted = info.encrypted,
        contacts = contacts.len(),
        "backup opened"
    );
    Ok(BackupData {
        messages,
        contacts,
        encrypted: info.encrypted,
        region: phone_region(dir),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_never_shows_the_device_name() {
        let info = BackupInfo {
            device_name: Some("Secret's iPhone".into()),
            ..Default::default()
        };
        assert!(!format!("{info:?}").contains("Secret"));
    }

    #[test]
    fn real_backup_folders_are_refused_without_being_read() {
        let real = Path::new("/Users/x/Library/Application Support/MobileSync/Backup");
        let blocked = BackupError::Guard(guard::GuardError::RealDataBlocked);
        assert_eq!(list_backups(&[real.to_path_buf()]), Err(blocked));
        assert!(matches!(
            inspect(&real.join("0000")),
            Err(BackupError::Guard(_))
        ));
        assert!(matches!(
            open_backup(&real.join("0000"), None),
            Err(BackupError::Guard(_))
        ));
    }
}
