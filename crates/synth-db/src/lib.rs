//! Synthetic Messages data for tests and demo mode. Every person, number and
//! message here is made up: fake names, 555-01xx numbers, `example.com` emails.
//!
//! [`generate`] writes:
//! - `synthetic.db`: a chat.db-shaped database (schema in `schema.sql`);
//! - `expected.json`: the planted facts ([`Expected`]) the engine must find;
//! - `contacts.json`: fake contact cards for the `FakeContacts` provider;
//! - `backup/` and `backup-encrypted/`: the same messages and contacts as
//!   iPhone backups (see [`backup`]).

pub mod backup;
pub mod rng;
pub mod story;
pub mod typedstream;
pub mod write;

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

pub use story::{DEMO_NOW, REGION, Story, TZ, YEAR};

/// A fake contact card (same JSON shape as `receipts_core::contacts::ContactCard`).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FakeCard {
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub nickname: Option<String>,
    pub phones: Vec<String>,
    pub emails: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergedFact {
    pub display_name: String,
    pub key: String,
    pub keys: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreakFact {
    pub name: String,
    pub days: u32,
    pub start: String,
    pub end: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupFact {
    pub name: String,
    pub total: u32,
    pub mvp: String,
    pub mvp_count: u32,
    pub quietest: String,
    pub quietest_count: u32,
    pub me_count: u32,
    pub me_rank: u32,
    pub members: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaughFact {
    pub lol: u32,
    pub lmao: u32,
    pub haha: u32,
    pub crying: u32,
    pub skull: u32,
    pub haha_tapbacks: u32,
}

/// Planted facts, from the generator's own bookkeeping. People are named by
/// display name (as resolved with the fake contacts).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Expected {
    pub year: i32,
    pub tz: String,
    pub region: String,
    pub demo_now: String,
    pub available_years: Vec<i32>,
    pub sent: u32,
    pub received: u32,
    pub people_count: u32,
    /// Distinct people with a 1:1 message, or who spoke in a group I spoke in.
    pub people_texted: u32,
    /// Texted only in a group (no 1:1 chat).
    pub group_only_name: String,
    /// Handles that must never become people.
    pub excluded_keys: Vec<String>,
    pub merged: MergedFact,
    /// 1:1 message totals per person, highest first.
    pub one_to_one: Vec<(String, u32)>,
    pub top5: Vec<String>,
    pub busiest_day: String,
    pub busiest_count: u32,
    pub busiest_top: String,
    pub late_night_count: u32,
    pub late_night_top: String,
    pub glow_up: String,
    pub streak: StreakFact,
    pub group_mvp: GroupFact,
    pub conversations: u32,
    pub started_by_me: u32,
    pub double_texts: u32,
    pub chase_you: String,
    pub you_chase: String,
    pub fastest: String,
    pub slowest: String,
    pub laughs: LaughFact,
    pub emoji_top: Vec<(String, u32)>,
    pub reactions_received: u32,
    pub reactions_given: u32,
    pub most_reactive: String,
    pub tough_crowd: String,
    pub signature_phrase: String,
    pub signature_count: u32,
    pub smashes: Vec<String>,
    /// Planted "Who said it?" quotes per person.
    pub quotes: BTreeMap<String, Vec<String>>,
    pub avery_name: String,
    pub sam_name: String,
    /// A person with no contact card (shown by number).
    pub uncontacted_name: String,
}

/// Generate the story and write all the fixtures into `dir`.
pub fn generate(dir: &Path) -> Result<Expected, Box<dyn std::error::Error>> {
    std::fs::create_dir_all(dir)?;
    let story = Story::generate();
    story.check_conversation_gaps()?;
    write::write_db(&story, &dir.join("synthetic.db"))?;
    let expected = story.expected();
    std::fs::write(
        dir.join("expected.json"),
        serde_json::to_string_pretty(&expected)? + "\n",
    )?;
    let contacts = story.contacts();
    std::fs::write(
        dir.join("contacts.json"),
        serde_json::to_string_pretty(&contacts)? + "\n",
    )?;
    backup::write_fixtures(dir, &dir.join("synthetic.db"), &contacts)?;
    Ok(expected)
}
