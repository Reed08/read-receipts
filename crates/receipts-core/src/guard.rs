//! Data-path guard. Debug builds refuse to touch the real Messages database,
//! the real address book or real iPhone backups unless `IMW_ALLOW_REAL_DATA=1`
//! is set, and default to the synthetic fixtures instead.

use std::path::{Component, Path, PathBuf};

pub const ENV_DB_PATH: &str = "IMW_DB_PATH";
pub const ENV_ALLOW_REAL: &str = "IMW_ALLOW_REAL_DATA";

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum GuardError {
    #[error("debug builds don't read real Messages, Contacts or backup data; use the fixtures")]
    RealDataBlocked,
    #[error("could not find the home directory")]
    NoHome,
}

/// `true` when `IMW_ALLOW_REAL_DATA=1` (never set during development).
pub fn real_data_allowed() -> bool {
    std::env::var(ENV_ALLOW_REAL).is_ok_and(|v| v == "1")
}

/// Should this build read real data? Release builds always do; debug builds
/// only with the explicit opt-in.
pub fn use_real_data() -> bool {
    !cfg!(debug_assertions) || real_data_allowed()
}

/// `true` if `path` points into `Library/Messages`, the AddressBook store or
/// the iPhone backup folder (`Application Support/MobileSync`).
/// Purely lexical: never touches the file system.
pub fn is_real_data_path(path: &Path) -> bool {
    let parts: Vec<String> = path
        .components()
        .filter_map(|c| match c {
            Component::Normal(s) => Some(s.to_string_lossy().to_lowercase()),
            _ => None,
        })
        .collect();
    parts.windows(2).any(|w| {
        w[0] == "library" && w[1] == "messages"
            || w[0] == "application support" && (w[1] == "addressbook" || w[1] == "mobilesync")
    })
}

/// Refuse real-data paths in debug builds without the opt-in.
pub fn check_path(path: &Path) -> Result<(), GuardError> {
    check_path_with(path, use_real_data())
}

/// Checks the path as given, then (if it exists) with symlinks resolved, so
/// a link to the real database is caught too. A path that is already
/// lexically real is refused before anything touches the file system.
///
/// Known limit: a *hard* link to the real database can't be told apart by
/// path. Detecting it would mean stat-ing the real Messages folder, which
/// development must not do; creating one needs Full Disk Access anyway.
fn check_path_with(path: &Path, allow_real: bool) -> Result<(), GuardError> {
    if allow_real {
        return Ok(());
    }
    if is_real_data_path(path) {
        return Err(GuardError::RealDataBlocked);
    }
    if let Ok(resolved) = std::fs::canonicalize(path)
        && is_real_data_path(&resolved)
    {
        return Err(GuardError::RealDataBlocked);
    }
    Ok(())
}

/// The synthetic fixture, relative to this crate's source tree.
pub fn fixture_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures")
}

pub fn fixture_db_path() -> PathBuf {
    fixture_dir().join("synthetic.db")
}

/// The folders that hold iPhone backups, one subfolder per device: Finder's
/// in release builds (or with the opt-in), else the fixtures folder, whose
/// `backup/` and `backup-encrypted/` are synthetic backups.
pub fn backup_roots() -> Vec<PathBuf> {
    if use_real_data() {
        imessage_database::util::dirs::default_backup_roots()
    } else {
        vec![fixture_dir()]
    }
}

/// Which database to open:
/// `IMW_DB_PATH` if set; otherwise the real `~/Library/Messages/chat.db` in
/// release builds (or with the opt-in), else the synthetic fixture.
pub fn resolve_db_path() -> Result<PathBuf, GuardError> {
    let path = match std::env::var_os(ENV_DB_PATH) {
        Some(p) => PathBuf::from(p),
        None if use_real_data() => std::env::home_dir()
            .ok_or(GuardError::NoHome)?
            .join("Library/Messages/chat.db"),
        None => fixture_db_path(),
    };
    check_path(&path)?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spots_real_paths() {
        assert!(is_real_data_path(Path::new(
            "/Users/x/Library/Messages/chat.db"
        )));
        assert!(is_real_data_path(Path::new(
            "~/library/messages/chat.db-wal"
        )));
        assert!(is_real_data_path(Path::new(
            "/Users/x/Library/Application Support/AddressBook/Sources/a.abcddb"
        )));
        assert!(is_real_data_path(Path::new(
            "/Users/x/Library/Application Support/MobileSync/Backup/0000/Manifest.db"
        )));
        assert!(is_real_data_path(Path::new(
            "/Users/x/library/application support/mobilesync"
        )));
        assert!(!is_real_data_path(Path::new("fixtures/backup/Manifest.db")));
        assert!(!is_real_data_path(Path::new("fixtures/synthetic.db")));
        assert!(!is_real_data_path(Path::new("/tmp/messages/library.db")));
    }

    #[test]
    fn blocks_without_opt_in() {
        let real = Path::new("/Users/x/Library/Messages/chat.db");
        assert_eq!(
            check_path_with(real, false),
            Err(GuardError::RealDataBlocked)
        );
        assert_eq!(check_path_with(real, true), Ok(()));
        assert_eq!(
            check_path_with(Path::new("fixtures/synthetic.db"), false),
            Ok(())
        );
    }

    #[test]
    fn symlinks_into_real_folders_are_blocked() {
        // A stand-in folder structure inside the temp dir; nothing real is touched.
        let base = std::env::temp_dir().join(format!("guard-test-{}", std::process::id()));
        let fake_real = base.join("home/Library/Messages");
        std::fs::create_dir_all(&fake_real).unwrap();
        std::fs::write(fake_real.join("chat.db"), b"not a database").unwrap();
        let link = base.join("innocent.sqlite");
        let _ = std::fs::remove_file(&link);
        std::os::unix::fs::symlink(fake_real.join("chat.db"), &link).unwrap();
        let dir_link = base.join("innocent-dir");
        let _ = std::fs::remove_file(&dir_link);
        std::os::unix::fs::symlink(&fake_real, &dir_link).unwrap();

        assert_eq!(
            check_path_with(&link, false),
            Err(GuardError::RealDataBlocked)
        );
        assert_eq!(
            check_path_with(&dir_link.join("chat.db"), false),
            Err(GuardError::RealDataBlocked)
        );
        assert_eq!(check_path_with(&link, true), Ok(()));
        let plain = base.join("plain.db");
        std::fs::write(&plain, b"x").unwrap();
        assert_eq!(check_path_with(&plain, false), Ok(()));
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn backup_folders_are_blocked_as_given_and_through_a_symlink() {
        // A stand-in folder structure inside the temp dir; nothing real is touched.
        let base = std::env::temp_dir().join(format!("guard-backup-{}", std::process::id()));
        let fake_real = base.join("home/Library/Application Support/MobileSync/Backup/0000");
        std::fs::create_dir_all(&fake_real).unwrap();
        let link = base.join("my-iphone");
        let _ = std::fs::remove_file(&link);
        std::os::unix::fs::symlink(&fake_real, &link).unwrap();

        assert_eq!(
            check_path_with(&fake_real, false),
            Err(GuardError::RealDataBlocked)
        );
        assert_eq!(
            check_path_with(&link, false),
            Err(GuardError::RealDataBlocked)
        );
        assert_eq!(check_path_with(&link, true), Ok(()));
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn debug_tests_only_look_for_fixture_backups() {
        assert_eq!(backup_roots(), vec![fixture_dir()]);
    }

    #[test]
    fn debug_tests_never_resolve_to_real_data() {
        // Tests are debug builds and never set the opt-in.
        assert!(!real_data_allowed());
        if std::env::var_os(ENV_DB_PATH).is_none() {
            assert_eq!(resolve_db_path().unwrap(), fixture_db_path());
        }
    }
}
