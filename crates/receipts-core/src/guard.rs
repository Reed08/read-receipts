//! Data-path guard. Debug builds refuse to touch the real Messages database
//! or the real address book unless `IMW_ALLOW_REAL_DATA=1` is set, and default
//! to the synthetic fixture instead.

use std::path::{Component, Path, PathBuf};

pub const ENV_DB_PATH: &str = "IMW_DB_PATH";
pub const ENV_ALLOW_REAL: &str = "IMW_ALLOW_REAL_DATA";

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum GuardError {
    #[error("debug builds don't read real Messages or Contacts data; set IMW_DB_PATH to a fixture")]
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

/// `true` if `path` points into `Library/Messages` or the AddressBook store.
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
            || w[0] == "application support" && w[1] == "addressbook"
    })
}

/// Refuse real-data paths in debug builds without the opt-in.
pub fn check_path(path: &Path) -> Result<(), GuardError> {
    check_path_with(path, use_real_data())
}

fn check_path_with(path: &Path, allow_real: bool) -> Result<(), GuardError> {
    if !allow_real && is_real_data_path(path) {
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
    fn debug_tests_never_resolve_to_real_data() {
        // Tests are debug builds and never set the opt-in.
        assert!(!real_data_allowed());
        if std::env::var_os(ENV_DB_PATH).is_none() {
            assert_eq!(resolve_db_path().unwrap(), fixture_db_path());
        }
    }
}
