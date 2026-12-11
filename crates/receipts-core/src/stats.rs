//! `WrappedStats`: the only data the front end receives.
//!
//! Rust is the source of truth. `src/lib/stats/types.ts` is generated from these
//! types by `ts-rs` (see `tests/types_ts.rs`; run `pnpm gen:types` after a change).
//!
//! Every optional section is `None` when there is too little data for its slide;
//! the slide then hides itself. Text-bearing fields are `None` unless the caller
//! opted in with `include_text`.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Index into [`WrappedStats::people`].
pub type PersonId = u32;
/// Index into [`WrappedStats::groups`].
pub type GroupId = u32;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WrappedStats {
    pub meta: Meta,
    pub people: Vec<Person>,
    pub groups: Vec<GroupChat>,
    pub totals: Totals,
    pub typing: Option<Typing>,
    pub busiest_day: Option<BusiestDay>,
    pub top_people: Option<TopPeople>,
    pub monthly_race: Option<MonthlyRace>,
    pub glow_up: Option<GlowUp>,
    pub carrying: Option<Carrying>,
    pub group_mvp: Option<GroupMvp>,
    pub late_night: Option<LateNight>,
    pub reply_speed: Option<ReplySpeed>,
    pub laughs: Option<Laughs>,
    pub emoji: Option<EmojiStats>,
    pub reactions: Option<Reactions>,
    pub personality: Personality,
    pub streak: Option<Streak>,
    /// `include_text` only.
    pub signature_phrase: Option<SignaturePhrase>,
    /// `include_text` only.
    pub smashes: Option<Vec<Smash>>,
    /// `include_text` only.
    pub who_said_it: Option<Vec<WhoSaidIt>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Meta {
    pub year: i32,
    /// IANA time zone used for every local-time bucket.
    pub tz: String,
    /// RFC 3339 UTC timestamp.
    pub generated_at: String,
    pub is_partial_year: bool,
    /// `YYYY-MM-DD`, local.
    pub range_start: String,
    /// `YYYY-MM-DD`, local, inclusive.
    pub range_end: String,
    pub include_text: bool,
    pub demo: bool,
    pub engine_version: String,
}

/// Contact details are never in here: `key` is the normalized handle
/// (E.164 phone or lowercase email) used to exclude a person on a later run.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    pub id: PersonId,
    pub key: String,
    pub display_name: String,
    pub first_name: Option<String>,
    pub initials: String,
    pub matched_contact: bool,
    pub color_index: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GroupChat {
    pub id: GroupId,
    /// The chat's own display name; `None` for unnamed groups.
    pub name: Option<String>,
    pub member_ids: Vec<PersonId>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Totals {
    pub sent: u32,
    pub received: u32,
    /// Words in messages I sent.
    pub words: u32,
    /// Characters (grapheme clusters) in messages I sent.
    pub chars: u32,
    /// (sent + received) / days in range.
    pub per_day: f64,
    /// Days with at least one message.
    pub active_days: u32,
    /// Distinct people I texted with: anyone in a 1:1 chat with a message
    /// either way, plus anyone who spoke in a group where I spoke too.
    pub people: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Typing {
    pub words_sent: u32,
    /// `words_sent / novel_ref.words`, one decimal place.
    pub novels: f64,
    pub novel_ref: NovelRef,
    /// Estimate at 36 words per minute.
    pub typing_minutes: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct NovelRef {
    pub title: String,
    pub author: String,
    pub words: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BusiestDay {
    /// `YYYY-MM-DD`, local.
    pub date: String,
    pub count: u32,
    pub top_person_id: Option<PersonId>,
    /// Messages per day for the whole calendar year (365 or 366 entries).
    pub daily: Vec<u32>,
    pub median_day: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TopPeople {
    /// Up to 5, best first. 1:1 chats only.
    pub ranked: Vec<RankedPerson>,
    /// Wrong answers for the "Guess #1?" beat.
    pub decoys: Vec<PersonId>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RankedPerson {
    pub person_id: PersonId,
    pub sent: u32,
    pub received: u32,
    pub total: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyRace {
    /// One entry per month in range; each lists the racers' cumulative totals.
    pub months: Vec<Vec<RaceEntry>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct RaceEntry {
    pub person_id: PersonId,
    pub cumulative: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GlowUp {
    pub person_id: PersonId,
    /// Messages per month in the first half of the range.
    pub before: f64,
    /// Messages per month in the last three months of the range.
    pub after: f64,
    pub factor: f64,
    /// Messages per month across the range, for the before/after line.
    pub monthly: Vec<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Carrying {
    pub conversations: u32,
    /// Share of 1:1 conversations I started, 0–100.
    pub started_pct: f64,
    /// Starts the largest share of conversations with me.
    pub chase_you: Option<PersonId>,
    /// I start the largest share of conversations with them.
    pub you_chase: Option<PersonId>,
    /// Times I texted again ≥ 20 min after my own last message, with no reply between.
    pub double_texts: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct GroupMvp {
    pub group_id: GroupId,
    pub total: u32,
    pub mvp: MemberCount,
    /// The member with the fewest messages (may be 0: the "silent legend").
    pub quietest: MemberCount,
    /// My rank among all members by messages sent, 1 = most.
    pub me_rank: u32,
    pub me_count: u32,
    pub members: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct MemberCount {
    pub person_id: PersonId,
    pub count: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct LateNight {
    /// Messages sent or received 00:00–04:59 local.
    pub count: u32,
    pub pct: f64,
    pub top_person_id: Option<PersonId>,
    /// `HH:MM`: the latest a message of mine went out before 05:00.
    pub latest_local_time: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ReplySpeed {
    /// Replies to me fastest (median).
    pub fastest: PersonReply,
    /// Replies to me slowest (median): "playing it cool".
    pub slowest: PersonReply,
    pub my_median_sec: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PersonReply {
    pub person_id: PersonId,
    pub median_sec: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Laughs {
    pub lol: u32,
    pub lmao: u32,
    pub haha: u32,
    /// 😂 and 🤣.
    pub crying: u32,
    /// 💀.
    pub skull: u32,
    /// "Haha" tapbacks I gave.
    pub haha_tapbacks: u32,
    pub winner: LaughKind,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum LaughKind {
    Lol,
    Lmao,
    Haha,
    Crying,
    Skull,
    HahaTapbacks,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct EmojiStats {
    /// Top 3 emoji in messages I sent (skin tones folded together).
    pub top: Vec<EmojiCount>,
    pub distinct: u32,
    pub total: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct EmojiCount {
    pub emoji: String,
    pub count: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Reactions {
    /// Highest share of my messages they reacted to.
    pub most_reactive: PersonRate,
    /// Lowest share: "hardest to impress".
    pub tough_crowd: PersonRate,
    /// Tapbacks others left on my messages.
    pub received: u32,
    /// Tapbacks I left.
    pub given: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PersonRate {
    pub person_id: PersonId,
    /// Reactions per message of mine, 0–1.
    pub rate: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum ArchetypeId {
    NightOwl,
    EarlyBird,
    InstantReplier,
    ParagraphWriter,
    RapidFire,
    EmojiArtist,
    ConversationStarter,
    GroupChatHero,
    HypeReactor,
    SteadyTexter,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Personality {
    pub primary: ArchetypeId,
    /// Up to 2 runner-up archetypes that also qualified.
    pub traits: Vec<ArchetypeId>,
    pub evidence: PersonalityEvidence,
}

/// The numbers behind each archetype, shown as the "because…" line.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PersonalityEvidence {
    /// Share of my messages sent 00:00–04:59, 0–100.
    pub late_night_pct: f64,
    /// Share of my messages 05:00–08:59, 0–100.
    pub early_bird_pct: f64,
    pub my_median_reply_sec: Option<u32>,
    pub avg_words_per_message: f64,
    /// Average number of my messages in a row (sent < 60 s apart).
    pub avg_burst_length: f64,
    pub emoji_per_message: f64,
    pub started_pct: Option<f64>,
    /// Share of my messages that went to group chats, 0–100.
    pub group_share_pct: f64,
    /// Tapbacks I gave per 100 messages I sent.
    pub reactions_per_100: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Streak {
    pub person_id: PersonId,
    /// Consecutive local days with messages both ways.
    pub days: u32,
    pub start: String,
    pub end: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SignaturePhrase {
    pub phrase: String,
    pub count: u32,
    /// How many times more often I use it than everyone else (per word written).
    pub vs_others: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Smash {
    pub text: String,
    pub length: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct WhoSaidIt {
    pub phrase: String,
    pub answer_id: PersonId,
    /// Includes the answer, in display order.
    pub choices: Vec<PersonId>,
}

/// Options chosen in the app before crunching.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct StatsOptions {
    pub year: i32,
    /// IANA name; `None` = the system zone.
    pub tz: Option<String>,
    #[serde(default)]
    pub include_text: bool,
    /// `Person::key` values to leave out.
    #[serde(default)]
    pub excluded_people: Vec<String>,
}

/// Progress events sent while crunching.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase", tag = "stage")]
pub enum Progress {
    Opening,
    Reading { done: u32, total: u32 },
    Crunching,
    Done { millis: u32 },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AccessStatus {
    pub full_disk_access: bool,
    /// `false` when there is no Messages database on this Mac at all (so
    /// Full Disk Access can't be the problem).
    pub messages_found: bool,
    pub contacts: ContactsStatus,
    /// `true` in debug builds reading the synthetic fixture.
    pub using_fixture: bool,
}

/// An iPhone backup the user can pick. Holds the device's name, so no `Debug`.
#[derive(Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    /// How the front end refers to it; only meaningful while the app runs.
    /// The front end never sees or sends the folder's path.
    pub id: String,
    pub device_name: Option<String>,
    pub ios_version: Option<String>,
    /// RFC 3339.
    pub last_backup: Option<String>,
    pub encrypted: bool,
}

#[derive(Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct BackupList {
    /// Full Disk Access is needed before the backup folder can be read.
    pub needs_access: bool,
    /// Newest first.
    pub backups: Vec<BackupEntry>,
    /// `true` in debug builds listing the synthetic fixtures.
    pub using_fixture: bool,
}

/// What the front end learns from unlocking a backup. Nothing about the phone.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OpenedBackup {
    /// Years with messages, newest first.
    pub years: Vec<i32>,
    pub encrypted: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum ContactsStatus {
    Granted,
    Denied,
    NotDetermined,
}
