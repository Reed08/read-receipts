//! End to end against the synthetic database: every planted fact must come
//! out of the engine. The fixture is generated fresh into the target dir, so
//! this never depends on `pnpm synth` having run (or on any real data).

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Instant, SystemTime};

use chrono::{DateTime, Timelike, Utc};
use imessage_database::rusqlite::{Connection, params};
use receipts_core::contacts::{ContactCard, ContactsProvider, FakeContacts, NoContacts};
use receipts_core::stats::{ArchetypeId, LaughKind, StatsOptions, WrappedStats};
use receipts_core::{RunContext, compute_stats, source};
use synth_db::Expected;

struct Fixture {
    dir: PathBuf,
    expected: Expected,
}

fn fixture() -> &'static Fixture {
    static F: OnceLock<Fixture> = OnceLock::new();
    F.get_or_init(|| {
        let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join("synthetic");
        let expected = synth_db::generate(&dir).expect("generate fixture");
        Fixture { dir, expected }
    })
}

fn db() -> PathBuf {
    fixture().dir.join("synthetic.db")
}

fn contacts() -> FakeContacts {
    FakeContacts::from_json_file(&fixture().dir.join("contacts.json")).unwrap()
}

fn now() -> DateTime<Utc> {
    fixture().expected.demo_now.parse().unwrap()
}

fn options(include_text: bool, excluded: Vec<String>) -> StatsOptions {
    StatsOptions {
        year: fixture().expected.year,
        tz: Some(fixture().expected.tz.clone()),
        include_text,
        excluded_people: excluded,
    }
}

fn run_with(opts: &StatsOptions, contacts: &dyn ContactsProvider) -> WrappedStats {
    let run = RunContext {
        region: Some(&fixture().expected.region),
        now: now(),
        demo: true,
    };
    compute_stats(&db(), opts, contacts, &run, &mut |_| {}).unwrap()
}

fn run(include_text: bool) -> WrappedStats {
    run_with(&options(include_text, vec![]), &contacts())
}

fn id(s: &WrappedStats, name: &str) -> u32 {
    s.people
        .iter()
        .find(|p| p.display_name == name)
        .unwrap_or_else(|| panic!("no person named {name}"))
        .id
}

fn name(s: &WrappedStats, id: u32) -> &str {
    &s.people[id as usize].display_name
}

#[test]
fn planted_facts() {
    let e = &fixture().expected;
    let s = run(true);

    // Totals and people.
    assert_eq!(s.totals.sent, e.sent);
    assert_eq!(s.totals.received, e.received);
    assert_eq!(s.people.len() as u32, e.people_count);
    assert_eq!(s.totals.people, e.people_texted);
    // Drew only lurks: in the people table, but not someone I texted.
    assert_eq!(e.people_texted, e.people_count - 1);
    for key in &e.excluded_keys {
        assert!(
            s.people.iter().all(|p| &p.key != key),
            "{key} should be excluded"
        );
    }
    let merged = s
        .people
        .iter()
        .find(|p| p.display_name == e.merged.display_name)
        .unwrap();
    assert_eq!(merged.key, e.merged.key);
    assert!(merged.matched_contact);
    assert_eq!(
        s.people
            .iter()
            .filter(|p| p.display_name == e.merged.display_name)
            .count(),
        1
    );
    let unknown = s
        .people
        .iter()
        .find(|p| p.display_name == e.uncontacted_name)
        .unwrap();
    assert!(!unknown.matched_contact);

    // Top 5, in order, with exact 1:1 totals.
    let top = s.top_people.as_ref().unwrap();
    let names: Vec<&str> = top.ranked.iter().map(|r| name(&s, r.person_id)).collect();
    assert_eq!(names, e.top5);
    for r in &top.ranked {
        let want = e
            .one_to_one
            .iter()
            .find(|(n, _)| n == name(&s, r.person_id))
            .unwrap()
            .1;
        assert_eq!(r.total, want);
    }
    assert_eq!(top.decoys.len(), 2);
    assert!(!top.decoys.contains(&top.ranked[0].person_id));

    // Busiest day.
    let b = s.busiest_day.as_ref().unwrap();
    assert_eq!(b.date, e.busiest_day);
    assert_eq!(b.count, e.busiest_count);
    assert_eq!(name(&s, b.top_person_id.unwrap()), e.busiest_top);

    // 3 AM club.
    let l = s.late_night.as_ref().unwrap();
    assert_eq!(l.count, e.late_night_count);
    assert_eq!(name(&s, l.top_person_id.unwrap()), e.late_night_top);

    // Glow up, streak.
    assert_eq!(name(&s, s.glow_up.as_ref().unwrap().person_id), e.glow_up);
    let st = s.streak.as_ref().unwrap();
    assert_eq!(name(&s, st.person_id), e.streak.name);
    assert_eq!(
        (st.days, st.start.as_str(), st.end.as_str()),
        (
            e.streak.days,
            e.streak.start.as_str(),
            e.streak.end.as_str()
        )
    );

    // Group chat MVP.
    let g = s.group_mvp.as_ref().unwrap();
    assert_eq!(
        s.groups[g.group_id as usize].name.as_deref(),
        Some(e.group_mvp.name.as_str())
    );
    assert_eq!(g.total, e.group_mvp.total);
    assert_eq!(name(&s, g.mvp.person_id), e.group_mvp.mvp);
    assert_eq!(g.mvp.count, e.group_mvp.mvp_count);
    assert_eq!(name(&s, g.quietest.person_id), e.group_mvp.quietest);
    assert_eq!(g.quietest.count, e.group_mvp.quietest_count);
    assert_eq!(
        (g.me_count, g.me_rank, g.members),
        (
            e.group_mvp.me_count,
            e.group_mvp.me_rank,
            e.group_mvp.members
        )
    );

    // Carrying the convo.
    let c = s.carrying.as_ref().unwrap();
    assert_eq!(c.conversations, e.conversations);
    let pct = (1000.0 * f64::from(e.started_by_me) / f64::from(e.conversations)).round() / 10.0;
    assert_eq!(c.started_pct, pct);
    assert_eq!(c.double_texts, e.double_texts);
    assert_eq!(name(&s, c.chase_you.unwrap()), e.chase_you);
    assert_eq!(name(&s, c.you_chase.unwrap()), e.you_chase);

    // Reply speed.
    let r = s.reply_speed.as_ref().unwrap();
    assert_eq!(name(&s, r.fastest.person_id), e.fastest);
    assert_eq!(name(&s, r.slowest.person_id), e.slowest);
    assert!(r.fastest.median_sec < 60, "{}", r.fastest.median_sec);
    assert!(r.slowest.median_sec > 3000, "{}", r.slowest.median_sec);
    let mine = r.my_median_sec.unwrap();
    assert!((50..=120).contains(&mine), "{mine}");

    // Laughs, emoji, reactions.
    let lf = s.laughs.as_ref().unwrap();
    let got = (
        lf.lol,
        lf.lmao,
        lf.haha,
        lf.crying,
        lf.skull,
        lf.haha_tapbacks,
    );
    let want = (
        e.laughs.lol,
        e.laughs.lmao,
        e.laughs.haha,
        e.laughs.crying,
        e.laughs.skull,
        e.laughs.haha_tapbacks,
    );
    assert_eq!(got, want);
    let kinds = [
        (LaughKind::Lol, e.laughs.lol),
        (LaughKind::Lmao, e.laughs.lmao),
        (LaughKind::Haha, e.laughs.haha),
        (LaughKind::Crying, e.laughs.crying),
        (LaughKind::Skull, e.laughs.skull),
        (LaughKind::HahaTapbacks, e.laughs.haha_tapbacks),
    ];
    let best = kinds.iter().map(|k| k.1).max().unwrap();
    assert_eq!(lf.winner, kinds.iter().find(|k| k.1 == best).unwrap().0);
    let em = s.emoji.as_ref().unwrap();
    let top3: Vec<(String, u32)> = em.top.iter().map(|x| (x.emoji.clone(), x.count)).collect();
    assert_eq!(top3, e.emoji_top);
    let re = s.reactions.as_ref().unwrap();
    assert_eq!(
        (re.received, re.given),
        (e.reactions_received, e.reactions_given)
    );
    assert_eq!(name(&s, re.most_reactive.person_id), e.most_reactive);
    assert_eq!(name(&s, re.tough_crowd.person_id), e.tough_crowd);

    // Text-only sections.
    let sig = s.signature_phrase.as_ref().unwrap();
    assert_eq!(
        (sig.phrase.as_str(), sig.count),
        (e.signature_phrase.as_str(), e.signature_count)
    );
    let smashes: Vec<String> = s
        .smashes
        .as_ref()
        .unwrap()
        .iter()
        .map(|x| x.text.clone())
        .collect();
    assert_eq!(smashes, e.smashes);
    let quiz = s.who_said_it.as_ref().unwrap();
    assert_eq!(quiz.len(), 5);
    for q in quiz {
        let who = name(&s, q.answer_id);
        assert!(e.quotes[who].contains(&q.phrase), "{who}: unexpected quote");
        assert!(q.choices.contains(&q.answer_id));
    }

    // Always-present sections.
    assert!(s.typing.is_some());
    assert!(s.monthly_race.is_some());
    assert_eq!(s.personality.primary, ArchetypeId::InstantReplier);
    assert_eq!(s.meta.range_end, "2026-12-31");
    assert!(!s.meta.is_partial_year);
}

#[test]
fn text_is_off_by_default() {
    let s = run(false);
    assert!(s.signature_phrase.is_none());
    assert!(s.smashes.is_none());
    assert!(s.who_said_it.is_none());
    assert!(!s.meta.include_text);
    // Counts that come from text are still computed.
    assert!(s.laughs.is_some() && s.emoji.is_some());
}

#[test]
fn excluded_people_disappear() {
    let e = &fixture().expected;
    let full = run(false);
    let avery_key = full.people[id(&full, &e.avery_name) as usize].key.clone();
    let s = run_with(&options(false, vec![avery_key]), &contacts());
    assert!(s.people.iter().all(|p| p.display_name != e.avery_name));
    let avery_total = e
        .one_to_one
        .iter()
        .find(|(n, _)| n == &e.avery_name)
        .unwrap()
        .1;
    assert_eq!(
        s.totals.sent + s.totals.received + avery_total,
        e.sent + e.received
    );
    assert_eq!(s.top_people.unwrap().ranked.len(), 5);
    assert_eq!(s.totals.people, e.people_texted - 1);

    // Someone I only know from a group chat is counted, and can be left out.
    let nico_key = full.people[id(&full, &e.group_only_name) as usize]
        .key
        .clone();
    let s = run_with(&options(false, vec![nico_key]), &contacts());
    assert_eq!(s.totals.people, e.people_texted - 1);
}

const MY_NUMBER: &str = "+12015550190";
const MY_EMAIL: &str = "me@example.com";

/// A copy of the fixture with one more 1:1: me texting `handle`. Like a real
/// chat with yourself, each note is there twice, as sent and as received.
fn db_with_self_chat(file: &str, handle: &str) -> (PathBuf, Connection) {
    let path = fixture().dir.join(file);
    std::fs::copy(db(), &path).unwrap();
    let conn = Connection::open(&path).unwrap();
    conn.execute(
        "INSERT INTO handle (id, service) VALUES (?1, 'iMessage')",
        [handle],
    )
    .unwrap();
    let handle_id = conn.last_insert_rowid();
    conn.execute(
        "INSERT INTO chat (guid, style, chat_identifier, service_name)
         VALUES (?1, 45, ?2, 'iMessage')",
        params![format!("iMessage;-;{handle}"), handle],
    )
    .unwrap();
    let chat_id = conn.last_insert_rowid();
    conn.execute(
        "INSERT INTO chat_handle_join (chat_id, handle_id) VALUES (?1, ?2)",
        params![chat_id, handle_id],
    )
    .unwrap();
    let date = source::raw_timestamp("2026-05-05T16:00:00Z".parse().unwrap());
    for from_me in [true, false] {
        conn.execute(
            "INSERT INTO message (guid, text, handle_id, date, is_from_me)
             VALUES (?1, 'buy oat milk', ?2, ?3, ?4)",
            params![format!("self-{from_me}"), handle_id, date, from_me],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO chat_message_join (chat_id, message_id, message_date)
             VALUES (?1, ?2, ?3)",
            params![chat_id, conn.last_insert_rowid(), date],
        )
        .unwrap();
    }
    (path, conn)
}

fn stats_of(path: &Path, contacts: &dyn ContactsProvider) -> WrappedStats {
    let run = RunContext {
        region: Some(&fixture().expected.region),
        now: now(),
        demo: true,
    };
    compute_stats(path, &options(true, vec![]), contacts, &run, &mut |_| {}).unwrap()
}

#[test]
fn a_chat_with_myself_is_ignored() {
    let without = run(true);

    // My number is on the messages themselves.
    let (path, conn) = db_with_self_chat("self-caller-id.db", MY_NUMBER);
    // Control: with nothing saying the number is mine, it's someone else.
    let s = stats_of(&path, &contacts());
    assert_eq!(s.totals.people, without.totals.people + 1);
    assert_eq!(s.totals.sent, without.totals.sent + 1);
    assert_eq!(s.totals.received, without.totals.received + 1);
    conn.execute("UPDATE message SET destination_caller_id = ?1", [MY_NUMBER])
        .unwrap();
    assert!(stats_of(&path, &contacts()) == without);

    // Only the chat's account says so.
    let (path, conn) = db_with_self_chat("self-account.db", MY_EMAIL);
    conn.execute(
        "UPDATE chat SET account_login = ?1",
        [format!("E:{MY_EMAIL}")],
    )
    .unwrap();
    assert!(stats_of(&path, &contacts()) == without);

    // I text my email, the database knows my number, my card links the two.
    let (path, conn) = db_with_self_chat("self-card.db", MY_EMAIL);
    conn.execute("UPDATE message SET destination_caller_id = ?1", [MY_NUMBER])
        .unwrap();
    let mut cards = contacts().load().unwrap();
    cards.push(ContactCard {
        given_name: Some("Robin".into()),
        phones: vec!["(201) 555-0190".into()],
        emails: vec![MY_EMAIL.into()],
        ..Default::default()
    });
    assert!(stats_of(&path, &FakeContacts::new(cards)) == without);
}

#[test]
fn without_contacts_phone_formats_still_merge() {
    let e = &fixture().expected;
    let s = run_with(&options(false, vec![]), &NoContacts);
    // Jordan's two phone formats are one person; the email is another.
    let jordan_phone = s.people.iter().filter(|p| p.key == e.merged.key).count();
    assert_eq!(jordan_phone, 1);
    assert!(s.people.iter().any(|p| p.key == e.merged.keys[1]));
    assert_eq!(s.people.len() as u32, e.people_count + 1);
    assert!(s.people.iter().all(|p| !p.matched_contact));
    assert!(s.people.iter().any(|p| p.display_name == "(201) 555-0100"));
    assert_eq!(s.totals.sent, e.sent);
}

#[test]
fn local_time_edges() {
    let e = &fixture().expected;
    let s = run(false);
    let avery = s.people[id(&s, &e.avery_name) as usize].key.clone();
    let db = source::open(&db()).unwrap();
    let opts = source::LoadOptions {
        year: e.year,
        tz: e.tz.parse().unwrap(),
        region: receipts_core::people::parse_region(&e.region),
        excluded_people: &[],
    };
    let cards = contacts().load().unwrap();
    let ds = source::load(&db, &opts, &cards, &mut |_| {}).unwrap();
    let avery_idx = ds.people.iter().position(|p| p.key == avery).unwrap() as u32;
    let fmt = |m: &receipts_core::norm::NormMsg| m.local.format("%Y-%m-%d %H:%M").to_string();

    // Year boundaries are local: the first and last moments of 2026 in New York.
    let msgs: Vec<_> = ds.msgs.iter().filter(|m| m.is_message()).collect();
    assert!(
        msgs.iter()
            .any(|m| m.person == Some(avery_idx) && fmt(m) == "2026-01-01 00:15")
    );
    assert!(msgs.iter().any(|m| fmt(m) == "2026-12-31 22:01"));
    assert!(msgs.iter().all(|m| fmt(m).starts_with("2026-")));

    // Spring forward: no wall-clock 02:xx on March 8; 01:30 and 03:30 exist.
    let mar8: Vec<_> = msgs
        .iter()
        .filter(|m| fmt(m).starts_with("2026-03-08"))
        .collect();
    assert!(mar8.iter().all(|m| m.local.hour() != 2));
    let avery_mar8: Vec<String> = mar8
        .iter()
        .filter(|m| m.person == Some(avery_idx))
        .map(|m| fmt(m))
        .collect();
    assert!(avery_mar8.contains(&"2026-03-08 01:30".into()));
    assert!(avery_mar8.contains(&"2026-03-08 03:30".into()));

    // Fall back: two messages at 01:30 local, an hour apart in real time.
    let twice: Vec<_> = msgs
        .iter()
        .filter(|m| m.person == Some(avery_idx) && fmt(m) == "2026-11-01 01:30")
        .collect();
    assert_eq!(twice.len(), 2);
    assert_eq!(twice[1].utc_ms - twice[0].utc_ms, 3_600_000);
}

#[test]
fn available_years_are_local() {
    let years = receipts_core::available_years(&db(), Some(&fixture().expected.tz)).unwrap();
    assert_eq!(years, fixture().expected.available_years);
}

#[test]
fn database_is_never_modified() {
    let path = db();
    fixture();
    let before = std::fs::read(&path).unwrap();
    let mtime: SystemTime = std::fs::metadata(&path).unwrap().modified().unwrap();
    let _ = run(true);
    let _ = receipts_core::available_years(&path, None).unwrap();
    assert_eq!(std::fs::metadata(&path).unwrap().modified().unwrap(), mtime);
    assert!(
        std::fs::read(&path).unwrap() == before,
        "database bytes changed"
    );
    for suffix in ["-wal", "-shm", "-journal"] {
        let mut side = path.as_os_str().to_owned();
        side.push(suffix);
        assert!(!PathBuf::from(side).exists(), "{suffix} file created");
    }
}

#[test]
fn computes_quickly() {
    fixture();
    let started = Instant::now();
    let s = run(true);
    let ms = started.elapsed().as_millis();
    let rows = s.totals.sent + s.totals.received;
    eprintln!("computed {rows} messages in {ms} ms");
    // Release target: < 2 s. Debug builds get headroom.
    let limit = if cfg!(debug_assertions) {
        15_000
    } else {
        2_000
    };
    assert!(ms < limit, "{ms} ms");
}

/// `fixtures/demo-stats.json` is what demo mode and `pnpm dev:web` show. It
/// must match the engine's output on the synthetic DB; `UPDATE_DEMO=1`
/// rewrites it.
#[test]
fn demo_stats_are_current() {
    let s = run(true);
    let json = serde_json::to_string_pretty(&s).unwrap() + "\n";
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/demo-stats.json");
    if std::env::var_os("UPDATE_DEMO").is_some() {
        std::fs::write(&path, &json).unwrap();
    }
    let committed = std::fs::read_to_string(&path).unwrap_or_default();
    assert!(
        committed == json,
        "fixtures/demo-stats.json is stale: run `pnpm synth`"
    );
    insta::assert_json_snapshot!("demo_stats", s);
}
