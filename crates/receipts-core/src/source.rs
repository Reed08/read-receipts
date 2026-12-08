//! The only module that touches `chat.db`. Reads it read-only through
//! `imessage-database` and turns it into our own [`Dataset`].

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};

use chrono::{DateTime, Datelike, NaiveDate, TimeZone, Utc};
use chrono_tz::Tz;
use imessage_database::{
    error::table::{TableConnectError, TableError},
    message_types::variants::{Tapback, TapbackAction, Variant},
    rusqlite::Connection,
    tables::{
        capabilities::Capabilities, chat::Chat, chat_handle::ChatToHandle, handle::Handle,
        messages::Message, table::get_connection,
    },
    util::{
        dates::{MESSAGES_EPOCH_UNIX_SECS, TIMESTAMP_FACTOR, to_utc},
        query_context::QueryContext,
    },
};
use phonenumber::country;

use crate::contacts::ContactCard;
use crate::engine::text;
use crate::guard;
use crate::norm::{
    ChatIdx, ChatInfo, Dataset, MsgKind, NormMsg, PersonIdx, Reaction, ReactionKind,
};
use crate::people::{self, Resolution};
use crate::stats::Progress;

#[derive(Debug, thiserror::Error)]
pub enum SourceError {
    #[error(transparent)]
    Guard(#[from] guard::GuardError),
    #[error("no permission to read the Messages database (Full Disk Access)")]
    NoAccess,
    #[error("the Messages database was not found")]
    NotFound,
    #[error("this Messages database format isn't supported yet: {0}")]
    Unsupported(String),
    #[error("could not copy the database: {0}")]
    Copy(std::io::ErrorKind),
}

impl From<TableError> for SourceError {
    fn from(e: TableError) -> Self {
        match e {
            TableError::CannotConnect(TableConnectError::Inaccessible(..))
            | TableError::CannotConnect(TableConnectError::Permissions(_)) => SourceError::NoAccess,
            TableError::CannotConnect(TableConnectError::DoesNotExist(..)) => SourceError::NotFound,
            other => SourceError::Unsupported(other.to_string()),
        }
    }
}

pub struct LoadOptions<'a> {
    pub year: i32,
    pub tz: Tz,
    pub region: Option<country::Id>,
    pub excluded_people: &'a [String],
}

/// An open, read-only database. If the live file could not be read (for
/// example a WAL database mid-write), it is a private copy that is deleted
/// on drop.
pub struct Db {
    pub conn: Connection,
    pub caps: Capabilities,
    _copy: Option<TempCopy>,
}

struct TempCopy(PathBuf);

impl Drop for TempCopy {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Open read-only; fall back to a private snapshot copy if the live file fails.
pub fn open(path: &Path) -> Result<Db, SourceError> {
    guard::check_path(path)?;
    match try_open(path) {
        Ok((conn, caps)) => Ok(Db {
            conn,
            caps,
            _copy: None,
        }),
        Err(e @ (SourceError::NoAccess | SourceError::NotFound | SourceError::Guard(_))) => Err(e),
        Err(_) => open_copy(path),
    }
}

fn try_open(path: &Path) -> Result<(Connection, Capabilities), SourceError> {
    let conn = get_connection(path)?;
    let caps = Capabilities::determine(&conn)?;
    conn.query_row("SELECT COUNT(*) FROM message LIMIT 1", [], |_| Ok(()))
        .map_err(|e| SourceError::Unsupported(e.to_string()))?;
    Ok((conn, caps))
}

fn open_copy(path: &Path) -> Result<Db, SourceError> {
    let nanos = Utc::now().timestamp_nanos_opt().unwrap_or_default();
    let dir = std::env::temp_dir().join(format!("read-receipts-{}-{nanos}", std::process::id()));
    std::fs::create_dir(&dir).map_err(|e| SourceError::Copy(e.kind()))?;
    let copy = TempCopy(dir.clone());
    let target = dir.join("chat.db");
    std::fs::copy(path, &target).map_err(|e| SourceError::Copy(e.kind()))?;
    for suffix in ["-wal", "-shm"] {
        let mut side = path.as_os_str().to_owned();
        side.push(suffix);
        let side = PathBuf::from(side);
        if side.exists() {
            let mut dest = target.as_os_str().to_owned();
            dest.push(suffix);
            std::fs::copy(&side, PathBuf::from(dest)).map_err(|e| SourceError::Copy(e.kind()))?;
        }
    }
    let (conn, caps) = try_open(&target)?;
    Ok(Db {
        conn,
        caps,
        _copy: Some(copy),
    })
}

/// Raw Messages timestamp (ns since 2001-01-01 UTC) for a UTC instant.
pub fn raw_timestamp(t: DateTime<Utc>) -> i64 {
    (t.timestamp() - MESSAGES_EPOCH_UNIX_SECS) * TIMESTAMP_FACTOR
        + i64::from(t.timestamp_subsec_nanos())
}

fn local_midnight(tz: &Tz, date: NaiveDate) -> DateTime<Utc> {
    tz.from_local_datetime(&date.and_hms_opt(0, 0, 0).unwrap_or_default())
        .earliest()
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|| date.and_hms_opt(0, 0, 0).unwrap_or_default().and_utc())
}

/// Years with at least one message, in the given zone, newest first.
pub fn available_years(db: &Db, tz: &Tz) -> Result<Vec<i32>, SourceError> {
    let (min, max): (Option<i64>, Option<i64>) = db
        .conn
        .query_row(
            "SELECT MIN(date), MAX(date) FROM message WHERE date > 0",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|e| SourceError::Unsupported(e.to_string()))?;
    let year = |raw: i64| to_utc(raw).ok().map(|d| d.with_timezone(tz).year());
    Ok(match (min.and_then(year), max.and_then(year)) {
        (Some(a), Some(b)) => (a..=b).rev().collect(),
        _ => Vec::new(),
    })
}

/// A tapback event before add/remove pairs are resolved.
#[derive(Clone)]
pub struct TapEvent {
    pub msg: NormMsg,
    /// `None` = me.
    pub sender: Option<PersonIdx>,
    pub target_guid: String,
    pub kind: ReactionKind,
    pub added: bool,
}

/// Keep only tapbacks still in place at the end: a later removal by the same
/// sender of the same kind on the same message cancels an earlier add.
/// `events` must be in time order. Returns the surviving adds, in time order.
pub fn resolve_tapbacks(
    events: Vec<TapEvent>,
    target_from_me: &HashMap<String, bool>,
) -> Vec<NormMsg> {
    let mut active: HashMap<(Option<PersonIdx>, String, ReactionKind), usize> = HashMap::new();
    let mut adds: Vec<Option<NormMsg>> = Vec::new();
    for ev in events {
        let key = (ev.sender, ev.target_guid.clone(), ev.kind);
        if ev.added {
            let mut msg = ev.msg;
            msg.kind = MsgKind::Reaction(Reaction {
                kind: ev.kind,
                target_from_me: target_from_me.get(&ev.target_guid).copied(),
            });
            if let Some(prev) = active.insert(key, adds.len()) {
                adds[prev] = None;
            }
            adds.push(Some(msg));
        } else if let Some(prev) = active.remove(&key) {
            adds[prev] = None;
        }
    }
    adds.into_iter().flatten().collect()
}

fn reaction_kind(t: &Tapback<'_>) -> ReactionKind {
    match t {
        Tapback::Loved => ReactionKind::Love,
        Tapback::Liked => ReactionKind::Like,
        Tapback::Disliked => ReactionKind::Dislike,
        Tapback::Laughed => ReactionKind::Laugh,
        Tapback::Emphasized => ReactionKind::Emphasize,
        Tapback::Questioned => ReactionKind::Question,
        Tapback::Emoji(_) => ReactionKind::Emoji,
        Tapback::Sticker => ReactionKind::Sticker,
    }
}

struct Chats {
    /// chat row id → our chat index.
    by_rowid: HashMap<i32, ChatIdx>,
    infos: Vec<ChatInfo>,
}

fn build_chats(db: &Db, res: &Resolution) -> Result<Chats, SourceError> {
    let participants = ChatToHandle::participants_by_chat(&db.conn)?;
    let lookup = ChatToHandle::get_chat_lookup_map(&db.conn).unwrap_or_default();
    let chat_rows = Chat::by_rowid(&db.conn)?;
    let dedup = ChatToHandle::dedupe(&participants, &lookup, &res.handle_groups, &chat_rows);

    // Our index per dedup id, in a stable order.
    let mut members_of: BTreeMap<i32, BTreeSet<PersonIdx>> = BTreeMap::new();
    let mut name_of: BTreeMap<i32, (i32, String)> = BTreeMap::new();
    let mut rowids: Vec<i32> = chat_rows.keys().copied().collect();
    rowids.sort_unstable();
    for rowid in rowids {
        let Some(&d) = dedup.get(&rowid) else {
            continue;
        };
        let set = members_of.entry(d).or_default();
        for h in participants.get(&rowid).into_iter().flatten() {
            if let Some(&p) = res.handle_person.get(h) {
                set.insert(p);
            }
        }
        if let Some(name) = chat_rows.get(&rowid).and_then(Chat::display_name) {
            name_of.entry(d).or_insert((rowid, name.to_owned()));
        }
    }

    let mut index_of: HashMap<i32, ChatIdx> = HashMap::new();
    let mut infos = Vec::new();
    for (d, members) in &members_of {
        index_of.insert(*d, infos.len() as ChatIdx);
        let members: Vec<PersonIdx> = members.iter().copied().collect();
        infos.push(ChatInfo {
            is_group: members.len() > 1,
            members,
            name: name_of.get(d).map(|(_, n)| n.clone()),
        });
    }
    let by_rowid = dedup
        .iter()
        .filter_map(|(rowid, d)| index_of.get(d).map(|&i| (*rowid, i)))
        .collect();
    Ok(Chats { by_rowid, infos })
}

/// Read one calendar year (local time) from an open database.
pub fn load(
    db: &Db,
    opts: &LoadOptions<'_>,
    cards: &[ContactCard],
    progress: &mut dyn FnMut(Progress),
) -> Result<Dataset, SourceError> {
    let handles = Handle::load(&db.conn)?;
    let res = people::resolve_people(&handles, cards, opts.region);
    let chats = build_chats(db, &res)?;

    // Query a day of slack on each side; the exact local-year filter is below.
    let start = NaiveDate::from_ymd_opt(opts.year, 1, 1)
        .ok_or(SourceError::Unsupported("year out of range".into()))?;
    let end = NaiveDate::from_ymd_opt(opts.year + 1, 1, 1)
        .ok_or(SourceError::Unsupported("year out of range".into()))?;
    let ctx = QueryContext {
        start: Some(raw_timestamp(
            local_midnight(&opts.tz, start) - chrono::Duration::days(1),
        )),
        end: Some(raw_timestamp(
            local_midnight(&opts.tz, end) + chrono::Duration::days(1),
        )),
        ..QueryContext::default()
    };
    // Skip the reply-count subquery, the recently-deleted join and filter
    // codes: we use none of them, and the reply subquery is a full scan per
    // row on databases without an index for it.
    let caps = db.caps.without_derived_features();
    let total = Message::get_count(&db.conn, &caps, &ctx)?.max(0) as u32;
    progress(Progress::Reading { done: 0, total });

    let mut msgs: Vec<NormMsg> = Vec::new();
    let mut taps: Vec<TapEvent> = Vec::new();
    let mut guid_from_me: HashMap<String, bool> = HashMap::new();
    let mut skipped_rows = 0u32;

    let mut stmt = Message::stream_rows(&db.conn, &caps, &ctx)?;
    for (i, row) in Message::rows(&mut stmt, [])?.enumerate() {
        if i % 5000 == 4999 {
            progress(Progress::Reading {
                done: i as u32 + 1,
                total,
            });
        }
        let Ok(m) = row else {
            skipped_rows += 1;
            continue;
        };
        let Ok(utc) = m.date() else { continue };
        let local = utc.with_timezone(&opts.tz).naive_local();
        if local.year() != opts.year {
            continue;
        }
        if m.item_type != 0 || m.is_announcement() {
            continue;
        }
        let Some(&chat) = m.chat_rowid().and_then(|c| chats.by_rowid.get(&c)) else {
            continue;
        };
        let info = &chats.infos[chat as usize];
        if info.members.is_empty() {
            continue; // only short codes or businesses in this chat
        }
        let from_me = m.is_from_me();
        let sender = if from_me {
            None
        } else {
            match m.handle_id.and_then(|h| res.handle_person.get(&h)) {
                Some(&p) => Some(p),
                None => continue, // short code, business, or unknown sender
            }
        };
        let person = match (from_me, info.is_group) {
            (false, _) => sender,
            (true, false) => info.members.first().copied(),
            (true, true) => None,
        };
        let base = NormMsg {
            utc_ms: utc.timestamp_millis(),
            local,
            from_me,
            person,
            chat,
            is_group: info.is_group,
            kind: MsgKind::Message {
                has_attachment: m.has_attachments(),
            },
            text: None,
        };

        match m.variant() {
            Variant::Tapback(_, action, tapback) => {
                if let Some((_, target)) = m.clean_associated_guid() {
                    taps.push(TapEvent {
                        msg: base,
                        sender,
                        target_guid: target.to_owned(),
                        kind: reaction_kind(&tapback),
                        added: matches!(action, TapbackAction::Added),
                    });
                }
            }
            Variant::Normal | Variant::Edited | Variant::App(_) => {
                let is_app = matches!(m.variant(), Variant::App(_));
                let txt = m.text.as_deref().filter(|t| text::has_visible_text(t));
                if txt.is_none() && !m.has_attachments() && !is_app {
                    continue;
                }
                guid_from_me.insert(m.guid.clone(), from_me);
                msgs.push(NormMsg {
                    text: txt.map(text::clean),
                    ..base
                });
            }
            Variant::SharePlay | Variant::Vote | Variant::PollUpdate | Variant::Unknown(_) => {}
        }
    }
    if skipped_rows > 0 {
        tracing::warn!(skipped_rows, "rows that failed to decode were skipped");
    }

    msgs.extend(resolve_tapbacks(taps, &guid_from_me));
    msgs.sort_by_key(|m| m.utc_ms);

    let mut ds = Dataset {
        msgs,
        people: res.people,
        chats: chats.infos,
    };
    apply_exclusions(&mut ds, opts.excluded_people);
    tracing::info!(
        messages = ds.msgs.len(),
        people = ds.people.len(),
        chats = ds.chats.len(),
        "loaded"
    );
    Ok(ds)
}

/// Drop chats where I never sent a message (spam, alerts) and everything
/// involving people the user chose to leave out.
pub fn apply_exclusions(ds: &mut Dataset, excluded_keys: &[String]) {
    let excluded: HashSet<PersonIdx> = ds
        .people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.keys.iter().any(|k| excluded_keys.contains(k)))
        .map(|(i, _)| i as PersonIdx)
        .collect();
    let mut chat_has_mine: HashSet<ChatIdx> = HashSet::new();
    for m in &ds.msgs {
        if m.from_me && m.is_message() {
            chat_has_mine.insert(m.chat);
        }
    }
    let chats = &ds.chats;
    ds.msgs.retain(|m| {
        let info = &chats[m.chat as usize];
        let excluded_one_to_one =
            !info.is_group && info.members.iter().any(|p| excluded.contains(p));
        let excluded_sender = m.person.is_some_and(|p| excluded.contains(&p)) && !m.from_me;
        chat_has_mine.contains(&m.chat) && !excluded_one_to_one && !excluded_sender
    });
    if !excluded.is_empty() {
        for c in &mut ds.chats {
            c.members.retain(|p| !excluded.contains(p));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDateTime;

    fn msg(t: i64, from_me: bool, person: Option<PersonIdx>, chat: ChatIdx) -> NormMsg {
        NormMsg {
            utc_ms: t,
            local: NaiveDateTime::default(),
            from_me,
            person,
            chat,
            is_group: false,
            kind: MsgKind::Message {
                has_attachment: false,
            },
            text: None,
        }
    }

    fn tap(
        t: i64,
        sender: Option<PersonIdx>,
        target: &str,
        kind: ReactionKind,
        added: bool,
    ) -> TapEvent {
        TapEvent {
            msg: msg(t, sender.is_none(), sender, 0),
            sender,
            target_guid: target.into(),
            kind,
            added,
        }
    }

    #[test]
    fn removals_cancel_adds() {
        let targets = HashMap::from([("A".to_string(), true), ("B".to_string(), false)]);
        let out = resolve_tapbacks(
            vec![
                tap(1, Some(1), "A", ReactionKind::Love, true),
                tap(2, Some(1), "A", ReactionKind::Laugh, true),
                tap(3, Some(1), "A", ReactionKind::Love, false),
                tap(4, None, "B", ReactionKind::Like, true),
                tap(5, Some(2), "A", ReactionKind::Love, false), // nothing to remove
                tap(6, Some(2), "C", ReactionKind::Emoji, true),
                tap(7, Some(2), "C", ReactionKind::Emoji, true), // replaces, not doubles
            ],
            &targets,
        );
        let times: Vec<i64> = out.iter().map(|m| m.utc_ms).collect();
        assert_eq!(times, vec![2, 4, 7]);
        assert_eq!(out[0].reaction().unwrap().target_from_me, Some(true));
        assert_eq!(out[1].reaction().unwrap().target_from_me, Some(false));
        assert_eq!(out[2].reaction().unwrap().target_from_me, None);
    }

    #[test]
    fn exclusions_drop_silent_chats_and_people() {
        use crate::norm::PersonInfo;
        let person = |k: &str| PersonInfo {
            key: k.into(),
            keys: vec![k.into()],
            display_name: k.into(),
            first_name: None,
            matched_contact: false,
        };
        let mut ds = Dataset {
            people: vec![person("+1"), person("+2"), person("+3")],
            chats: vec![
                ChatInfo {
                    is_group: false,
                    members: vec![0],
                    name: None,
                },
                ChatInfo {
                    is_group: false,
                    members: vec![1],
                    name: None,
                },
                ChatInfo {
                    is_group: true,
                    members: vec![0, 2],
                    name: None,
                },
                ChatInfo {
                    is_group: false,
                    members: vec![2],
                    name: None,
                },
            ],
            msgs: vec![
                msg(1, true, Some(0), 0),
                msg(2, false, Some(0), 0),
                msg(3, false, Some(1), 1), // chat 1: I never replied
                msg(4, true, None, 2),
                msg(5, false, Some(0), 2),
                msg(6, false, Some(2), 2),
                msg(7, true, Some(2), 3),
            ],
        };
        apply_exclusions(&mut ds, &["+3".to_string()]);
        let times: Vec<i64> = ds.msgs.iter().map(|m| m.utc_ms).collect();
        assert_eq!(times, vec![1, 2, 4, 5]);
        assert_eq!(ds.chats[2].members, vec![0]);
    }

    #[test]
    fn raw_timestamps_round_trip() {
        let t = Utc.with_ymd_and_hms(2026, 3, 8, 7, 30, 0).unwrap();
        assert_eq!(to_utc(raw_timestamp(t)).unwrap(), t);
    }
}
