const COMMANDS: &[&str] = &[
    "access_status",
    "request_contacts",
    "available_years",
    "compute_stats",
    "save_file",
    "open_privacy_settings",
    "relaunch",
    "log_smoke",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri-build");
}
