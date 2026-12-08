//! The Tauri shell: a handful of commands over `receipts-core`. All data work
//! happens in the core crate; this file only picks paths and providers.

use std::path::PathBuf;

use receipts_core::contacts::{ContactsProvider, FakeContacts, NoContacts};
use receipts_core::guard;
use receipts_core::stats::{AccessStatus, ContactsStatus, Progress, StatsOptions, WrappedStats};
use receipts_core::{Error, RunContext};
use serde::Deserialize;
use tauri::ipc::Channel;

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

#[tauri::command]
fn access_status() -> AccessStatus {
    let full_disk_access = db_path()
        .map(|p| std::fs::File::open(p).is_ok())
        .unwrap_or(false);
    AccessStatus {
        full_disk_access,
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

#[tauri::command]
async fn compute_stats(
    opts: StatsOptions,
    progress: Channel<Progress>,
) -> Result<WrappedStats, String> {
    let path = db_path()?;
    tauri::async_runtime::spawn_blocking(move || {
        let contacts = contacts_provider();
        let region = region();
        let run = RunContext {
            region: region.as_deref(),
            now: chrono::Utc::now(),
            demo: false,
        };
        receipts_core::compute_stats(&path, &opts, contacts.as_ref(), &run, &mut |p| {
            let _ = progress.send(p);
        })
        .map_err(friendly)
    })
    .await
    .map_err(|e| e.to_string())?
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
        .invoke_handler(tauri::generate_handler![
            access_status,
            request_contacts,
            available_years,
            compute_stats,
            log_smoke
        ])
        .run(tauri::generate_context!())
        .expect("error while running Read Receipts");
}
