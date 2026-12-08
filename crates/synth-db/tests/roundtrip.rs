//! The generator's blobs must read back through imessage-database's own
//! query path exactly as Messages' would.

use chrono::{TimeZone, Utc};
use imessage_database::message_types::variants::Variant;
use imessage_database::rusqlite::{Connection, params};
use imessage_database::tables::{capabilities::Capabilities, messages::Message};
use imessage_database::util::query_context::QueryContext;
use synth_db::{typedstream, write};

fn db_with(rows: &[(Option<&str>, Option<Vec<u8>>)]) -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch(write::SCHEMA).unwrap();
    conn.execute(
        "INSERT INTO chat (ROWID, guid, chat_identifier, service_name) VALUES (1, 'c', 'c', 'iMessage')",
        [],
    )
    .unwrap();
    let date = write::raw(Utc.with_ymd_and_hms(2026, 5, 1, 12, 0, 0).unwrap());
    for (i, (text, body)) in rows.iter().enumerate() {
        let rowid = i as i64 + 1;
        conn.execute(
            "INSERT INTO message (ROWID, guid, text, attributedBody, date, is_from_me, handle_id) VALUES (?1, ?2, ?3, ?4, ?5, 1, 0)",
            params![rowid, format!("00000000-0000-4000-8000-{rowid:012}"), text, body, date + rowid],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO chat_message_join VALUES (1, ?1, 0)",
            params![rowid],
        )
        .unwrap();
    }
    conn
}

fn read_texts(conn: &Connection) -> Vec<Option<String>> {
    let caps = Capabilities::determine(conn).unwrap();
    let ctx = QueryContext::default();
    let mut stmt = Message::stream_rows(conn, &caps, &ctx).unwrap();
    Message::rows(&mut stmt, [])
        .unwrap()
        .map(|m| m.unwrap().text)
        .collect()
}

#[test]
fn attributed_bodies_round_trip() {
    let long = "a much longer message ".repeat(20);
    let huge = "x".repeat(70_000);
    let samples = [
        "hi",
        "that's so real",
        "lol 😂😂 👍🏽 ❤️",
        "emoji only 🇺🇸👩‍👩‍👧",
        "\u{FFFC}",
        long.as_str(),
        huge.as_str(),
    ];
    let rows: Vec<_> = samples
        .iter()
        .map(|s| (None, Some(typedstream::encode(s))))
        .collect();
    let texts = read_texts(&db_with(&rows));
    for (got, want) in texts.iter().zip(samples) {
        assert_eq!(got.as_deref(), Some(want));
    }
}

#[test]
fn edits_and_unsends_parse() {
    let at = Utc.with_ymd_and_hms(2026, 5, 1, 12, 0, 0).unwrap();
    let conn = db_with(&[
        (Some("final"), Some(typedstream::encode("final"))),
        (None, None),
    ]);
    let edited = write::edited_summary(&["first typo".into(), "final".into()], at);
    let date = write::raw(at) + 60_000_000_000;
    conn.execute(
        "UPDATE message SET date_edited = ?1, message_summary_info = ?2 WHERE ROWID = 1",
        params![date, edited],
    )
    .unwrap();
    conn.execute(
        "UPDATE message SET date_edited = ?1, message_summary_info = ?2 WHERE ROWID = 2",
        params![date, write::unsent_summary()],
    )
    .unwrap();
    let caps = Capabilities::determine(&conn).unwrap();
    let ctx = QueryContext::default();
    let mut stmt = Message::stream_rows(&conn, &caps, &ctx).unwrap();
    let rows: Vec<Message> = Message::rows(&mut stmt, [])
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert!(matches!(rows[0].variant(), Variant::Edited));
    assert_eq!(rows[0].edited_parts.as_ref().unwrap().parts.len(), 1);
    assert_eq!(rows[0].text.as_deref(), Some("final"));
    assert!(!rows[0].is_fully_unsent());
    assert!(rows[1].is_fully_unsent() && rows[1].is_announcement());
}

#[test]
fn plain_text_column_still_works() {
    let texts = read_texts(&db_with(&[(Some("old style"), None)]));
    assert_eq!(texts, vec![Some("old style".to_owned())]);
}

#[test]
fn generated_database_reads_back() {
    let dir = std::env::temp_dir().join(format!("synth-roundtrip-{}", std::process::id()));
    let expected = synth_db::generate(&dir).unwrap();
    let conn = imessage_database::tables::table::get_connection(&dir.join("synthetic.db")).unwrap();
    let caps = Capabilities::determine(&conn)
        .unwrap()
        .without_derived_features();
    let ctx = QueryContext::default();
    let mut stmt = Message::stream_rows(&conn, &caps, &ctx).unwrap();
    let (mut rows, mut edited, mut unsent, mut tapbacks, mut decoded) = (0, 0, 0, 0, 0);
    for m in Message::rows(&mut stmt, []).unwrap() {
        let m = m.unwrap();
        rows += 1;
        if m.is_fully_unsent() {
            unsent += 1;
        } else if matches!(m.variant(), Variant::Edited) {
            edited += 1;
            assert!(m.edited_parts.is_some());
        }
        if m.is_tapback() {
            tapbacks += 1;
        }
        decoded += usize::from(m.text.is_some());
    }
    assert!(rows > 30_000, "{rows}");
    assert!(edited > 50, "{edited}");
    assert!(unsent > 10, "{unsent}");
    assert!(tapbacks > 1000, "{tapbacks}");
    assert!(decoded > 25_000, "{decoded}");
    assert!(expected.sent > 10_000);
    std::fs::remove_dir_all(dir).unwrap();
}
