//! Which iPhone backups the front end may pick from, and the one that's open.
//!
//! The opened backup (messages and contacts, in memory) is kept from unlocking
//! until the front end has its final stats, because leaving someone out means
//! computing again. The password isn't kept at all.
//!
//! Errors are codes (`backup/wrong-password`) for the front end to explain.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use chrono::SecondsFormat;
use receipts_core::backup::{self, BackupData, BackupError, BackupInfo};
use receipts_core::stats::{BackupEntry, BackupList, OpenedBackup};

/// The front end asked about a backup that isn't open.
const CLOSED: &str = "backup/closed";

#[derive(Default)]
pub struct Backups(Mutex<State>);

#[derive(Default)]
struct State {
    /// Every folder offered so far. A backup's id is its position here, so the
    /// front end never supplies a path.
    folders: Vec<PathBuf>,
    open: Option<(String, Arc<Mutex<BackupData>>)>,
    /// Bumped by every open and close, so an unlock that's been overtaken
    /// (the user went back while it ran) is thrown away.
    generation: u64,
}

fn code(e: BackupError) -> String {
    e.code().to_owned()
}

impl State {
    fn entry(&mut self, path: PathBuf, info: BackupInfo) -> BackupEntry {
        let index = match self.folders.iter().position(|f| *f == path) {
            Some(i) => i,
            None => {
                self.folders.push(path);
                self.folders.len() - 1
            }
        };
        BackupEntry {
            id: format!("b{index}"),
            device_name: info.device_name,
            ios_version: info.ios_version,
            last_backup: info
                .last_backup
                .map(|d| d.to_rfc3339_opts(SecondsFormat::Secs, true)),
            encrypted: info.encrypted,
        }
    }

    fn folder(&self, id: &str) -> Option<PathBuf> {
        let index: usize = id.strip_prefix('b')?.parse().ok()?;
        self.folders.get(index).cloned()
    }
}

impl Backups {
    fn state(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The backups in `roots`, newest first.
    pub fn list(&self, roots: &[PathBuf], using_fixture: bool) -> Result<BackupList, String> {
        let (needs_access, found) = match backup::list_backups(roots) {
            Ok(found) => (false, found),
            Err(BackupError::NoAccess) => (true, Vec::new()),
            Err(e) => return Err(code(e)),
        };
        let mut state = self.state();
        Ok(BackupList {
            needs_access,
            backups: found
                .into_iter()
                .map(|(path, info)| state.entry(path, info))
                .collect(),
            using_fixture,
        })
    }

    /// A folder the user picked in the native dialog.
    pub fn add_folder(&self, path: PathBuf) -> Result<BackupEntry, String> {
        let info = backup::inspect(&path).map_err(code)?;
        Ok(self.state().entry(path, info))
    }

    /// Unlock a backup and read it into memory, replacing any open one. Slow
    /// for an encrypted backup, so the lock isn't held while it runs.
    pub fn open(
        &self,
        id: &str,
        password: Option<&str>,
        tz: Option<&str>,
    ) -> Result<OpenedBackup, String> {
        let (path, generation) = {
            let mut state = self.state();
            let path = state.folder(id).ok_or(CLOSED)?;
            // Free the old one before reading another.
            state.open = None;
            state.generation += 1;
            (path, state.generation)
        };
        let data = backup::open_backup(&path, password).map_err(code)?;
        let years = receipts_core::available_years_in(&data.messages, tz)
            .map_err(|_| code(BackupError::Unsupported))?;
        let encrypted = data.encrypted;
        let mut state = self.state();
        if state.generation != generation {
            return Err(CLOSED.to_owned());
        }
        state.open = Some((id.to_owned(), Arc::new(Mutex::new(data))));
        Ok(OpenedBackup { years, encrypted })
    }

    /// The open backup with this id.
    pub fn get(&self, id: &str) -> Result<Arc<Mutex<BackupData>>, String> {
        match &self.state().open {
            Some((open, data)) if open == id => Ok(Arc::clone(data)),
            _ => Err(CLOSED.to_owned()),
        }
    }

    /// Forget the open backup, freeing its memory (once any compute that's
    /// still using it finishes).
    pub fn close(&self) {
        let mut state = self.state();
        state.open = None;
        state.generation += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use synth_db::backup::PASSWORD;

    fn fixtures(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("backups-test-{}-{name}", std::process::id()));
        synth_db::generate(&dir).unwrap();
        dir
    }

    #[test]
    fn lists_opens_and_closes_by_id() {
        let dir = fixtures("flow");
        let backups = Backups::default();
        let list = backups.list(std::slice::from_ref(&dir), true).unwrap();
        assert!(!list.needs_access && list.using_fixture);
        assert_eq!(list.backups.len(), 2);
        let locked = list.backups.iter().find(|b| b.encrypted).unwrap();
        let plain = list.backups.iter().find(|b| !b.encrypted).unwrap();
        // Listing again keeps the same ids.
        let again = backups.list(std::slice::from_ref(&dir), true).unwrap();
        assert!(again.backups == list.backups);

        // Nothing is open yet.
        assert_eq!(backups.get(&plain.id).err().unwrap(), CLOSED);
        assert_eq!(
            backups.open(&locked.id, None, None).unwrap_err(),
            "backup/password-required"
        );
        assert_eq!(
            backups.open(&locked.id, Some("nope"), None).unwrap_err(),
            "backup/wrong-password"
        );
        let opened = backups.open(&locked.id, Some(PASSWORD), None).unwrap();
        assert!(opened.encrypted && !opened.years.is_empty());
        assert!(backups.get(&locked.id).is_ok());
        assert!(backups.get(&plain.id).is_err());

        // Opening another replaces it; closing forgets it.
        backups.open(&plain.id, None, None).unwrap();
        assert!(backups.get(&locked.id).is_err());
        backups.close();
        assert!(backups.get(&plain.id).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn only_offered_ids_work() {
        let backups = Backups::default();
        for id in ["", "b0", "0", "b-1", "/etc", "../backup"] {
            assert_eq!(backups.open(id, None, None).unwrap_err(), CLOSED, "{id}");
        }
    }

    #[test]
    fn a_picked_folder_must_be_a_backup() {
        let dir = fixtures("picked");
        let backups = Backups::default();
        assert_eq!(
            backups.add_folder(dir.clone()).err().unwrap(),
            "backup/not-a-backup"
        );
        let entry = backups.add_folder(dir.join("backup")).unwrap();
        assert!(backups.open(&entry.id, None, None).is_ok());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
