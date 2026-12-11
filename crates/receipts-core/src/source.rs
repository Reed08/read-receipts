//! The only module that queries a Messages database: the Mac's `chat.db`, or
//! an iPhone backup's `sms.db` held in memory. Reads it read-only through
//! `imessage-database` and turns it into our own [`Dataset`].

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::ops::Deref;
use std::path::Path;
use std::time::Duration;

use chrono::{DateTime, Datelike, NaiveDate, TimeZone, Utc};
use chrono_tz::Tz;
use imessage_database::rusqlite::{self, ErrorCode};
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
    #[error("the Messages database is busy right now; try again in a moment")]
    Busy,
    #[error("this Messages database format isn't supported yet: {0}")]
    Unsupported(String),
}

/// `true` for SQLite "database is busy/locked" errors.
fn is_busy(e: &rusqlite::Error) -> bool {
    matches!(
        e.sqlite_error_code(),
        Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked)
    )
}

impl From<rusqlite::Error> for SourceError {
    fn from(e: rusqlite::Error) -> Self {
        if is_busy(&e) {
            SourceError::Busy
        } else {
            SourceError::Unsupported(e.to_string())
        }
    }
}

impl From<TableError> for SourceError {
    fn from(e: TableError) -> Self {
        match e {
            TableError::QueryError(q)
            | TableError::CannotConnect(TableConnectError::Permissions(q))
                if is_busy(&q) =>
            {
                SourceError::Busy
            }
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

/// An open, read-only Messages database: either the live `chat.db`, or a
/// backup's copy held entirely in memory.
///
/// There is deliberately no copy fallback for the live file: a WAL reader is
/// never blocked by Messages writing, a busy timeout covers checkpoints, and a
/// copy would put the user's messages on disk (and could not be made
/// consistent if SQLite itself can't read the file).
pub struct Db {
    conn: Backing,
    caps: Capabilities,
}

enum Backing {
    File(Connection),
    Memory(MemoryDb),
}

impl Deref for Backing {
    type Target = Connection;
    fn deref(&self) -> &Connection {
        match self {
            Backing::File(c) => c,
            Backing::Memory(m) => m,
        }
    }
}

/// Keep SQLite's scratch space (large sorts, temporary indexes) in memory, so
/// no message data is ever spilled to a temporary file.
const IN_MEMORY_TEMP: &str = "PRAGMA temp_store = MEMORY;";

/// A read-only connection over a whole database file held in memory.
pub(crate) struct MemoryDb {
    // Field order matters: the connection closes before the bytes are freed.
    // Both are private, so neither can be moved out on its own.
    conn: Connection,
    _image: Vec<u8>,
}

impl Deref for MemoryDb {
    type Target = Connection;
    fn deref(&self) -> &Connection {
        &self.conn
    }
}

impl MemoryDb {
    pub(crate) fn open(mut image: Vec<u8>) -> Result<MemoryDb, SourceError> {
        const HEADER: &[u8] = b"SQLite format 3\0";
        if image.len() < 100 || !image.starts_with(HEADER) {
            return Err(SourceError::Unsupported("not a database".into()));
        }
        // An in-memory database can't be in WAL mode, which an iPhone's
        // databases are. Bytes 18 and 19 are the write and read format
        // versions; 1 means a rollback journal. A backup's copy already has
        // the WAL committed into it, so nothing is lost.
        // https://sqlite.org/c3ref/deserialize.html
        for version in &mut image[18..20] {
            if *version == 2 {
                *version = 1;
            }
        }
        let len = i64::try_from(image.len())
            .map_err(|_| SourceError::Unsupported("database too large".into()))?;
        let conn = Connection::open_in_memory()?;
        // SAFETY: `image` is `len` initialized bytes. It moves into the
        // returned `MemoryDb` (its heap buffer stays put), is never touched
        // again, and outlives `conn`. READONLY means SQLite never writes to,
        // resizes or frees it.
        let rc = unsafe {
            rusqlite::ffi::sqlite3_deserialize(
                conn.handle(),
                c"main".as_ptr(),
                image.as_mut_ptr(),
                len,
                len,
                rusqlite::ffi::SQLITE_DESERIALIZE_READONLY,
            )
        };
        if rc != rusqlite::ffi::SQLITE_OK {
            return Err(SourceError::Unsupported(format!("SQLite error {rc}")));
        }
        conn.execute_batch(IN_MEMORY_TEMP)?;
        conn.execute_batch("PRAGMA query_only = ON;")?;
        Ok(MemoryDb {
            conn,
            _image: image,
        })
    }
}

impl Db {
    /// Open a Messages database that's already in memory, read-only.
    pub(crate) fn from_image(image: Vec<u8>) -> Result<Db, SourceError> {
        Db::check(Backing::Memory(MemoryDb::open(image)?))
    }

    /// Make sure it really is a Messages database we can read.
    fn check(conn: Backing) -> Result<Db, SourceError> {
        let caps = Capabilities::determine(&conn)?;
        conn.query_row("SELECT COUNT(*) FROM message LIMIT 1", [], |_| Ok(()))?;
        Ok(Db { conn, caps })
    }
}

/// How long to wait on a locked database before reporting [`SourceError::Busy`].
pub const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

/// Open read-only, waiting up to [`BUSY_TIMEOUT`] for locks.
pub fn open(path: &Path) -> Result<Db, SourceError> {
    open_with_timeout(path, BUSY_TIMEOUT)
}

fn open_with_timeout(path: &Path, timeout: Duration) -> Result<Db, SourceError> {
    guard::check_path(path)?;
    let conn = get_connection(path)?;
    conn.busy_timeout(timeout)?;
    conn.execute_batch(IN_MEMORY_TEMP)?;
    Db::check(Backing::File(conn))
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

/// Years (local to `tz`) that actually contain messages, newest first.
/// Gaps between years stay gaps: a year with no rows is never offered.
pub fn available_years(db: &Db, tz: &Tz) -> Result<Vec<i32>, SourceError> {
    let mut stmt = db
        .conn
        .prepare("SELECT date FROM message WHERE date > 0 AND item_type = 0")?;
    let mut years = BTreeSet::new();
    for raw in stmt.query_map([], |r| r.get::<_, i64>(0))? {
        if let Ok(t) = to_utc(raw?) {
            years.insert(t.with_timezone(tz).year());
        }
    }
    Ok(years.into_iter().rev().collect())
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

/// Keep only tapbacks still in place at the end. One person has at most one
/// tapback on a message, so a newer add by the same sender on the same
/// message replaces the older one (whatever its kind). A removal cancels the
/// active tapback only if it is of the same kind, so "remove Love" written
/// after "add Laugh" during a change leaves the Laugh in place.
/// `events` must be in time order. Returns the surviving adds, in time order.
pub fn resolve_tapbacks(
    events: Vec<TapEvent>,
    target_from_me: &HashMap<String, bool>,
) -> Vec<NormMsg> {
    let mut active: HashMap<(Option<PersonIdx>, String), (usize, ReactionKind)> = HashMap::new();
    let mut adds: Vec<Option<NormMsg>> = Vec::new();
    for ev in events {
        let key = (ev.sender, ev.target_guid.clone());
        if ev.added {
            let mut msg = ev.msg;
            msg.kind = MsgKind::Reaction(Reaction {
                kind: ev.kind,
                target_from_me: target_from_me.get(&ev.target_guid).copied(),
            });
            if let Some((prev, _)) = active.insert(key, (adds.len(), ev.kind)) {
                adds[prev] = None;
            }
            adds.push(Some(msg));
        } else if let Some(&(prev, kind)) = active.get(&key)
            && kind == ev.kind
        {
            adds[prev] = None;
            active.remove(&key);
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

/// Chats with no `chat_handle_join` rows (seen in older or migrated
/// databases) get their participants from the handles on their messages.
fn fill_missing_participants(
    db: &Db,
    chat_rows: &HashMap<i32, Chat>,
    participants: &mut HashMap<i32, BTreeSet<i32>>,
) -> Result<(), SourceError> {
    let mut empty: Vec<i32> = chat_rows
        .keys()
        .copied()
        .filter(|c| participants.get(c).is_none_or(BTreeSet::is_empty))
        .collect();
    if empty.is_empty() {
        return Ok(());
    }
    empty.sort_unstable();
    let ids = empty
        .iter()
        .map(i32::to_string)
        .collect::<Vec<_>>()
        .join(", ");
    let mut stmt = db.conn.prepare(&format!(
        "SELECT DISTINCT j.chat_id, m.handle_id FROM chat_message_join j
         JOIN message m ON m.ROWID = j.message_id
         WHERE j.chat_id IN ({ids}) AND m.handle_id > 0"
    ))?;
    for row in stmt.query_map([], |r| Ok((r.get::<_, i32>(0)?, r.get::<_, i32>(1)?)))? {
        let (chat, handle) = row?;
        participants.entry(chat).or_default().insert(handle);
    }
    Ok(())
}

fn build_chats(db: &Db, res: &Resolution) -> Result<Chats, SourceError> {
    let mut participants = ChatToHandle::participants_by_chat(&db.conn)?;
    let lookup = ChatToHandle::get_chat_lookup_map(&db.conn).unwrap_or_default();
    let chat_rows = Chat::by_rowid(&db.conn)?;
    fill_missing_participants(db, &chat_rows, &mut participants)?;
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

/// My own numbers and emails, as the database records them: the address each
/// message was sent to or from, and the account each chat belongs to
/// (`P:+1…` or `E:…`). Either column may be missing from older databases.
fn own_addresses(db: &Db) -> Result<Vec<String>, SourceError> {
    let mut out = Vec::new();
    for sql in [
        "SELECT DISTINCT destination_caller_id FROM message",
        "SELECT DISTINCT account_login FROM chat",
    ] {
        let mut stmt = match db.conn.prepare(sql) {
            Ok(s) => s,
            Err(e) if is_busy(&e) => return Err(e.into()),
            Err(_) => continue,
        };
        for row in stmt.query_map([], |r| r.get::<_, Option<String>>(0))? {
            let Some(raw) = row? else { continue };
            let address = raw
                .strip_prefix("P:")
                .or_else(|| raw.strip_prefix("E:"))
                .unwrap_or(&raw);
            if !address.trim().is_empty() {
                out.push(address.to_owned());
            }
        }
    }
    Ok(out)
}

/// The people who are me: anyone with one of my addresses, or with an address
/// that shares a contact card with one.
fn find_me(
    res: &Resolution,
    own: &[String],
    cards: &[ContactCard],
    region: Option<country::Id>,
) -> HashSet<PersonIdx> {
    let key = |raw: &String| {
        people::normalize_handle(raw, region)
            .key()
            .map(str::to_owned)
    };
    let mut mine: HashSet<String> = own.iter().filter_map(key).collect();
    let from_cards: Vec<String> = cards
        .iter()
        .map(|c| c.phones.iter().chain(&c.emails).filter_map(key))
        .map(Iterator::collect::<Vec<_>>)
        .filter(|keys| keys.iter().any(|k| mine.contains(k)))
        .flatten()
        .collect();
    mine.extend(from_cards);
    res.people
        .iter()
        .enumerate()
        .filter(|(_, p)| p.keys.iter().any(|k| mine.contains(k)))
        .map(|(i, _)| i as PersonIdx)
        .collect()
}

/// Read one calendar year (local time) from an open database.
pub fn load(
    db: &Db,
    opts: &LoadOptions<'_>,
    cards: &[ContactCard],
    progress: &mut dyn FnMut(Progress),
) -> Result<Dataset, SourceError> {
    let handles = Handle::load(&db.conn)?;
    let mut res = people::resolve_people(&handles, cards, opts.region);
    // My own handles are nobody: a chat with myself ends up with no members
    // and is skipped, like a short code's.
    let me = find_me(&res, &own_addresses(db)?, cards, opts.region);
    res.handle_person.retain(|_, p| !me.contains(p));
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
            continue; // only short codes, businesses or my own handles
        }
        let from_me = m.is_from_me();
        let sender = if from_me {
            None
        } else {
            match m.handle_id.and_then(|h| res.handle_person.get(&h)) {
                Some(&p) => Some(p),
                None => continue, // short code, business, me, or unknown sender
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

    fn surviving(events: Vec<TapEvent>) -> Vec<(i64, ReactionKind)> {
        let targets = HashMap::from([("A".to_string(), true), ("B".to_string(), false)]);
        resolve_tapbacks(events, &targets)
            .iter()
            .map(|m| (m.utc_ms, m.reaction().unwrap().kind))
            .collect()
    }

    #[test]
    fn removals_cancel_adds() {
        use ReactionKind::*;
        let out = surviving(vec![
            tap(1, Some(1), "A", Love, true),
            tap(2, Some(1), "A", Love, false),
            tap(3, None, "B", Like, true),
            tap(4, Some(2), "A", Love, false), // nothing to remove
        ]);
        assert_eq!(out, vec![(3, Like)]);
        let targets = HashMap::from([("B".to_string(), false)]);
        let r = resolve_tapbacks(vec![tap(3, None, "B", Like, true)], &targets);
        assert_eq!(r[0].reaction().unwrap().target_from_me, Some(false));
        let r = resolve_tapbacks(vec![tap(3, None, "Z", Like, true)], &targets);
        assert_eq!(r[0].reaction().unwrap().target_from_me, None);
    }

    #[test]
    fn a_change_replaces_the_old_tapback() {
        use ReactionKind::*;
        // Love → Laugh with no removal row: one reaction, the Laugh.
        assert_eq!(
            surviving(vec![
                tap(1, Some(1), "A", Love, true),
                tap(2, Some(1), "A", Laugh, true)
            ]),
            vec![(2, Laugh)]
        );
        // Removal of the old kind written after the new add: Laugh stays.
        assert_eq!(
            surviving(vec![
                tap(1, Some(1), "A", Love, true),
                tap(2, Some(1), "A", Laugh, true),
                tap(3, Some(1), "A", Love, false),
            ]),
            vec![(2, Laugh)]
        );
        // Removal written before the new add: same result.
        assert_eq!(
            surviving(vec![
                tap(1, Some(1), "A", Love, true),
                tap(2, Some(1), "A", Love, false),
                tap(3, Some(1), "A", Laugh, true),
            ]),
            vec![(3, Laugh)]
        );
        // Different senders on one message each keep theirs.
        assert_eq!(
            surviving(vec![
                tap(1, Some(1), "A", Love, true),
                tap(2, Some(2), "A", Love, true)
            ]),
            vec![(1, Love), (2, Love)]
        );
    }

    #[test]
    fn busy_errors_are_reported_as_busy() {
        let busy = rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_BUSY),
            None,
        );
        assert!(matches!(
            SourceError::from(TableError::QueryError(busy)),
            SourceError::Busy
        ));
        let other = rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CORRUPT),
            None,
        );
        assert!(matches!(
            SourceError::from(other),
            SourceError::Unsupported(_)
        ));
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

    /// A tiny database with the synthetic schema and messages at the given UTC times.
    fn tiny_db(name: &str, times: &[DateTime<Utc>]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("source-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("tiny.db");
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(synth_db::write::SCHEMA).unwrap();
        for (i, t) in times.iter().enumerate() {
            conn.execute(
                "INSERT INTO message (guid, text, date) VALUES (?1, 'x', ?2)",
                rusqlite::params![format!("g{i}"), raw_timestamp(*t)],
            )
            .unwrap();
        }
        path
    }

    #[test]
    fn available_years_skip_empty_years() {
        let at = |y| Utc.with_ymd_and_hms(y, 6, 1, 12, 0, 0).unwrap();
        let path = tiny_db("years", &[at(2015), at(2020), at(2020), at(2026)]);
        let db = open(&path).unwrap();
        assert_eq!(
            available_years(&db, &chrono_tz::UTC).unwrap(),
            vec![2026, 2020, 2015]
        );
        // Local years: 2020-01-01 03:00 UTC is still 2019 in New York.
        let path = tiny_db(
            "local",
            &[Utc.with_ymd_and_hms(2020, 1, 1, 3, 0, 0).unwrap()],
        );
        let db = open(&path).unwrap();
        let ny: Tz = "America/New_York".parse().unwrap();
        assert_eq!(available_years(&db, &ny).unwrap(), vec![2019]);
    }

    #[test]
    fn a_locked_database_is_busy_not_copied() {
        let path = tiny_db(
            "busy",
            &[Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap()],
        );
        // Opened first; then another process locks the file mid-read.
        // (Locks taken before opening also end as `Busy`, after rusqlite's own
        // 5 s open-time wait inside imessage-database's `get_connection`.)
        let db = open_with_timeout(&path, Duration::from_millis(200)).unwrap();
        let writer = Connection::open(&path).unwrap();
        writer.execute_batch("BEGIN EXCLUSIVE;").unwrap();
        let temp_before: Vec<_> = std::fs::read_dir(std::env::temp_dir())
            .unwrap()
            .flatten()
            .map(|e| e.file_name())
            .collect();
        let err = available_years(&db, &chrono_tz::UTC).unwrap_err();
        assert!(matches!(err, SourceError::Busy), "{err}");
        let temp_after: Vec<_> = std::fs::read_dir(std::env::temp_dir())
            .unwrap()
            .flatten()
            .map(|e| e.file_name())
            .collect();
        assert!(
            temp_after
                .iter()
                .all(|n| temp_before.contains(n)
                    || !n.to_string_lossy().starts_with("read-receipts"))
        );
        writer.execute_batch("ROLLBACK;").unwrap();
        assert_eq!(available_years(&db, &chrono_tz::UTC).unwrap(), vec![2026]);
    }

    /// The bytes of a tiny database, switched to WAL mode like an iPhone's.
    fn wal_image() -> Vec<u8> {
        let path = tiny_db(
            "image",
            &[Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap()],
        );
        let conn = Connection::open(&path).unwrap();
        conn.pragma_update(None, "journal_mode", "wal").unwrap();
        drop(conn); // closing checkpoints and removes the -wal file
        let bytes = std::fs::read(&path).unwrap();
        assert_eq!(&bytes[18..20], &[2, 2], "fixture should be in WAL mode");
        bytes
    }

    #[test]
    fn a_wal_mode_database_opens_from_memory_read_only() {
        let db = Db::from_image(wal_image()).unwrap();
        assert_eq!(available_years(&db, &chrono_tz::UTC).unwrap(), vec![2026]);
        assert!(db.conn.execute("DELETE FROM message", []).is_err());
        let temp_store: i32 = db
            .conn
            .query_row("PRAGMA temp_store", [], |r| r.get(0))
            .unwrap();
        assert_eq!(temp_store, 2, "sorting must stay in memory");
    }

    #[test]
    fn the_live_database_also_keeps_temp_data_in_memory() {
        let path = tiny_db(
            "temp",
            &[Utc.with_ymd_and_hms(2026, 1, 1, 0, 0, 0).unwrap()],
        );
        let db = open(&path).unwrap();
        let temp_store: i32 = db
            .conn
            .query_row("PRAGMA temp_store", [], |r| r.get(0))
            .unwrap();
        assert_eq!(temp_store, 2);
    }

    #[test]
    fn junk_is_not_a_database() {
        for junk in [Vec::new(), vec![0u8; 4096], b"SQLite format 3\0".to_vec()] {
            assert!(Db::from_image(junk).is_err());
        }
    }

    #[test]
    fn raw_timestamps_round_trip() {
        let t = Utc.with_ymd_and_hms(2026, 3, 8, 7, 30, 0).unwrap();
        assert_eq!(to_utc(raw_timestamp(t)).unwrap(), t);
    }
}
