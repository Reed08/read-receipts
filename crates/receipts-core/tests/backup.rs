//! iPhone backups, end to end against synthetic ones: a backup must give the
//! same stats as the database and contacts it was made from, and every way a
//! backup can be unusable must say so plainly.

use std::collections::BTreeMap;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::SystemTime;

use imessage_database::rusqlite::{Connection, params};
use receipts_core::backup::{self, BackupData, BackupError};
use receipts_core::contacts::{ContactsProvider, FakeContacts};
use receipts_core::stats::{StatsOptions, WrappedStats};
use receipts_core::{RunContext, available_years, available_years_in, compute_stats, source};
use synth_db::Expected;
use synth_db::backup::{self as synth, Backup, BackupFile};

struct Fixture {
    dir: PathBuf,
    expected: Expected,
}

fn fixture() -> &'static Fixture {
    static F: OnceLock<Fixture> = OnceLock::new();
    F.get_or_init(|| {
        let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("backup-tests");
        let expected = synth_db::generate(&dir).expect("generate fixture");
        Fixture { dir, expected }
    })
}

fn plain() -> PathBuf {
    fixture().dir.join(synth::BACKUP_DIR)
}

fn encrypted() -> PathBuf {
    fixture().dir.join(synth::ENCRYPTED_BACKUP_DIR)
}

fn open_plain() -> BackupData {
    backup::open_backup(&plain(), None).unwrap()
}

fn open_encrypted() -> BackupData {
    backup::open_backup(&encrypted(), Some(synth::PASSWORD)).unwrap()
}

fn options() -> StatsOptions {
    StatsOptions {
        year: fixture().expected.year,
        tz: Some(fixture().expected.tz.clone()),
        include_text: true,
        excluded_people: vec![],
    }
}

fn run() -> RunContext<'static> {
    RunContext {
        region: Some(&fixture().expected.region),
        now: fixture().expected.demo_now.parse().unwrap(),
        demo: true,
    }
}

fn stats_from(data: &BackupData) -> WrappedStats {
    receipts_core::compute_stats_from(
        &data.messages,
        &options(),
        &data.contacts,
        &run(),
        &mut |_| {},
    )
    .unwrap()
}

fn json(stats: &WrappedStats) -> serde_json::Value {
    serde_json::to_value(stats).unwrap()
}

#[test]
fn both_backups_give_the_same_stats_as_the_mac_database() {
    let f = fixture();
    let db = f.dir.join("synthetic.db");
    let contacts = FakeContacts::from_json_file(&f.dir.join("contacts.json")).unwrap();
    let mac = compute_stats(&db, &options(), &contacts, &run(), &mut |_| {}).unwrap();
    // The planted facts themselves are checked in `synthetic.rs`; these guard
    // against all three being equally empty.
    assert_eq!(mac.totals.sent, f.expected.sent);
    assert_eq!(mac.totals.people, f.expected.people_texted);

    let years = available_years(&db, Some(&f.expected.tz)).unwrap();
    for (label, data) in [("plain", open_plain()), ("encrypted", open_encrypted())] {
        assert_eq!(data.encrypted, label == "encrypted");
        assert_eq!(
            available_years_in(&data.messages, Some(&f.expected.tz)).unwrap(),
            years,
            "{label}"
        );
        assert!(json(&stats_from(&data)) == json(&mac), "{label} differs");
    }
}

#[test]
fn leaving_people_out_works_on_the_same_open_backup() {
    let data = open_encrypted();
    let all = stats_from(&data);
    let top = all.top_people.as_ref().unwrap().ranked[0].person_id;
    let key = all.people[top as usize].key.clone();
    let mut opts = options();
    opts.excluded_people = vec![key.clone()];
    let without = receipts_core::compute_stats_from(
        &data.messages,
        &opts,
        &data.contacts,
        &run(),
        &mut |_| {},
    )
    .unwrap();
    assert_eq!(without.totals.people, all.totals.people - 1);
    assert!(without.people.iter().all(|p| p.key != key));
}

#[test]
fn names_come_from_the_phones_address_book() {
    let fake = FakeContacts::from_json_file(&fixture().dir.join("contacts.json"))
        .unwrap()
        .load()
        .unwrap();
    for data in [open_plain(), open_encrypted()] {
        let cards = data.contacts.load().unwrap();
        // Cards with no number or email can't match anyone, so they're skipped.
        let expected: Vec<_> = fake
            .iter()
            .filter(|c| !c.phones.is_empty() || !c.emails.is_empty())
            .collect();
        assert_eq!(cards.len(), expected.len());
        for (got, want) in cards.iter().zip(expected) {
            assert!(got.names() == want.names());
            assert!(got.phones == want.phones && got.emails == want.emails);
        }
    }
}

/// A British iPhone, wrapped on an American Mac: a contact saved as
/// `07700 900123` must still match the `+44` messages.
#[test]
fn phone_numbers_are_read_the_phones_way_not_the_macs() {
    let scratch = Path::new(env!("CARGO_TARGET_TMPDIR")).join("british");
    let _ = std::fs::remove_dir_all(&scratch);
    std::fs::create_dir_all(&scratch).unwrap();
    let db = scratch.join("chat.db");
    let conn = Connection::open(&db).unwrap();
    conn.execute_batch(synth_db::write::SCHEMA).unwrap();
    conn.execute_batch(
        "INSERT INTO handle (id, service) VALUES ('+447700900123', 'iMessage');
         INSERT INTO chat (guid, style, chat_identifier, service_name)
             VALUES ('iMessage;-;+447700900123', 45, '+447700900123', 'iMessage');
         INSERT INTO chat_handle_join (chat_id, handle_id) VALUES (1, 1);",
    )
    .unwrap();
    let date = source::raw_timestamp("2026-05-05T16:00:00Z".parse().unwrap());
    for (id, from_me) in [(1, true), (2, false)] {
        conn.execute(
            "INSERT INTO message (ROWID, guid, text, handle_id, date, is_from_me)
             VALUES (?1, ?2, 'hello', 1, ?3, ?4)",
            params![id, format!("m{id}"), date, from_me],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO chat_message_join (chat_id, message_id, message_date)
             VALUES (1, ?1, ?2)",
            params![id, date],
        )
        .unwrap();
    }
    conn.close().unwrap();
    let card = synth_db::FakeCard {
        given_name: Some("Alex".into()),
        family_name: None,
        nickname: None,
        phones: vec!["07700 900123".into()],
        emails: vec![],
    };
    let files = [
        BackupFile {
            path: synth::MESSAGES_PATH,
            id: synth::MESSAGES_ID,
            bytes: synth::phone_messages(&db, &scratch).unwrap(),
        },
        BackupFile {
            path: synth::ADDRESS_BOOK_PATH,
            id: synth::ADDRESS_BOOK_ID,
            bytes: synth::address_book(&[card], &scratch).unwrap(),
        },
    ];
    let dir = custom("british", &files, None, "18.1");

    let american_mac = RunContext {
        region: Some("US"),
        ..run()
    };
    let name_with_number = |number: Option<&str>| {
        set_phone_number(&dir, number);
        let data = backup::open_backup(&dir, None).unwrap();
        let stats = data
            .compute_stats(&options(), &american_mac, &mut |_| {})
            .unwrap();
        (data.region.clone(), stats.people[0].display_name.clone())
    };
    assert_eq!(
        name_with_number(Some("+44 7700 900000")),
        (Some("GB".into()), "Alex".into())
    );
    // A backup that doesn't say falls back to the Mac's region.
    let (region, name) = name_with_number(None);
    assert_eq!(region, None);
    assert_ne!(name, "Alex");
}

/// Change (or remove) the phone's own number in a backup's `Info.plist`.
fn set_phone_number(dir: &Path, number: Option<&str>) {
    let path = dir.join("Info.plist");
    let mut info = plist::Value::from_file(&path)
        .unwrap()
        .into_dictionary()
        .unwrap();
    match number {
        Some(n) => info.insert("Phone Number".into(), n.into()),
        None => info.remove("Phone Number"),
    };
    plist::Value::Dictionary(info).to_file_xml(&path).unwrap();
}

#[test]
fn a_wrong_or_missing_password_fails_cleanly() {
    for (password, expected) in [
        (Some("not it"), BackupError::WrongPassword),
        (Some(""), BackupError::PasswordRequired),
        (None, BackupError::PasswordRequired),
    ] {
        let err = backup::open_backup(&encrypted(), password).err().unwrap();
        assert_eq!(err, expected);
        assert!(!err.to_string().contains("not it"));
    }
    // An unencrypted backup ignores a password.
    assert!(backup::open_backup(&plain(), Some("anything")).is_ok());
}

/// A backup built for one test, with whichever files it's given.
fn custom(name: &str, files: &[BackupFile], password: Option<&str>, ios: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("bad-backups")
        .join(name);
    synth::write_backup(
        &dir,
        &Backup {
            files,
            password,
            device_name: synth::DEVICE_NAME,
            ios_version: ios,
        },
    )
    .unwrap();
    dir
}

fn messages_file() -> BackupFile {
    let scratch = Path::new(env!("CARGO_TARGET_TMPDIR")).join("bad-backups");
    std::fs::create_dir_all(&scratch).unwrap();
    // Each caller needs its own scratch folder: tests run in parallel.
    let scratch = scratch.join(format!("scratch-{:?}", std::thread::current().id()));
    std::fs::create_dir_all(&scratch).unwrap();
    BackupFile {
        path: synth::MESSAGES_PATH,
        id: synth::MESSAGES_ID,
        bytes: synth::phone_messages(&fixture().dir.join("synthetic.db"), &scratch).unwrap(),
    }
}

fn error_of(dir: &Path, password: Option<&str>) -> BackupError {
    backup::open_backup(dir, password)
        .err()
        .expect("should fail")
}

#[test]
fn a_backup_without_messages_says_so() {
    for password in [None, Some("pw")] {
        let dir = custom(
            &format!("no-messages-{}", password.is_some()),
            &[],
            password,
            "18.1",
        );
        assert_eq!(error_of(&dir, password), BackupError::NoMessages);
    }
}

#[test]
fn a_backup_without_an_address_book_still_opens() {
    for password in [None, Some("pw")] {
        let dir = custom(
            &format!("no-contacts-{}", password.is_some()),
            &[messages_file()],
            password,
            "18.1",
        );
        let data = backup::open_backup(&dir, password).unwrap();
        assert!(data.contacts.is_empty());
        assert_eq!(stats_from(&data).totals.sent, fixture().expected.sent);
    }
}

#[test]
fn old_unfinished_and_damaged_backups_are_told_apart() {
    let old = custom("old-ios", &[messages_file()], None, "12.4");
    assert_eq!(error_of(&old, None), BackupError::TooOld);

    // The layout before iOS 10: a different index, files at the top level.
    let legacy = custom("legacy", &[], None, "9.3");
    std::fs::rename(legacy.join("Manifest.db"), legacy.join("Manifest.mbdb")).unwrap();
    assert_eq!(error_of(&legacy, None), BackupError::TooOld);

    let running = custom("running", &[messages_file()], None, "18.1");
    let mut status = plist::Dictionary::new();
    status.insert("SnapshotState".into(), "uploading".into());
    plist::Value::Dictionary(status)
        .to_file_binary(running.join("Status.plist"))
        .unwrap();
    assert_eq!(error_of(&running, None), BackupError::Incomplete);

    let half = custom("half", &[messages_file()], None, "18.1");
    std::fs::remove_file(half.join("Manifest.db")).unwrap();
    assert_eq!(error_of(&half, None), BackupError::Incomplete);

    let garbage = custom("garbage", &[messages_file()], None, "18.1");
    let messages = garbage.join("3d").join(synth::MESSAGES_ID);
    std::fs::write(&messages, vec![7u8; 5000]).unwrap();
    assert_eq!(error_of(&garbage, None), BackupError::Unsupported);

    let cut = custom("cut", &[messages_file()], Some("pw"), "18.1");
    std::fs::write(cut.join("Manifest.db"), vec![7u8; 4096]).unwrap();
    assert_eq!(error_of(&cut, Some("pw")), BackupError::Damaged);

    // A keybag that stops mid-way must be an error, never a panic.
    let bag = custom("bad-keybag", &[messages_file()], Some("pw"), "18.1");
    let manifest = bag.join("Manifest.plist");
    let mut dict = plist::Value::from_file(&manifest)
        .unwrap()
        .into_dictionary()
        .unwrap();
    // A class record with no class number.
    let mut broken = Vec::new();
    for _ in 0..2 {
        broken.extend(b"UUID");
        broken.extend(16u32.to_be_bytes());
        broken.extend([0u8; 16]);
    }
    dict.insert("BackupKeyBag".into(), plist::Value::Data(broken));
    plist::Value::Dictionary(dict)
        .to_file_binary(&manifest)
        .unwrap();
    assert_eq!(error_of(&bag, Some("pw")), BackupError::Damaged);
}

#[test]
fn a_damaged_manifest_plist_is_damaged_not_unencrypted() {
    let dir = custom("cut-plist", &[messages_file()], Some("pw"), "18.1");
    let manifest = dir.join("Manifest.plist");
    let bytes = std::fs::read(&manifest).unwrap();
    std::fs::write(&manifest, &bytes[..bytes.len() / 2]).unwrap();
    // With the plist unreadable, nothing says it's encrypted; it must not be
    // read as if it weren't.
    for password in [None, Some("pw")] {
        assert_eq!(error_of(&dir, password), BackupError::Damaged);
    }
    // It's still listed, so it can be picked and the problem explained.
    assert!(backup::inspect(&dir).is_ok());
}

/// A file listed in the backup's index but not on disk: a partial copy, which
/// is not the same as a phone with no messages.
#[test]
fn a_listed_file_that_is_missing_means_the_backup_is_incomplete() {
    for password in [None, Some("pw")] {
        let dir = custom(
            &format!("partial-{}", password.is_some()),
            &[messages_file()],
            password,
            "18.1",
        );
        std::fs::remove_file(dir.join("3d").join(synth::MESSAGES_ID)).unwrap();
        assert_eq!(error_of(&dir, password), BackupError::Incomplete);
    }
}

#[test]
fn an_unreadable_address_book_isnt_fatal() {
    for password in [None, Some("pw")] {
        let book = BackupFile {
            path: synth::ADDRESS_BOOK_PATH,
            id: synth::ADDRESS_BOOK_ID,
            bytes: b"replaced below".to_vec(),
        };
        let dir = custom(
            &format!("unreadable-contacts-{}", password.is_some()),
            &[messages_file(), book],
            password,
            "18.1",
        );
        // A folder where the file should be, so reading it fails.
        let path = dir
            .join(&synth::ADDRESS_BOOK_ID[..2])
            .join(synth::ADDRESS_BOOK_ID);
        std::fs::remove_file(&path).unwrap();
        std::fs::create_dir(&path).unwrap();
        let data = backup::open_backup(&dir, password).unwrap();
        assert!(data.contacts.is_empty());
        assert_eq!(stats_from(&data).totals.sent, fixture().expected.sent);
    }
}

fn set_mode(path: &Path, mode: u32) {
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode)).unwrap();
}

#[test]
fn one_unreadable_folder_doesnt_hide_the_other_backups() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("locked-neighbour");
    let locked = root.join("someone-elses");
    if locked.exists() {
        set_mode(&locked, 0o755); // left over from an interrupted run
    }
    let _ = std::fs::remove_dir_all(&root);
    for dir in [root.join("mine"), locked.clone()] {
        synth::write_backup(
            &dir,
            &Backup {
                files: &[],
                password: None,
                device_name: synth::DEVICE_NAME,
                ios_version: "18.1",
            },
        )
        .unwrap();
    }

    set_mode(&locked, 0o000);
    let found = backup::list_backups(std::slice::from_ref(&root));
    // The folder that holds them all being unreadable is the real "no access".
    set_mode(&root, 0o000);
    let denied = backup::list_backups(std::slice::from_ref(&root));
    set_mode(&root, 0o755);
    set_mode(&locked, 0o755);

    let found: Vec<_> = found.unwrap().into_iter().map(|(path, _)| path).collect();
    assert_eq!(found, vec![root.join("mine")]);
    assert_eq!(denied, Err(BackupError::NoAccess));
}

#[test]
fn other_folders_are_not_backups() {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("not-a-backup");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("holiday.jpg"), b"x").unwrap();
    assert_eq!(error_of(&dir, None), BackupError::NotABackup);
    assert_eq!(
        error_of(&dir.join("holiday.jpg"), None),
        BackupError::NotABackup
    );
    assert_eq!(
        error_of(&dir.join("nowhere"), None),
        BackupError::NotABackup
    );
    assert!(backup::inspect(&dir).is_err());
}

#[test]
fn listing_finds_backups_newest_first_and_flags_encryption() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("backup-list");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("some-other-folder")).unwrap();
    std::fs::write(root.join("a-file"), b"x").unwrap();
    for (name, password, date) in [
        ("older", None, 1_700_000_000),
        ("newer", Some("pw"), 1_750_000_000),
    ] {
        let dir = root.join(name);
        synth::write_backup(
            &dir,
            &Backup {
                files: &[],
                password,
                device_name: name,
                ios_version: "18.1",
            },
        )
        .unwrap();
        let mut info = plist::Value::from_file(dir.join("Info.plist"))
            .unwrap()
            .into_dictionary()
            .unwrap();
        let when = SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(date);
        info.insert("Last Backup Date".into(), plist::Value::Date(when.into()));
        plist::Value::Dictionary(info)
            .to_file_xml(dir.join("Info.plist"))
            .unwrap();
    }

    let found = backup::list_backups(&[root.join("missing"), root.clone()]).unwrap();
    let summary: Vec<_> = found
        .iter()
        .map(|(_, i)| (i.device_name.as_deref().unwrap(), i.encrypted))
        .collect();
    assert_eq!(summary, vec![("newer", true), ("older", false)]);
    assert_eq!(found[0].1.ios_version.as_deref(), Some("18.1"));
    assert_eq!(
        found[0].1.last_backup.map(|d| d.timestamp()),
        Some(1_750_000_000)
    );
}

/// Every file under `dir`, with its contents and modification time.
fn snapshot(dir: &Path) -> BTreeMap<PathBuf, (Vec<u8>, SystemTime)> {
    let mut out = BTreeMap::new();
    let mut todo = vec![dir.to_path_buf()];
    while let Some(next) = todo.pop() {
        for entry in std::fs::read_dir(next).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                todo.push(path);
            } else {
                let modified = std::fs::metadata(&path).unwrap().modified().unwrap();
                out.insert(path.clone(), (std::fs::read(&path).unwrap(), modified));
            }
        }
    }
    out
}

#[test]
fn a_backup_is_never_changed() {
    // Its own copy, so other tests can't be the ones touching it.
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("untouched");
    synth_db::generate(&root).unwrap();
    for (name, password) in [
        (synth::BACKUP_DIR, None),
        (synth::ENCRYPTED_BACKUP_DIR, Some(synth::PASSWORD)),
    ] {
        let dir = root.join(name);
        let before = snapshot(&dir);
        backup::list_backups(std::slice::from_ref(&root)).unwrap();
        let data = backup::open_backup(&dir, password).unwrap();
        stats_from(&data);
        drop(data);
        // No new files (journals, `-wal`, `-shm`) and no changed ones.
        assert!(snapshot(&dir) == before, "{name} changed");
    }
}
