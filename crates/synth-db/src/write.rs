//! Write a [`Story`] to a SQLite file with the synthetic Messages schema.

use std::path::Path;

use chrono::{DateTime, Utc};
use imessage_database::plist::{Dictionary, Value};
use imessage_database::rusqlite::{Connection, params};

use crate::story::{Body, Story};
use crate::typedstream;

pub const SCHEMA: &str = include_str!("../schema.sql");

const MESSAGES_EPOCH: i64 = 978_307_200;

pub fn raw(t: DateTime<Utc>) -> i64 {
    (t.timestamp() - MESSAGES_EPOCH) * 1_000_000_000 + i64::from(t.timestamp_subsec_nanos())
}

fn plist_bytes(v: &Value) -> Vec<u8> {
    let mut out = Vec::new();
    v.to_writer_binary(&mut out).expect("in-memory plist");
    out
}

fn part_map(len: usize) -> Value {
    let mut part = Dictionary::new();
    part.insert("le".into(), Value::from(len as i64));
    part.insert("lo".into(), Value::from(0i64));
    let mut otr = Dictionary::new();
    otr.insert("0".into(), Value::Dictionary(part));
    Value::Dictionary(otr)
}

/// `message_summary_info` for an edited message: every version, oldest first.
pub fn edited_summary(versions: &[String], at: DateTime<Utc>) -> Vec<u8> {
    let events: Vec<Value> = versions
        .iter()
        .enumerate()
        .map(|(i, text)| {
            let mut e = Dictionary::new();
            // Seconds since 2001, stored as a real (as Messages does).
            e.insert(
                "d".into(),
                Value::Real((at.timestamp() - MESSAGES_EPOCH + i as i64 * 30) as f64),
            );
            e.insert("t".into(), Value::Data(typedstream::encode(text)));
            Value::Dictionary(e)
        })
        .collect();
    let mut ec = Dictionary::new();
    ec.insert("0".into(), Value::Array(events));
    let mut root = Dictionary::new();
    root.insert(
        "otr".into(),
        part_map(versions.last().map_or(0, String::len)),
    );
    root.insert("ec".into(), Value::Dictionary(ec));
    plist_bytes(&Value::Dictionary(root))
}

/// `message_summary_info` for a fully unsent message.
pub fn unsent_summary() -> Vec<u8> {
    let mut root = Dictionary::new();
    root.insert("otr".into(), part_map(5));
    root.insert("rp".into(), Value::Array(vec![Value::from(0i64)]));
    plist_bytes(&Value::Dictionary(root))
}

pub fn write_db(story: &Story, path: &Path) -> Result<(), Box<dyn std::error::Error>> {
    for suffix in ["", "-wal", "-shm", "-journal"] {
        let mut p = path.as_os_str().to_owned();
        p.push(suffix);
        let _ = std::fs::remove_file(p);
    }
    let mut conn = Connection::open(path)?;
    conn.execute_batch(SCHEMA)?;
    let tx = conn.transaction()?;
    {
        let mut h = tx.prepare(
            "INSERT INTO handle (ROWID, id, country, service) VALUES (?1, ?2, 'us', ?3)",
        )?;
        for row in &story.handles {
            h.execute(params![row.rowid, row.id, row.service])?;
        }
        let mut c = tx.prepare(
            "INSERT INTO chat (ROWID, guid, style, state, account_id, chat_identifier, service_name, display_name, group_id)
             VALUES (?1, ?2, ?3, 3, 'synthetic-account', ?4, ?5, ?6, ?7)",
        )?;
        let mut ch =
            tx.prepare("INSERT INTO chat_handle_join (chat_id, handle_id) VALUES (?1, ?2)")?;
        for chat in &story.chats {
            let style = if chat.is_group { 43 } else { 45 };
            c.execute(params![
                chat.rowid,
                chat.guid,
                style,
                chat.identifier,
                chat.service,
                chat.display_name.as_deref().unwrap_or(""),
                format!("group-{}", chat.rowid),
            ])?;
            for handle in &chat.handles {
                ch.execute(params![chat.rowid, handle])?;
            }
        }

        let mut m = tx.prepare(
            "INSERT INTO message (ROWID, guid, text, handle_id, service, date, date_read, date_delivered,
                is_from_me, is_read, is_sent, is_delivered, is_finished, item_type, other_handle,
                group_title, group_action_type, associated_message_guid, associated_message_type,
                associated_message_emoji, balloon_bundle_id, attributedBody, message_summary_info,
                date_edited, cache_has_attachments, part_count)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?9, 1, 1, ?11, ?12, ?13, ?14, ?15, ?16,
                ?17, ?18, ?19, ?20, ?21, ?22, 1)",
        )?;
        let mut cm = tx.prepare(
            "INSERT INTO chat_message_join (chat_id, message_id, message_date) VALUES (?1, ?2, ?3)",
        )?;
        let mut a = tx.prepare(
            "INSERT INTO attachment (ROWID, guid, filename, uti, mime_type, transfer_name, total_bytes, is_outgoing)
             VALUES (?1, ?2, ?3, 'public.jpeg', 'image/jpeg', ?4, 245760, ?5)",
        )?;
        let mut ma = tx.prepare(
            "INSERT INTO message_attachment_join (message_id, attachment_id) VALUES (?1, ?2)",
        )?;

        let mut attachment_id = 0i64;
        for (i, row) in story.rows.iter().enumerate() {
            let rowid = i as i64 + 1;
            let date = raw(row.utc);
            let chat = &story.chats[row.chat];
            let service = chat.service;
            let mut text: Option<String> = None;
            let mut body_blob: Option<Vec<u8>> = None;
            let mut summary: Option<Vec<u8>> = None;
            let mut date_edited = 0i64;
            let mut item_type = 0i64;
            let mut other_handle = 0i64;
            let mut group_title: Option<String> = None;
            let mut group_action = 0i64;
            let mut assoc_guid: Option<String> = None;
            let mut assoc_type = 0i64;
            let mut assoc_emoji: Option<&str> = None;
            let mut balloon: Option<&str> = None;
            let mut has_attachment = false;
            match &row.body {
                Body::Text {
                    text: t,
                    text_column,
                    attributed,
                    history,
                } => {
                    if *text_column {
                        text = Some(t.clone());
                    }
                    if *attributed {
                        body_blob = Some(typedstream::encode(t));
                    }
                    if !history.is_empty() {
                        date_edited = date + 60_000_000_000;
                        summary = Some(edited_summary(history, row.utc));
                    }
                }
                Body::Unsent => {
                    date_edited = date + 30_000_000_000;
                    summary = Some(unsent_summary());
                }
                Body::Attachment => {
                    // Photo-only: the body is just the attachment placeholder.
                    body_blob = Some(typedstream::encode("\u{FFFC}"));
                    has_attachment = true;
                }
                Body::Url(url) => {
                    text = Some(url.clone());
                    body_blob = Some(typedstream::encode(url));
                    balloon = Some("com.apple.messages.URLBalloonProvider");
                }
                Body::Empty => {}
                Body::KeptAudio => item_type = 5,
                Body::Tapback { target, kind } => {
                    assoc_guid = Some(format!("p:0/{target}"));
                    assoc_type = i64::from(*kind);
                    if kind % 1000 == 6 {
                        assoc_emoji = Some("🫶");
                    }
                    text = Some("Reacted to a message".into());
                }
                Body::GroupEvent {
                    item_type: it,
                    action,
                    other_handle: oh,
                    title,
                } => {
                    item_type = i64::from(*it);
                    group_action = i64::from(*action);
                    other_handle = i64::from(*oh);
                    group_title = title.clone();
                }
            }
            m.execute(params![
                rowid,
                row.guid,
                text,
                row.handle,
                service,
                date,
                if row.from_me { 0 } else { date + 5_000_000_000 },
                if row.from_me { date + 2_000_000_000 } else { 0 },
                row.from_me,
                !row.from_me,
                item_type,
                other_handle,
                group_title,
                group_action,
                assoc_guid,
                assoc_type,
                assoc_emoji,
                balloon,
                body_blob,
                summary,
                date_edited,
                has_attachment,
            ])?;
            cm.execute(params![chat.rowid, rowid, date])?;
            if has_attachment {
                attachment_id += 1;
                let name = format!("IMG_{:04}.jpeg", attachment_id % 10_000);
                a.execute(params![
                    attachment_id,
                    format!("at_{attachment_id}_{}", row.guid),
                    format!("synthetic/attachments/{name}"),
                    name,
                    row.from_me,
                ])?;
                ma.execute(params![rowid, attachment_id])?;
            }
        }
    }
    tx.commit()?;
    conn.execute_batch("VACUUM;")?;
    Ok(())
}
