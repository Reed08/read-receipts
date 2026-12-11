//! The Tauri shell: a handful of commands over `receipts-core`. All data work
//! happens in the core crate; this file only picks paths and providers.

mod backups;

use std::path::PathBuf;
use std::sync::{Arc, PoisonError};

use receipts_core::backup::BackupError;
use receipts_core::contacts::{ContactsProvider, FakeContacts, NoContacts};
use receipts_core::guard;
use receipts_core::stats::{
    AccessStatus, BackupEntry, BackupList, ContactsStatus, OpenedBackup, Progress, StatsOptions,
    WrappedStats,
};
use receipts_core::{Error, RunContext};
use serde::Deserialize;
use tauri::State;
use tauri::ipc::{Channel, InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroizing;

use backups::Backups;

/// Contacts for this build: the system store in release, the fake fixture in
/// debug builds (development never touches real contacts).
fn contacts_provider() -> Box<dyn ContactsProvider> {
    if guard::use_real_data() {
        #[cfg(target_os = "macos")]
        return Box::new(receipts_macos::MacContacts);
    }
    let fake = guard::fixture_dir().join("contacts.json");
    match FakeContacts::from_json_file(&fake) {
        Ok(c) => Box::new(c),
        Err(_) => Box::new(NoContacts),
    }
}

/// Region for reading phone numbers without a country code. The synthetic
/// fixture is American; otherwise use the system locale (e.g. `en-GB` → GB).
fn region() -> Option<String> {
    if !guard::use_real_data() {
        return Some("US".into());
    }
    // First preferred locale that names a region (`zh-Hans-CN` → CN; bare
    // `en` has none, so try the next one).
    sys_locale::get_locales().find_map(|l| receipts_core::people::region_from_locale(&l))
}

fn db_path() -> Result<PathBuf, String> {
    guard::resolve_db_path().map_err(|e| e.to_string())
}

fn friendly(e: Error) -> String {
    // Messages never include message content, names or numbers.
    e.to_string()
}

/// A failed compute on a backup. The Mac's wording for an unreadable database
/// ("this macOS version…") would be wrong for an iPhone's.
fn backup_failure(e: Error) -> String {
    match e {
        Error::Source(_) => BackupError::Unsupported.code().to_owned(),
        other => friendly(other),
    }
}

#[tauri::command]
fn access_status() -> AccessStatus {
    // A missing file is not a permission problem: tell the two apart.
    let opened = db_path().map(std::fs::File::open);
    let messages_found = !matches!(&opened, Ok(Err(e)) if e.kind() == std::io::ErrorKind::NotFound);
    let full_disk_access = matches!(opened, Ok(Ok(_)));
    AccessStatus {
        full_disk_access,
        messages_found,
        contacts: contacts_provider().status(),
        using_fixture: !guard::use_real_data(),
    }
}

#[tauri::command]
async fn request_contacts() -> ContactsStatus {
    if !guard::use_real_data() {
        return contacts_provider().status();
    }
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(receipts_macos::request_access)
            .await
            .unwrap_or(ContactsStatus::Denied)
    }
    #[cfg(not(target_os = "macos"))]
    ContactsStatus::Denied
}

#[tauri::command]
async fn available_years(tz: Option<String>) -> Result<Vec<i32>, String> {
    let path = db_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        receipts_core::available_years(&path, tz.as_deref()).map_err(friendly)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Where the messages come from: `"mac"`, or `{ "backup": id }`.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Source {
    Mac,
    Backup(String),
}

#[tauri::command]
async fn compute_stats(
    backups: State<'_, Arc<Backups>>,
    opts: StatsOptions,
    source: Source,
    progress: Channel<Progress>,
) -> Result<WrappedStats, String> {
    // Looked up now, so a backup that isn't open fails before any work.
    let backup = match &source {
        Source::Mac => None,
        Source::Backup(id) => Some(backups.get(id)?),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let region = region();
        let run = RunContext {
            region: region.as_deref(),
            now: chrono::Utc::now(),
            demo: false,
        };
        let mut report = |p| {
            let _ = progress.send(p);
        };
        match backup {
            None => receipts_core::compute_stats(
                &db_path()?,
                &opts,
                contacts_provider().as_ref(),
                &run,
                &mut report,
            )
            .map_err(friendly),
            // Names come from the phone's own contacts, never the Mac's.
            Some(backup) => {
                report(Progress::Opening);
                let backup = backup.lock().unwrap_or_else(PoisonError::into_inner);
                receipts_core::compute_stats_from(
                    &backup.messages,
                    &opts,
                    &backup.contacts,
                    &run,
                    &mut report,
                )
                .map_err(backup_failure)
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The iPhone backups on this Mac.
#[tauri::command]
async fn list_backups(backups: State<'_, Arc<Backups>>) -> Result<BackupList, String> {
    let backups = Arc::clone(&backups);
    tauri::async_runtime::spawn_blocking(move || {
        backups.list(&guard::backup_roots(), !guard::use_real_data())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Let the user choose a backup that's somewhere else, in the native folder
/// dialog. `None` if they cancelled.
#[tauri::command]
async fn pick_backup_folder(
    app: tauri::AppHandle,
    backups: State<'_, Arc<Backups>>,
) -> Result<Option<BackupEntry>, String> {
    let backups = Arc::clone(&backups);
    tauri::async_runtime::spawn_blocking(move || {
        let Some(picked) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        backups.add_folder(path).map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Unlock a backup and read its messages into memory. The password is used
/// here and wiped; it's never stored, logged or sent back.
#[tauri::command]
async fn open_backup(
    backups: State<'_, Arc<Backups>>,
    id: String,
    password: Option<String>,
) -> Result<OpenedBackup, String> {
    let password = password.map(Zeroizing::new);
    let backups = Arc::clone(&backups);
    tauri::async_runtime::spawn_blocking(move || {
        backups.open(&id, password.as_ref().map(|p| p.as_str()), None)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Drop the open backup from memory.
#[tauri::command]
fn close_backup(backups: State<'_, Arc<Backups>>) {
    backups.close();
}

/// The kinds of file the app saves: the exported video and the image.
const SAVE_KINDS: &[(&str, &str)] = &[("mp4", "MP4 video"), ("png", "PNG image")];

/// Accept a suggested file name only if it's a plain name (no path parts)
/// with a known extension. Returns the name and its filter label.
fn safe_file_name(name: &str) -> Option<(String, &'static str, &'static str)> {
    let ok_chars = name
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.'));
    if name.is_empty()
        || name.len() > 100
        || !ok_chars
        || name.starts_with('.')
        || name.contains("..")
    {
        return None;
    }
    let ext = name.rsplit_once('.')?.1.to_ascii_lowercase();
    SAVE_KINDS
        .iter()
        .find(|(e, _)| *e == ext)
        .map(|(e, label)| (name.to_string(), *e, *label))
}

/// Save bytes the front end produced (an export) to a path the user picks in
/// the native save dialog. This is the app's only write: nothing else is
/// written, and the front end can't choose the path itself. Returns false if
/// the user cancelled.
#[tauri::command]
async fn save_file(app: tauri::AppHandle, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected file bytes".into());
    };
    let suggested = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    let (name, ext, label) =
        safe_file_name(suggested).ok_or_else(|| "unsupported file name".to_string())?;
    let bytes = bytes.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .set_file_name(name)
            .add_filter(label, &[ext])
            .blocking_save_file();
        let Some(picked) = picked else {
            return Ok(false);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        std::fs::write(&path, &bytes).map_err(|e| format!("couldn't save the file: {e}"))?;
        tracing::info!(bytes = bytes.len(), "saved export");
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The System Settings panes the app can open. A fixed list, never a URL the
/// front end supplies.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Pane {
    FullDiskAccess,
    Contacts,
}

#[tauri::command]
fn open_privacy_settings(pane: Pane) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        // Local URL scheme, not a network request.
        let url = match pane {
            Pane::FullDiskAccess => {
                "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
            }
            Pane::Contacts => {
                "x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts"
            }
        };
        // `status` waits for `open` to exit, so no zombie is left behind.
        std::process::Command::new("open")
            .arg(url)
            .status()
            .map_err(|e| format!("couldn't open System Settings: {e}"))
            .and_then(|s| {
                s.success()
                    .then_some(())
                    .ok_or_else(|| "couldn't open System Settings".to_string())
            })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = pane;
        Err("System Settings is only available on macOS".into())
    }
}

/// Restart the app. A Full Disk Access grant only applies to a new process.
#[tauri::command]
fn relaunch(app: tauri::AppHandle) {
    app.restart();
}

/// WebCodecs capabilities reported by the debug smoke panel (no user data).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)] // read through Debug only
struct SmokeReport {
    user_agent: String,
    video_encoder: bool,
    audio_encoder: bool,
    avc: bool,
    aac: bool,
    avc_1080x1920: bool,
}

#[tauri::command]
fn log_smoke(report: SmokeReport) {
    if cfg!(debug_assertions) {
        println!("WEBCODECS_SMOKE {report:?}");
    }
}

pub fn run() {
    if cfg!(debug_assertions) {
        let _ = tracing_subscriber::fmt().with_target(false).try_init();
    }
    tauri::Builder::default()
        // Used from Rust only (by `save_file` and `pick_backup_folder`); no
        // dialog permissions are granted to the front end.
        .plugin(tauri_plugin_dialog::init())
        .manage(Arc::new(Backups::default()))
        .invoke_handler(tauri::generate_handler![
            access_status,
            request_contacts,
            available_years,
            compute_stats,
            save_file,
            open_privacy_settings,
            relaunch,
            log_smoke,
            list_backups,
            pick_backup_folder,
            open_backup,
            close_backup
        ])
        .run(tauri::generate_context!())
        .expect("error while running Read Receipts");
}

#[cfg(test)]
mod tests {
    use super::{Error, Source, backup_failure, safe_file_name};
    use receipts_core::source::SourceError;

    #[test]
    fn a_backup_that_cant_be_read_gets_the_iphone_message() {
        let e = Error::Source(SourceError::Unsupported("x".into()));
        assert_eq!(backup_failure(e), "backup/unsupported");
    }

    /// The shapes `computeStats` in `src/lib/api.ts` sends.
    #[test]
    fn reads_the_message_source() {
        let read = |json| serde_json::from_str::<Source>(json);
        assert!(matches!(read(r#""mac""#), Ok(Source::Mac)));
        assert!(matches!(read(r#"{"backup":"b1"}"#), Ok(Source::Backup(id)) if id == "b1"));
        assert!(read(r#"{"path":"/tmp"}"#).is_err());
    }

    #[test]
    fn accepts_plain_export_names() {
        assert_eq!(safe_file_name("Read Receipts 2026.mp4").unwrap().1, "mp4");
        assert_eq!(safe_file_name("top-5_card.PNG").unwrap().1, "png");
    }

    #[test]
    fn rejects_paths_and_other_types() {
        for bad in [
            "",
            "../x.mp4",
            "/tmp/x.mp4",
            "a/b.png",
            ".hidden.mp4",
            "x.mp4.exe",
            "x.txt",
            "noext",
            "x..mp4",
            "C:\\x.mp4",
        ] {
            assert!(safe_file_name(bad).is_none(), "{bad}");
        }
    }
}
