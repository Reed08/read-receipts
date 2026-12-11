//! Reading a backup must write nothing (not to the temporary folder, not under
//! the home folder) and log nothing personal. It's one test, alone in its file,
//! because it changes this process's `TMPDIR` and `HOME` and installs the
//! global log subscriber.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use receipts_core::RunContext;
use receipts_core::backup;
use receipts_core::contacts::ContactsProvider;
use receipts_core::stats::StatsOptions;
use synth_db::backup as synth;

#[derive(Clone, Default)]
struct Log(Arc<Mutex<Vec<u8>>>);

impl Write for Log {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

fn files_under(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        out.push(entry.path());
        if entry.path().is_dir() {
            out.extend(files_under(&entry.path()));
        }
    }
    out
}

#[test]
fn opening_a_backup_writes_no_files_and_logs_nothing_personal() {
    let base = Path::new(env!("CARGO_TARGET_TMPDIR")).join("backup-privacy");
    let _ = std::fs::remove_dir_all(&base);
    let fixtures = base.join("fixtures");
    let expected = synth_db::generate(&fixtures).unwrap();
    let (tmp, home) = (base.join("tmp"), base.join("home"));
    std::fs::create_dir_all(&tmp).unwrap();
    std::fs::create_dir_all(&home).unwrap();
    // SAFETY: this is the only test in this binary, so no other thread is
    // reading the environment.
    unsafe {
        std::env::set_var("TMPDIR", &tmp);
        std::env::set_var("SQLITE_TMPDIR", &tmp);
        std::env::set_var("HOME", &home);
    }
    assert_eq!(std::env::temp_dir(), tmp);
    let log = Log::default();
    let writer = log.clone();
    tracing_subscriber::fmt()
        .with_max_level(tracing::Level::TRACE)
        .with_writer(move || writer.clone())
        .init();

    let nothing = Vec::<PathBuf>::new();
    let wrong = "wrong-secret-password";
    let encrypted = fixtures.join(synth::ENCRYPTED_BACKUP_DIR);
    assert!(backup::open_backup(&encrypted, Some(wrong)).is_err());
    backup::list_backups(std::slice::from_ref(&fixtures)).unwrap();

    let mut private = vec![
        wrong.to_owned(),
        synth::PASSWORD.to_owned() + "\"",
        synth::DEVICE_NAME.to_owned(),
        synth::PHONE_NUMBER.to_owned(),
    ];
    for (name, password) in [
        (synth::BACKUP_DIR, None),
        (synth::ENCRYPTED_BACKUP_DIR, Some(synth::PASSWORD)),
    ] {
        let data = backup::open_backup(&fixtures.join(name), password).unwrap();
        // While it's open, too: a temporary file deleted on close would
        // otherwise go unnoticed.
        assert_eq!(files_under(&tmp), nothing, "{name}");
        let opts = StatsOptions {
            year: expected.year,
            tz: Some(expected.tz.clone()),
            include_text: true,
            excluded_people: vec![],
        };
        let run = RunContext {
            region: Some(&expected.region),
            now: expected.demo_now.parse().unwrap(),
            demo: false,
        };
        let stats = receipts_core::compute_stats_from(
            &data.messages,
            &opts,
            &data.contacts,
            &run,
            &mut |_| {},
        )
        .unwrap();
        assert_eq!(files_under(&tmp), nothing, "{name}");
        assert_eq!(files_under(&home), nothing, "{name}");

        for person in stats.people {
            private.extend([person.display_name, person.key]);
        }
        for card in data.contacts.load().unwrap() {
            private.extend(card.phones.into_iter().chain(card.emails));
        }
        private.extend(stats.smashes.into_iter().flatten().map(|s| s.text));
    }

    let log = String::from_utf8(log.0.lock().unwrap().clone()).unwrap();
    assert!(log.contains("backup opened"), "the log was captured");
    for value in private {
        assert!(!log.contains(&value), "something personal was logged");
    }
}
