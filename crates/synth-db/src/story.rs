//! The synthetic year: fake people, their habits, and the planted facts.
//!
//! Everything is driven by one seeded [`Rng`]. The generator keeps its own
//! ground truth (what it wrote and whether it should count) and derives
//! `expected.json` from that, never from the engine.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use chrono::{DateTime, Datelike, Duration, NaiveDate, NaiveDateTime, TimeZone, Timelike, Utc};
use chrono_tz::Tz;

use crate::rng::Rng;
use crate::{Expected, FakeCard, GroupFact, LaughFact, MergedFact, StreakFact};

pub const YEAR: i32 = 2026;
pub const TZ: &str = "America/New_York";
pub const REGION: &str = "US";
/// The fixed "now" used for demo stats and tests (after the year ends).
pub const DEMO_NOW: &str = "2027-01-15T12:00:00Z";
const SEED: u64 = 0x5EED_2026_0001;

// ---------------------------------------------------------------- the cast

/// How a person starts conversations with me.
#[derive(Clone, Copy)]
enum Starter {
    /// Alternate exactly: half each.
    Alternate,
    /// They start with this probability.
    Them(f64),
    /// I start with this probability.
    Me(f64),
}

#[derive(Clone, Copy)]
enum Pattern {
    /// Chance of a conversation on a normal day.
    Daily(f64),
    /// Rare in H1, some in Q3, constant in Q4.
    GlowUp,
    /// Every day in June, rarely otherwise.
    Streak,
    /// No 1:1 chat at all.
    None,
}

struct Persona {
    given: &'static str,
    family: &'static str,
    in_contacts: bool,
    pattern: Pattern,
    /// Runs (turns) per conversation.
    runs: (i64, i64),
    /// Their median reply time, seconds.
    reply_median: f64,
    /// Local start hours for conversations.
    hours: (i64, i64),
    starter: Starter,
    /// Chance they tapback a message of mine.
    tap_rate: f64,
    /// Chance I double-text after a run of mine.
    double_prob: f64,
    quotes: &'static [&'static str],
}

const AVERY: usize = 0;
const JORDAN: usize = 1;
const TAYLOR: usize = 2;
const CASEY: usize = 3;
const SAM: usize = 4;
const JAMIE: usize = 5;
const MORGAN: usize = 6;
const RILEY: usize = 7;
const ROWAN: usize = 8;
const DREW: usize = 9;
const ALEX: usize = 10;
const PAT: usize = 11;
const CHRIS: usize = 12;
const KAI: usize = 13;
const NOOR: usize = 14;
const ELI: usize = 15;
const LEO: usize = 17;
const NICO: usize = 25;

fn cast() -> Vec<Persona> {
    let p = |given, family, pattern, runs, reply_median, hours, tap_rate| Persona {
        given,
        family,
        in_contacts: true,
        pattern,
        runs,
        reply_median,
        hours,
        starter: Starter::Alternate,
        tap_rate,
        double_prob: 0.02,
        quotes: &[],
    };
    let mut v = vec![
        p(
            "Avery",
            "Quinn",
            Pattern::Daily(0.92),
            (8, 14),
            25.0,
            (8, 12),
            0.12,
        ),
        p(
            "Jordan",
            "Blake",
            Pattern::Daily(0.86),
            (7, 12),
            240.0,
            (9, 13),
            0.10,
        ),
        p(
            "Taylor",
            "Reed",
            Pattern::Daily(0.78),
            (6, 10),
            120.0,
            (10, 14),
            0.09,
        ),
        p(
            "Casey",
            "Morgan",
            Pattern::Daily(0.70),
            (5, 9),
            360.0,
            (11, 15),
            0.45,
        ),
        p(
            "Sam",
            "Patel",
            Pattern::Daily(0.66),
            (5, 9),
            90.0,
            (0, 2),
            0.08,
        ),
        p(
            "Jamie",
            "Fox",
            Pattern::Daily(0.62),
            (4, 7),
            180.0,
            (12, 17),
            0.10,
        ),
        p(
            "Morgan",
            "Lee",
            Pattern::Daily(0.40),
            (2, 3),
            4500.0,
            (9, 11),
            0.004,
        ),
        p(
            "Riley",
            "Chen",
            Pattern::GlowUp,
            (4, 8),
            300.0,
            (12, 18),
            0.11,
        ),
        p(
            "Rowan",
            "Ellis",
            Pattern::Streak,
            (2, 5),
            480.0,
            (12, 18),
            0.10,
        ),
        p("Drew", "Kim", Pattern::None, (2, 3), 600.0, (12, 18), 0.05),
        p(
            "Alex",
            "Rivera",
            Pattern::Daily(0.05),
            (2, 4),
            600.0,
            (12, 18),
            0.07,
        ),
        p(
            "Pat",
            "Shore",
            Pattern::Daily(0.22),
            (2, 5),
            900.0,
            (9, 12),
            0.15,
        ),
        p(
            "Chris",
            "Shore",
            Pattern::Daily(0.08),
            (2, 4),
            1200.0,
            (17, 20),
            0.06,
        ),
        p(
            "Kai",
            "Shore",
            Pattern::Daily(0.18),
            (3, 6),
            420.0,
            (15, 20),
            0.12,
        ),
        p(
            "Noor",
            "Haddad",
            Pattern::Daily(0.20),
            (3, 7),
            300.0,
            (12, 19),
            0.09,
        ),
        p(
            "Eli",
            "Brooks",
            Pattern::Daily(0.18),
            (3, 6),
            540.0,
            (12, 19),
            0.08,
        ),
        p(
            "Priya",
            "Nair",
            Pattern::Daily(0.16),
            (3, 6),
            200.0,
            (12, 19),
            0.10,
        ),
        p(
            "Leo",
            "Martins",
            Pattern::Daily(0.15),
            (3, 6),
            660.0,
            (12, 19),
            0.07,
        ),
        p(
            "Maya",
            "Ortiz",
            Pattern::Daily(0.14),
            (3, 6),
            150.0,
            (12, 19),
            0.11,
        ),
        p(
            "Theo",
            "Grant",
            Pattern::Daily(0.12),
            (2, 5),
            800.0,
            (12, 19),
            0.06,
        ),
        p(
            "Zoe",
            "Park",
            Pattern::Daily(0.12),
            (3, 6),
            260.0,
            (12, 19),
            0.09,
        ),
        p(
            "Ivy",
            "Laurent",
            Pattern::Daily(0.10),
            (2, 5),
            700.0,
            (12, 19),
            0.08,
        ),
        p(
            "Quinn",
            "Harper",
            Pattern::Daily(0.08),
            (2, 4),
            500.0,
            (12, 19),
            0.07,
        ),
        p(
            "Remy",
            "Stone",
            Pattern::Daily(0.06),
            (2, 4),
            450.0,
            (12, 19),
            0.07,
        ),
        p(
            "Sky",
            "Adler",
            Pattern::Daily(0.04),
            (2, 4),
            520.0,
            (12, 19),
            0.07,
        ),
        // Only ever in a group chat with me.
        p("Nico", "Vega", Pattern::None, (2, 3), 600.0, (12, 18), 0.0),
    ];
    // Planted personalities.
    v[JAMIE].starter = Starter::Them(0.85);
    v[JAMIE].double_prob = 0.0;
    v[MORGAN].starter = Starter::Me(0.9);
    v[MORGAN].double_prob = 0.25;
    for i in [22, 23, 24] {
        v[i].in_contacts = false;
    }
    v[AVERY].quotes = &[
        "i will never forgive that pigeon for stealing my bagel",
        "the ferris wheel was way too tall for a tuesday",
        "my plant has more friends than i do honestly",
    ];
    v[JORDAN].quotes = &[
        "i accidentally joined a book club for detective novels",
        "the vending machine gave me two pretzels and i feel chosen",
        "we should start a band called the quiet mondays",
    ];
    v[TAYLOR].quotes = &[
        "who keeps putting the cereal in the fridge",
        "i labeled every shelf and nobody even noticed",
        "the dishwasher is making the noise again",
    ];
    v[CASEY].quotes = &[
        "i taught my cat to high five and now she demands snacks",
        "my sourdough starter finally has a name and it is gerald",
        "every playlist i make somehow ends with sea shanties",
    ];
    v[SAM].quotes = &[
        "do you ever think about how owls just stay up",
        "the moon looks extra round tonight for some reason",
        "i reorganized my sock drawer at three in the morning",
    ];
    v[JAMIE].quotes = &[
        "i found the best taco truck behind the library",
        "my bike chain fell off twice on the same hill",
        "remind me never to trust a weather app again",
    ];
    v[MORGAN].quotes = &[
        "sorry just saw this i was at the pottery class",
        "my phone was on airplane mode for the whole weekend",
        "i only check messages once the kettle has boiled",
    ];
    v
}

// ------------------------------------------------------------- vocabulary

const MY_TEXTS: &[&str] = &[
    "on my way",
    "did you see that",
    "omg yes",
    "wait what",
    "sounds good to me",
    "can't wait",
    "i'm so tired today",
    "what are you up to",
    "call you later",
    "that's hilarious",
    "ok see you soon",
    "running a bit late",
    "how was your day",
    "i'll bring snacks",
    "no way",
    "tell me everything",
    "same here",
    "good morning",
    "just got home",
    "want to grab dinner later",
    "i miss you guys",
    "that sounds amazing",
    "let me check my schedule",
    "you're the best",
    "okay okay",
    "send pics",
    "what time works for you",
    "i'm outside",
    "be there in ten",
    "happy friday",
];

/// Short ones (1–3 words) are common; longer ones are used by everyone, so
/// none of them is ever a unique "Who said it?" quote.
const THEIR_TEXTS: &[&str] = &[
    "yes",
    "nope",
    "haha same",
    "omw",
    "ok",
    "sure thing",
    "thank you",
    "love that",
    "wait really",
    "for sure",
    "good night",
    "on it",
    "sounds fun",
    "yay",
    "maybe later",
    "what do you think about this",
    "are you free this weekend",
    "i just got out of work",
    "let me know when you get there",
    "did you watch the new episode",
    "i am so hungry right now",
    "can you send me the address",
];

const SIGNATURE: &str = "that's so real";
const SIGNATURE_USES: u32 = 45;
const SMASHES: &[&str] = &[
    "asdfghjkl",
    "ajskdhfkajsdf",
    "sdkjfhskdjfhsdf",
    "aksjdhfkajshdf",
    "fjdkslajfkdsla",
    "ASDFGHJKL",
];

/// (text, laugh category, emoji keys it adds).
const SUFFIXES: &[(&str, Laugh, &[&str], u32)] = &[
    ("lol", Laugh::Lol, &[], 10),
    ("LOL", Laugh::Lol, &[], 3),
    ("lolol", Laugh::Lol, &[], 2),
    ("lmao", Laugh::Lmao, &[], 5),
    ("lmfao", Laugh::Lmao, &[], 1),
    ("haha", Laugh::Haha, &[], 6),
    ("hahaha", Laugh::Haha, &[], 4),
    ("😂", Laugh::Crying(1), &["😂"], 8),
    ("😂😂", Laugh::Crying(2), &["😂", "😂"], 3),
    ("🤣", Laugh::Crying(1), &["🤣"], 2),
    ("💀", Laugh::Skull, &["💀"], 4),
    ("❤️", Laugh::None, &["❤️"], 6),
    ("🔥", Laugh::None, &["🔥"], 4),
    ("👍🏽", Laugh::None, &["👍"], 3),
    ("👍", Laugh::None, &["👍"], 2),
    ("🎉", Laugh::None, &["🎉"], 2),
    ("🙏", Laugh::None, &["🙏"], 2),
    ("✨", Laugh::None, &["✨"], 1),
    ("😭", Laugh::None, &["😭"], 3),
];

#[derive(Clone, Copy)]
enum Laugh {
    None,
    Lol,
    Lmao,
    Haha,
    Crying(u32),
    Skull,
}

// ------------------------------------------------------------ rows & truth

/// Tapback codes, `associated_message_type` for "added".
const TAPBACKS: &[(i32, u32)] = &[
    (2000, 30), // loved
    (2001, 20), // liked
    (2002, 3),  // disliked
    (2003, 25), // laughed
    (2004, 10), // emphasized
    (2005, 5),  // questioned
    (2006, 5),  // emoji
    (2007, 2),  // sticker
];

#[derive(Clone)]
pub enum Body {
    Text {
        text: String,
        text_column: bool,
        attributed: bool,
        /// Earlier versions, oldest first (edited messages only).
        history: Vec<String>,
    },
    Unsent,
    Attachment,
    Url(String),
    Empty,
    KeptAudio,
    Tapback {
        target: String,
        kind: i32,
    },
    GroupEvent {
        item_type: i32,
        action: i32,
        other_handle: i32,
        title: Option<String>,
    },
}

#[derive(Clone)]
pub struct Row {
    pub utc: DateTime<Utc>,
    pub seq: u64,
    pub guid: String,
    /// Index into [`Story::chats`].
    pub chat: usize,
    /// Sender handle for received messages; the 1:1 counterpart for mine;
    /// 0 for mine in groups.
    pub handle: i32,
    pub from_me: bool,
    pub body: Body,
}

pub struct HandleRow {
    pub rowid: i32,
    pub id: String,
    pub service: &'static str,
}

pub struct ChatRow {
    pub rowid: i32,
    pub guid: String,
    pub identifier: String,
    pub service: &'static str,
    pub display_name: Option<String>,
    pub is_group: bool,
    pub handles: Vec<i32>,
}

/// One counted message, as the engine should see it.
struct Counted {
    utc: DateTime<Utc>,
    local: NaiveDateTime,
    from_me: bool,
    /// Sender if received; counterpart if mine in a 1:1.
    persona: Option<usize>,
    group: Option<usize>,
}

/// One tapback still in place, as the engine should see it.
struct NetTap {
    from_me: bool,
    persona: Option<usize>,
    group: bool,
    on_mine: bool,
    laugh: bool,
}

#[derive(Default)]
struct Tally {
    lol: u32,
    lmao: u32,
    haha: u32,
    crying: u32,
    skull: u32,
    emoji: BTreeMap<&'static str, u32>,
}

/// A 1:1 target: which persona and which chat rows they use.
struct Line {
    chats: Vec<(usize, i32)>,
}

pub struct Story {
    rng: Rng,
    tz: Tz,
    cast: Vec<Persona>,
    pub handles: Vec<HandleRow>,
    pub chats: Vec<ChatRow>,
    pub rows: Vec<Row>,
    /// Persona → their primary handle row id.
    primary: Vec<i32>,
    lines: HashMap<usize, Line>,
    groups: Vec<usize>, // chat index per group (0 roommates, 1 family, 2 unnamed)
    group_members: Vec<Vec<usize>>,
    counted: Vec<Counted>,
    taps: Vec<NetTap>,
    tally: Tally,
    /// (persona, started by me) for every in-year 1:1 conversation.
    convos: Vec<(usize, bool)>,
    double_texts: u32,
    quotes_used: HashMap<usize, usize>,
    my_count: u64,
    their_count: u64,
    signature_used: u32,
    smashes_used: usize,
    seq: u64,
    /// Last message time per persona line, to keep conversations > 3 h apart.
    last_end: HashMap<usize, DateTime<Utc>>,
}

const GAP_3H: i64 = 3 * 3600;

impl Story {
    pub fn generate() -> Story {
        let mut s = Story {
            rng: Rng::new(SEED),
            tz: TZ.parse().expect("valid zone"),
            cast: cast(),
            handles: vec![],
            chats: vec![],
            rows: vec![],
            primary: vec![],
            lines: HashMap::new(),
            groups: vec![],
            group_members: vec![],
            counted: vec![],
            taps: vec![],
            tally: Tally::default(),
            convos: vec![],
            double_texts: 0,
            quotes_used: HashMap::new(),
            my_count: 0,
            their_count: 0,
            signature_used: 0,
            smashes_used: 0,
            seq: 0,
            last_end: HashMap::new(),
        };
        s.build_handles_and_chats();
        s.one_to_ones();
        s.group_chats();
        s.noise();
        s.rows.sort_by_key(|r| (r.utc, r.seq));
        s
    }

    // ------------------------------------------------------------ setup

    fn phone(i: usize) -> String {
        format!("+1201555{:04}", 100 + i)
    }

    fn add_handle(&mut self, id: &str, service: &'static str) -> i32 {
        let rowid = self.handles.len() as i32 + 1;
        self.handles.push(HandleRow {
            rowid,
            id: id.to_owned(),
            service,
        });
        rowid
    }

    fn add_chat(
        &mut self,
        identifier: &str,
        service: &'static str,
        name: Option<&str>,
        handles: Vec<i32>,
    ) -> usize {
        let rowid = self.chats.len() as i32 + 1;
        let is_group = handles.len() > 1;
        let guid = if is_group {
            format!("{service};+;{identifier}")
        } else {
            format!("{service};-;{identifier}")
        };
        self.chats.push(ChatRow {
            rowid,
            guid,
            identifier: identifier.to_owned(),
            service,
            display_name: name.map(str::to_owned),
            is_group,
            handles,
        });
        self.chats.len() - 1
    }

    fn build_handles_and_chats(&mut self) {
        for i in 0..self.cast.len() {
            let h = self.add_handle(&Self::phone(i), "iMessage");
            self.primary.push(h);
        }
        for i in 0..self.cast.len() {
            if matches!(self.cast[i].pattern, Pattern::None) {
                continue;
            }
            let main = self.add_chat(&Self::phone(i), "iMessage", None, vec![self.primary[i]]);
            let mut chats = vec![(main, self.primary[i])];
            match i {
                AVERY => {
                    // Same number on SMS: a second handle row and chat row.
                    let h = self.add_handle(&Self::phone(i), "SMS");
                    let c = self.add_chat(&Self::phone(i), "SMS", None, vec![h]);
                    chats.push((c, h));
                }
                JORDAN => {
                    // One person, three handles in three formats.
                    let h = self.add_handle("(201) 555-0101", "SMS");
                    let c = self.add_chat("(201) 555-0101", "SMS", None, vec![h]);
                    chats.push((c, h));
                    let h = self.add_handle("jordan.blake@example.com", "iMessage");
                    let c = self.add_chat("jordan.blake@example.com", "iMessage", None, vec![h]);
                    chats.push((c, h));
                }
                LEO => {
                    // An SMS chat with no chat_handle_join rows (seen in
                    // older or migrated databases). Its messages must count.
                    let h = self.add_handle(&Self::phone(i), "SMS");
                    let c = self.add_chat(&Self::phone(i), "SMS", None, vec![]);
                    chats.push((c, h));
                }
                _ => {}
            }
            self.lines.insert(i, Line { chats });
        }
        let members = |v: &[usize], p: &[i32]| v.iter().map(|&i| p[i]).collect::<Vec<i32>>();
        let roommates = [TAYLOR, SAM, JAMIE, DREW];
        let family = [PAT, CHRIS, KAI];
        let unnamed = [NOOR, ELI];
        let g = self.add_chat(
            "chat100001",
            "iMessage",
            Some("Roommates 🏠"),
            members(&roommates, &self.primary),
        );
        self.groups.push(g);
        let g = self.add_chat(
            "chat100002",
            "iMessage",
            Some("Family"),
            members(&family, &self.primary),
        );
        self.groups.push(g);
        let g = self.add_chat(
            "chat100003",
            "iMessage",
            None,
            members(&unnamed, &self.primary),
        );
        self.groups.push(g);
        self.group_members = vec![roommates.to_vec(), family.to_vec(), unnamed.to_vec()];
    }

    // ------------------------------------------------------------ helpers

    fn local_to_utc(&self, t: NaiveDateTime) -> DateTime<Utc> {
        // Skip forward over the spring-forward gap.
        self.tz
            .from_local_datetime(&t)
            .earliest()
            .or_else(|| {
                self.tz
                    .from_local_datetime(&(t + Duration::hours(1)))
                    .earliest()
            })
            .expect("valid local time")
            .with_timezone(&Utc)
    }

    fn local(&self, t: DateTime<Utc>) -> NaiveDateTime {
        t.with_timezone(&self.tz).naive_local()
    }

    fn in_year(&self, t: DateTime<Utc>) -> bool {
        self.local(t).year() == YEAR
    }

    fn guid(&mut self) -> String {
        self.seq += 1;
        let n = self.seq;
        format!(
            "{:08X}-{:04X}-4{:03X}-8{:03X}-{:012X}",
            0x5EED_0000u32 + (n >> 32) as u32,
            (n >> 16) & 0xFFFF,
            (n >> 4) & 0xFFF,
            n & 0xFFF,
            n.wrapping_mul(0x9E37_79B9) & 0xFFFF_FFFF_FFFF
        )
    }

    fn push(
        &mut self,
        utc: DateTime<Utc>,
        chat: usize,
        handle: i32,
        from_me: bool,
        body: Body,
    ) -> String {
        let guid = self.guid();
        self.rows.push(Row {
            utc,
            seq: self.seq,
            guid: guid.clone(),
            chat,
            handle,
            from_me,
            body,
        });
        guid
    }

    fn count(
        &mut self,
        utc: DateTime<Utc>,
        from_me: bool,
        persona: Option<usize>,
        group: Option<usize>,
    ) {
        if self.in_year(utc) {
            let local = self.local(utc);
            self.counted.push(Counted {
                utc,
                local,
                from_me,
                persona,
                group,
            });
        }
    }

    fn text_body(&mut self, text: String) -> Body {
        let r = self.rng.f64();
        Body::Text {
            text,
            text_column: r < 0.5 || r >= 0.9,
            attributed: r < 0.9,
            history: vec![],
        }
    }

    /// Compose one of my messages; returns the body and whether it counts.
    fn my_body(&mut self, utc: DateTime<Utc>) -> Body {
        let year = self.in_year(utc);
        self.my_count += 1;
        let n = self.my_count;
        if year && n % 211 == 100 && self.signature_used < SIGNATURE_USES {
            self.signature_used += 1;
            return self.text_body(SIGNATURE.to_owned());
        }
        if year && n % 1500 == 700 && self.smashes_used < SMASHES.len() {
            let s = SMASHES[self.smashes_used];
            self.smashes_used += 1;
            return self.text_body(s.to_owned());
        }
        let r = self.rng.f64();
        if r < 0.05 {
            return Body::Attachment;
        }
        if r < 0.055 {
            return Body::Url(format!("https://example.com/post/{}", n % 997));
        }
        let mut text = (*self.rng.pick(MY_TEXTS)).to_owned();
        if self.rng.chance(0.35) {
            let i = self
                .rng
                .weighted(&SUFFIXES.iter().map(|s| s.3).collect::<Vec<_>>());
            let (suffix, laugh, emoji, _) = SUFFIXES[i];
            text = format!("{text} {suffix}");
            if year {
                match laugh {
                    Laugh::None => {}
                    Laugh::Lol => self.tally.lol += 1,
                    Laugh::Lmao => self.tally.lmao += 1,
                    Laugh::Haha => self.tally.haha += 1,
                    Laugh::Crying(k) => self.tally.crying += k,
                    Laugh::Skull => self.tally.skull += 1,
                }
                for e in emoji {
                    *self.tally.emoji.entry(e).or_default() += 1;
                }
            }
        }
        let mut body = self.text_body(text.clone());
        if self.rng.chance(0.012)
            && let Body::Text {
                history,
                text_column,
                attributed,
                ..
            } = &mut body
        {
            // Edited: the final text is current; earlier drafts are history.
            *history = vec![format!("{} typo", self.rng.pick(MY_TEXTS)), text];
            *text_column = true;
            *attributed = true;
        }
        body
    }

    fn their_body(&mut self, persona: usize, in_year: bool) -> Body {
        self.their_count += 1;
        let used = self.quotes_used.get(&persona).copied().unwrap_or(0);
        let quotes = self.cast[persona].quotes;
        let every = if persona == MORGAN { 13 } else { 61 };
        if in_year && used < quotes.len() && self.their_count % every == 7 {
            self.quotes_used.insert(persona, used + 1);
            return self.text_body(quotes[used].to_owned());
        }
        let r = self.rng.f64();
        if r < 0.06 {
            return Body::Attachment;
        }
        if r < 0.065 {
            return Body::Url(format!(
                "https://example.com/watch/{}",
                self.their_count % 499
            ));
        }
        // People share most of their vocabulary with me.
        let pool = if self.rng.chance(0.6) {
            MY_TEXTS
        } else {
            THEIR_TEXTS
        };
        let mut t = (*self.rng.pick(pool)).to_owned();
        if self.rng.chance(0.3) {
            let i = self
                .rng
                .weighted(&SUFFIXES.iter().map(|s| s.3).collect::<Vec<_>>());
            t = format!("{t} {}", SUFFIXES[i].0);
        }
        self.text_body(t)
    }

    fn counts(body: &Body) -> bool {
        match body {
            Body::Text { .. } | Body::Attachment | Body::Url(_) => true,
            Body::Unsent
            | Body::Empty
            | Body::KeptAudio
            | Body::Tapback { .. }
            | Body::GroupEvent { .. } => false,
        }
    }

    /// Add a tapback (and maybe its later removal). Returns nothing; records truth.
    #[allow(clippy::too_many_arguments)]
    fn tapback(
        &mut self,
        at: DateTime<Utc>,
        chat: usize,
        handle: i32,
        from_me: bool,
        target: &str,
        persona: Option<usize>,
        group: bool,
        on_mine: bool,
    ) {
        let pick = self
            .rng
            .weighted(&TAPBACKS.iter().map(|t| t.1).collect::<Vec<_>>());
        let mut kind = TAPBACKS[pick].0;
        self.push(
            at,
            chat,
            handle,
            from_me,
            Body::Tapback {
                target: target.to_owned(),
                kind,
            },
        );
        let removed = self.rng.chance(0.06);
        if removed {
            let later = at + Duration::seconds(self.rng.range(30, 300));
            self.push(
                later,
                chat,
                handle,
                from_me,
                Body::Tapback {
                    target: target.to_owned(),
                    kind: kind + 1000,
                },
            );
        } else {
            // Sometimes they change their mind: a new add of another kind
            // replaces the first, with no removal row. Still one reaction.
            if self.rng.chance(0.04) {
                let other = (pick + 1 + self.rng.range(0, 6) as usize) % TAPBACKS.len();
                kind = TAPBACKS[other].0;
                let later = at + Duration::seconds(self.rng.range(30, 300));
                self.push(
                    later,
                    chat,
                    handle,
                    from_me,
                    Body::Tapback {
                        target: target.to_owned(),
                        kind,
                    },
                );
            }
            if !self.in_year(at) {
                return;
            }
            self.taps.push(NetTap {
                from_me,
                persona,
                group,
                on_mine,
                laugh: kind == 2003,
            });
        }
    }

    // ------------------------------------------------------------ 1:1 chats

    fn pick_chat(&mut self, persona: usize) -> (usize, i32) {
        let chats = &self.lines[&persona].chats;
        let i = match persona {
            AVERY => usize::from(self.rng.chance(0.2)),
            JORDAN => self.rng.weighted(&[60, 25, 15]),
            LEO => self.rng.weighted(&[60, 40]),
            _ => 0,
        };
        chats[i.min(chats.len() - 1)]
    }

    /// One message in a 1:1, plus the tapbacks it attracts.
    fn dm(&mut self, persona: usize, t: DateTime<Utc>, from_me: bool, body: Option<Body>) {
        let (chat, handle) = self.pick_chat(persona);
        let year = self.in_year(t);
        let body = body.unwrap_or_else(|| {
            if from_me {
                self.my_body(t)
            } else {
                self.their_body(persona, year)
            }
        });
        let counts = Self::counts(&body);
        let guid = self.push(t, chat, handle, from_me, body);
        if !counts {
            return;
        }
        self.count(t, from_me, Some(persona), None);
        if from_me && self.my_count % 900 == 450 {
            // An unsent message right after: never counted.
            self.push(t + Duration::seconds(8), chat, handle, true, Body::Unsent);
        }
        let rate = if from_me {
            self.cast[persona].tap_rate
        } else {
            0.09
        };
        if self.rng.chance(rate) {
            let at = t + Duration::seconds(self.rng.range(10, 120));
            self.tapback(
                at,
                chat,
                handle,
                !from_me,
                &guid,
                Some(persona),
                false,
                from_me,
            );
        }
    }

    fn run_len(&mut self) -> i64 {
        [1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3][self.rng.range(0, 14) as usize]
    }

    /// A conversation: alternating runs. Returns the time of its last message.
    fn convo(
        &mut self,
        persona: usize,
        start: DateTime<Utc>,
        me_first: bool,
        runs: i64,
        cap_hour: u32,
    ) -> DateTime<Utc> {
        let mut t = start;
        let mut me = me_first;
        let p_reply = self.cast[persona].reply_median;
        let double_prob = self.cast[persona].double_prob;
        for r in 0..runs {
            if r > 0 {
                // I'm a quick replier: the demo's "Instant Replier".
                let median = if me { 80.0 } else { p_reply };
                let secs = self.rng.lognormal(median, 0.5).clamp(3.0, 9000.0) as i64;
                let next = t + Duration::seconds(secs);
                let h = self.local(next).hour();
                if r >= 2 && h >= cap_hour && h < cap_hour + 3 {
                    break;
                }
                t = next;
            }
            for i in 0..self.run_len() {
                if i > 0 {
                    t += Duration::seconds(self.rng.range(5, 45));
                }
                self.dm(persona, t, me, None);
            }
            if me && r + 1 < runs && self.rng.chance(double_prob) {
                t += Duration::seconds(self.rng.range(25 * 60, 90 * 60));
                self.dm(persona, t, true, None);
                if self.in_year(t) {
                    self.double_texts += 1;
                }
            }
            me = !me;
        }
        t
    }

    /// Schedule a conversation no earlier than 3 h after the previous one.
    fn schedule(
        &mut self,
        persona: usize,
        desired: DateTime<Utc>,
        me_first: bool,
        runs: i64,
        cap_hour: u32,
        fixed: bool,
    ) {
        let earliest = self
            .last_end
            .get(&persona)
            .map(|e| *e + Duration::seconds(GAP_3H + 60));
        let start = match earliest {
            Some(e) if e > desired => {
                assert!(!fixed, "planted conversation collides with a previous one");
                e
            }
            _ => desired,
        };
        let end = self.convo(persona, start, me_first, runs, cap_hour);
        if self.in_year(start) {
            self.convos.push((persona, me_first));
        }
        self.last_end.insert(persona, end);
    }

    fn starts_with_me(&mut self, persona: usize, index: u32) -> bool {
        match self.cast[persona].starter {
            Starter::Alternate => index.is_multiple_of(2),
            Starter::Them(p) => !self.rng.chance(p),
            Starter::Me(p) => self.rng.chance(p),
        }
    }

    fn active(&mut self, persona: usize, day: NaiveDate) -> bool {
        let gap = (day.ordinal0() + persona as u32 * 7 + 3).is_multiple_of(10);
        let in_year = day.year() == YEAR;
        match self.cast[persona].pattern {
            Pattern::None => false,
            Pattern::Daily(p) => {
                if !in_year {
                    // A little of late 2025 for Avery and Jordan only.
                    return (persona == AVERY || persona == JORDAN) && !gap && self.rng.chance(p);
                }
                !gap && self.rng.chance(p)
            }
            Pattern::GlowUp => {
                in_year
                    && !gap
                    && match day.month() {
                        1..=6 => false, // planted below
                        7..=9 => self.rng.chance(0.06),
                        _ => self.rng.chance(0.85),
                    }
            }
            Pattern::Streak => {
                in_year
                    && match (day.month(), day.day()) {
                        (6, _) => true,
                        (5, 31) | (7, 1) => false,
                        _ => !gap && self.rng.chance(0.12),
                    }
            }
        }
    }

    fn at(&self, y: i32, m: u32, d: u32, h: u32, min: u32) -> DateTime<Utc> {
        let t = NaiveDate::from_ymd_opt(y, m, d)
            .and_then(|d| d.and_hms_opt(h, min, 0))
            .expect("valid date");
        self.local_to_utc(t)
    }

    fn one_to_ones(&mut self) {
        let first = NaiveDate::from_ymd_opt(YEAR - 1, 11, 1).expect("date");
        let last_2025 = NaiveDate::from_ymd_opt(YEAR - 1, 12, 30).expect("date");
        let last = NaiveDate::from_ymd_opt(YEAR, 12, 31).expect("date");
        let personas: Vec<usize> = (0..self.cast.len()).collect();
        let mut index: HashMap<usize, u32> = HashMap::new();

        let mut day = first;
        while day <= last {
            // No regular conversations on Dec 31 2025, so none straddles the year.
            let quiet = day > last_2025 && day.year() == YEAR - 1;
            for &p in &personas {
                self.planted(p, day);
                if quiet || !self.active(p, day) {
                    continue;
                }
                let (lo, hi) = self.cast[p].hours;
                let (rlo, rhi) = self.cast[p].runs;
                let mut runs = self.rng.range(rlo, rhi);
                if p == AVERY && day == NaiveDate::from_ymd_opt(YEAR, 7, 4).expect("date") {
                    runs = 90; // the day it popped off
                }
                let minute = self.rng.range(lo * 60, hi * 60 + 30);
                let t = day.and_hms_opt(0, 0, 0).expect("time") + Duration::minutes(minute);
                let start = self.local_to_utc(t);
                let i = index.entry(p).or_default();
                let n = *i;
                *i += 1;
                let me_first = self.starts_with_me(p, n);
                let cap = if p == SAM { 4 } else { 23 };
                self.schedule(p, start, me_first, runs, cap, false);
            }
            day = day.succ_opt().expect("date");
        }
    }

    /// Fixed conversations planted on specific days (before the day's regular one).
    fn planted(&mut self, p: usize, day: NaiveDate) {
        let (y, m, d) = (day.year(), day.month(), day.day());
        let me = Some(true);
        let them = Some(false);
        let script: Vec<(u32, u32, u32, Option<bool>)> = match (p, y, m, d) {
            // Year boundary: 23:30 on Dec 31 2025 is not in 2026; 00:15 Jan 1 is.
            (AVERY, 2025, 12, 31) => vec![(23, 30, 0, me)],
            (AVERY, 2026, 1, 1) => vec![(0, 15, 0, them), (0, 16, 0, me)],
            // Spring forward: 01:30 EST then 03:30 EDT (59 real minutes later).
            (AVERY, 2026, 3, 8) => vec![
                (1, 30, 0, me),
                (1, 31, 0, them),
                (3, 30, 0, them),
                (3, 32, 0, me),
            ],
            (RILEY, 2026, 2, 14) | (RILEY, 2026, 5, 2) => vec![(13, 0, 0, them), (13, 4, 0, me)],
            _ => vec![],
        };
        if !script.is_empty() {
            let start = self.at(y, m, d, script[0].0, script[0].1);
            if self.in_year(start) {
                self.convos.push((p, script[0].3 == me));
            }
            for (h, min, _, who) in &script {
                let t = self.at(y, m, d, *h, *min);
                self.dm(p, t, *who == me, None);
                self.last_end.insert(p, t);
            }
        }
        // Fall back: 01:30 EDT, then 01:30 EST an hour later. Same clock time.
        if p == AVERY && (y, m, d) == (2026, 11, 1) {
            let first = self.at(2026, 11, 1, 1, 30);
            self.convos.push((p, true));
            self.dm(p, first, true, None);
            let second = first + Duration::hours(1);
            assert_eq!(self.local(first), self.local(second));
            self.dm(p, second, false, None);
            self.last_end.insert(p, second);
        }
        // New Year's Eve evening runs after the day's regular conversation,
        // in `noise`.
    }
}

impl Story {
    // ---------------------------------------------------------- group chats

    fn group_chats(&mut self) {
        let start = NaiveDate::from_ymd_opt(YEAR, 1, 1).expect("date");
        let end = NaiveDate::from_ymd_opt(YEAR, 12, 31).expect("date");
        // (group, daily chance, burst size, sender weights incl. me last)
        type Plan = (usize, f64, (i64, i64), &'static [u32]);
        let plans: [Plan; 3] = [
            (0, 0.75, (4, 12), &[40, 20, 15, 0, 25]),
            (1, 0.40, (3, 8), &[35, 15, 25, 25]),
            (2, 0.06, (2, 6), &[35, 35, 30]),
        ];
        let bbq = NaiveDate::from_ymd_opt(YEAR, 7, 4).expect("date");
        let mut day = start;
        while day <= end {
            for (g, chance, (lo, hi), weights) in &plans {
                let size = if *g == 0 && day == bbq {
                    250
                } else if self.rng.chance(*chance) {
                    self.rng.range(*lo, *hi)
                } else {
                    continue;
                };
                let minute = self.rng.range(12 * 60, 20 * 60);
                let mut t = self.local_to_utc(
                    day.and_hms_opt(0, 0, 0).expect("time") + Duration::minutes(minute),
                );
                for _ in 0..size {
                    t += Duration::seconds(if size > 100 {
                        self.rng.range(20, 130)
                    } else {
                        self.rng.range(20, 480)
                    });
                    let who = self.rng.weighted(weights);
                    let members = self.group_members[*g].clone();
                    let sender = members.get(who).copied(); // None = me
                    self.group_message(*g, t, sender);
                }
            }
            // Alex was in the roommates chat until March (then left).
            if day.month() <= 2 && day.day() == 20 {
                let t = self.at(YEAR, day.month(), 20, 18, 5);
                self.group_message(0, t, Some(ALEX));
            }
            day = day.succ_opt().expect("date");
        }
        // System events in the roommates chat: never counted.
        let chat = self.groups[0];
        let rename = self.at(YEAR, 1, 10, 19, 0);
        self.push(
            rename,
            chat,
            0,
            true,
            Body::GroupEvent {
                item_type: 2,
                action: 0,
                other_handle: 0,
                title: Some("Roommates 🏠".into()),
            },
        );
        let added = self.at(YEAR, 2, 1, 18, 0);
        let drew = self.primary[DREW];
        let taylor = self.primary[TAYLOR];
        self.push(
            added,
            chat,
            taylor,
            false,
            Body::GroupEvent {
                item_type: 1,
                action: 0,
                other_handle: drew,
                title: None,
            },
        );
        let left = self.at(YEAR, 3, 1, 9, 0);
        let alex = self.primary[ALEX];
        self.push(
            left,
            chat,
            alex,
            false,
            Body::GroupEvent {
                item_type: 3,
                action: 0,
                other_handle: 0,
                title: None,
            },
        );
    }

    fn group_message(&mut self, g: usize, t: DateTime<Utc>, sender: Option<usize>) {
        let chat = self.groups[g];
        let from_me = sender.is_none();
        let body = match sender {
            None => self.my_body(t),
            Some(p) => self.their_body(p, false),
        };
        let handle = sender.map_or(0, |p| self.primary[p]);
        let counts = Self::counts(&body);
        let guid = self.push(t, chat, handle, from_me, body);
        if !counts {
            return;
        }
        self.count(t, from_me, sender, Some(g));
        let members = self.group_members[g].clone();
        if from_me && self.rng.chance(0.12) {
            let who = *self.rng.pick(&members);
            if who != DREW {
                let at = t + Duration::seconds(self.rng.range(10, 120));
                let h = self.primary[who];
                self.tapback(at, chat, h, false, &guid, Some(who), true, true);
            }
        } else if !from_me && self.rng.chance(0.05) {
            let at = t + Duration::seconds(self.rng.range(10, 120));
            self.tapback(at, chat, 0, true, &guid, None, true, false);
        }
    }

    /// A group message with set text: no random draws, no tapbacks.
    fn group_message_fixed(
        &mut self,
        g: usize,
        t: DateTime<Utc>,
        sender: Option<usize>,
        text: &str,
    ) {
        let handle = sender.map_or(0, |p| self.primary[p]);
        let body = self.text_body(text.to_owned());
        self.push(t, self.groups[g], handle, sender.is_none(), body);
        self.count(t, sender.is_none(), sender, Some(g));
    }

    // ---------------------------------------------------------------- noise

    fn noise(&mut self) {
        // Avery on New Year's Eve, after the regular conversation, and just after midnight.
        let nye = self.at(YEAR, 12, 31, 22, 0);
        let prev = self.last_end[&AVERY];
        assert!(
            nye - prev > Duration::seconds(GAP_3H),
            "NYE plant too close"
        );
        self.convos.push((AVERY, true));
        self.dm(AVERY, nye, true, None);
        self.dm(AVERY, nye + Duration::minutes(1), false, None);
        let next_year = self.at(YEAR + 1, 1, 1, 0, 10);
        self.dm(AVERY, next_year, false, None);

        // A 2FA short code, a business chat (I replied twice), a no-reply
        // sender and a spam number I never answered. None of them count.
        let code = self.add_handle("262966", "SMS");
        let code_chat = self.add_chat("262966", "SMS", None, vec![code]);
        let biz = self.add_handle("urn:biz:3f2a9c1e-fake-airline", "iMessage");
        let biz_chat = self.add_chat("urn:biz:3f2a9c1e-fake-airline", "iMessage", None, vec![biz]);
        let shop = self.add_handle("no-reply@shop.example.com", "iMessage");
        let shop_chat = self.add_chat("no-reply@shop.example.com", "iMessage", None, vec![shop]);
        let spam = self.add_handle("+12015550199", "SMS");
        let spam_chat = self.add_chat("+12015550199", "SMS", None, vec![spam]);
        for i in 0..60u32 {
            let t = self.at(YEAR, 1 + i % 12, 1 + i % 27, 9 + i % 10, 7);
            let text = format!(
                "Your verification code is {}. Don't share it.",
                100_000 + i * 7919
            );
            let b = self.text_body(text);
            self.push(t, code_chat, code, false, b);
        }
        for i in 0..15u32 {
            let t = self.at(YEAR, 1 + i % 12, 3, 10, i);
            let b = self.text_body("Your flight is boarding soon".into());
            self.push(t, biz_chat, biz, false, b);
            if i < 2 {
                let b = self.text_body("thanks".into());
                self.push(t + Duration::minutes(2), biz_chat, biz, true, b);
            }
        }
        for i in 0..12u32 {
            let t = self.at(YEAR, 1 + i, 5, 11, 0);
            let b = self.text_body("Your order has shipped".into());
            self.push(t, shop_chat, shop, false, b);
        }
        for i in 0..20u32 {
            let t = self.at(YEAR, 1 + i % 12, 9, 15, i);
            let b = self.text_body("You have won a prize click here".into());
            self.push(t, spam_chat, spam, false, b);
        }

        // Nico has no 1:1 chat but we both talk in a small group, so they are
        // someone I texted. Drew is in it too and never says anything.
        let members = vec![self.primary[NICO], self.primary[DREW]];
        let climbing = self.add_chat("chat100004", "iMessage", Some("Climbing"), members);
        let group = self.groups.len();
        self.groups.push(climbing);
        self.group_members.push(vec![NICO, DREW]);
        for i in 0..3u32 {
            let t = self.at(YEAR, 4 + i, 14, 17, 0);
            self.group_message_fixed(group, t, None, "who's climbing today");
            self.group_message_fixed(group, t + Duration::minutes(3), Some(NICO), "me");
        }

        // A group of strangers I never spoke in: nobody in it counts.
        let a = self.add_handle("+12015550150", "SMS");
        let b = self.add_handle("+12015550151", "SMS");
        let strangers = self.add_chat("chat100005", "SMS", None, vec![a, b]);
        for i in 0..8u32 {
            let t = self.at(YEAR, 1 + i, 17, 13, 0);
            let body = self.text_body("limited time offer for you all".into());
            self.push(t, strangers, if i % 2 == 0 { a } else { b }, false, body);
        }

        // Rows that never count: empty bodies and kept audio messages.
        let (chat, handle) = self.lines[&KAI].chats[0];
        for i in 0..10u32 {
            let t = self.at(YEAR, 1 + i, 12, 21, 30);
            self.push(t, chat, handle, i % 2 == 0, Body::Empty);
            self.push(
                t + Duration::seconds(5),
                chat,
                handle,
                true,
                Body::KeptAudio,
            );
        }
    }

    // ---------------------------------------------------------------- truth

    pub fn contacts(&self) -> Vec<FakeCard> {
        let mut cards: Vec<FakeCard> = self
            .cast
            .iter()
            .enumerate()
            .filter(|(_, p)| p.in_contacts)
            .map(|(i, p)| {
                let phone = match i {
                    JORDAN => "(201) 555-0101".to_owned(),
                    LEO => "201-555-0117".to_owned(),
                    _ => Self::phone(i),
                };
                FakeCard {
                    given_name: Some(p.given.to_owned()),
                    family_name: Some(p.family.to_owned()),
                    nickname: None,
                    phones: vec![phone],
                    emails: if i == JORDAN {
                        vec!["Jordan.Blake@example.com".to_owned()]
                    } else {
                        vec![]
                    },
                }
            })
            .collect();
        // Cards for people who never text you.
        for (g, f, n) in [("Harper", "Vale", 160), ("Jules", "Moreau", 161)] {
            cards.push(FakeCard {
                given_name: Some(g.into()),
                family_name: Some(f.into()),
                nickname: None,
                phones: vec![format!("+1201555{n:04}")],
                emails: vec![],
            });
        }
        cards
    }

    fn name(&self, p: usize) -> String {
        let c = &self.cast[p];
        if c.in_contacts {
            format!("{} {}", c.given, c.family)
        } else {
            // Uncontacted people show as their number.
            format!("(201) 555-{:04}", 100 + p)
        }
    }

    pub fn expected(&self) -> Expected {
        let counted = &self.counted;
        let sent = counted.iter().filter(|c| c.from_me).count() as u32;
        let received = counted.len() as u32 - sent;

        // 1:1 totals per persona.
        let mut one: BTreeMap<usize, u32> = BTreeMap::new();
        for c in counted.iter().filter(|c| c.group.is_none()) {
            *one.entry(c.persona.expect("1:1 has a persona"))
                .or_default() += 1;
        }
        let mut ranked: Vec<(usize, u32)> = one.iter().map(|(&p, &n)| (p, n)).collect();
        ranked.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));

        // People in the output: anyone with a counted message, plus members
        // of groups with messages.
        let mut people: BTreeSet<usize> = counted.iter().filter_map(|c| c.persona).collect();
        for (g, members) in self.group_members.iter().enumerate() {
            if counted.iter().any(|c| c.group == Some(g)) {
                people.extend(members.iter().copied());
            }
        }

        // People I texted: every 1:1, plus whoever spoke in a group I spoke in.
        let spoke_in: BTreeSet<usize> = counted
            .iter()
            .filter(|c| c.from_me)
            .filter_map(|c| c.group)
            .collect();
        let texted: BTreeSet<usize> = counted
            .iter()
            .filter(|c| c.group.is_none_or(|g| spoke_in.contains(&g)))
            .filter_map(|c| c.persona)
            .collect();

        // Busiest day.
        let mut by_day: BTreeMap<NaiveDate, u32> = BTreeMap::new();
        for c in counted {
            *by_day.entry(c.local.date()).or_default() += 1;
        }
        let (&busiest, &busiest_count) = by_day
            .iter()
            .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0)))
            .expect("some days");
        let mut who: BTreeMap<usize, u32> = BTreeMap::new();
        for c in counted.iter().filter(|c| c.local.date() == busiest) {
            if let Some(p) = c.persona {
                *who.entry(p).or_default() += 1;
            }
        }
        let busiest_top = who
            .iter()
            .max_by_key(|(_, n)| **n)
            .map(|(p, _)| *p)
            .expect("someone");

        // 3 AM club.
        let late: Vec<&Counted> = counted.iter().filter(|c| c.local.hour() < 5).collect();
        let mut late_who: BTreeMap<usize, u32> = BTreeMap::new();
        for c in &late {
            if let Some(p) = c.persona {
                *late_who.entry(p).or_default() += 1;
            }
        }
        let late_top = late_who
            .iter()
            .max_by_key(|(_, n)| **n)
            .map(|(p, _)| *p)
            .expect("late");

        // Roommates.
        let room: Vec<&Counted> = counted.iter().filter(|c| c.group == Some(0)).collect();
        let mut room_counts: BTreeMap<usize, u32> =
            self.group_members[0].iter().map(|&p| (p, 0)).collect();
        let mut me_count = 0;
        for c in &room {
            match c.persona {
                Some(p) => *room_counts.entry(p).or_default() += 1,
                None => me_count += 1,
            }
        }
        let (&mvp, &mvp_count) = room_counts.iter().max_by_key(|(_, n)| **n).expect("mvp");
        let me_rank = 1 + room_counts.values().filter(|&&n| n > me_count).count() as u32;

        // Reactions: rates on my 1:1 messages.
        let mut mine_to: BTreeMap<usize, u32> = BTreeMap::new();
        for c in counted.iter().filter(|c| c.from_me && c.group.is_none()) {
            *mine_to.entry(c.persona.expect("1:1")).or_default() += 1;
        }
        let mut taps_from: BTreeMap<usize, u32> = BTreeMap::new();
        for t in self
            .taps
            .iter()
            .filter(|t| !t.from_me && t.on_mine && !t.group)
        {
            *taps_from.entry(t.persona.expect("sender")).or_default() += 1;
        }
        let rates: Vec<(usize, f64)> = mine_to
            .iter()
            .filter(|(_, n)| **n >= 30)
            .map(|(&p, &n)| {
                (
                    p,
                    f64::from(taps_from.get(&p).copied().unwrap_or(0)) / f64::from(n),
                )
            })
            .collect();
        let most_reactive = rates
            .iter()
            .max_by(|a, b| a.1.total_cmp(&b.1))
            .expect("rates")
            .0;
        let tough_crowd = rates
            .iter()
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .expect("rates")
            .0;

        let mut emoji: Vec<(String, u32)> = self
            .tally
            .emoji
            .iter()
            .map(|(e, n)| ((*e).to_owned(), *n))
            .collect();
        emoji.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
        emoji.truncate(3);

        let mut smashes: Vec<String> = SMASHES
            .iter()
            .map(|s| s.to_lowercase())
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        smashes.sort_by(|a, b| b.len().cmp(&a.len()).then(a.cmp(b)));
        smashes.truncate(5);

        let years: BTreeSet<i32> = self.rows.iter().map(|r| self.local(r.utc).year()).collect();

        let quotes = (0..self.cast.len())
            .filter(|p| !self.cast[*p].quotes.is_empty())
            .map(|p| {
                let used = self.quotes_used.get(&p).copied().unwrap_or(0);
                (
                    self.name(p),
                    self.cast[p].quotes[..used]
                        .iter()
                        .map(|q| (*q).to_owned())
                        .collect(),
                )
            })
            .collect();

        Expected {
            year: YEAR,
            tz: TZ.into(),
            region: REGION.into(),
            demo_now: DEMO_NOW.into(),
            available_years: years.into_iter().rev().collect(),
            sent,
            received,
            people_count: people.len() as u32,
            people_texted: texted.len() as u32,
            group_only_name: self.name(NICO),
            excluded_keys: vec![
                "262966".into(),
                "urn:biz:3f2a9c1e-fake-airline".into(),
                "no-reply@shop.example.com".into(),
                "+12015550199".into(),
                "+12015550150".into(),
                "+12015550151".into(),
            ],
            merged: MergedFact {
                display_name: self.name(JORDAN),
                key: Self::phone(JORDAN),
                keys: vec![Self::phone(JORDAN), "jordan.blake@example.com".into()],
            },
            one_to_one: ranked.iter().map(|(p, n)| (self.name(*p), *n)).collect(),
            top5: ranked.iter().take(5).map(|(p, _)| self.name(*p)).collect(),
            busiest_day: busiest.to_string(),
            busiest_count,
            busiest_top: self.name(busiest_top),
            late_night_count: late.len() as u32,
            late_night_top: self.name(late_top),
            glow_up: self.name(RILEY),
            streak: StreakFact {
                name: self.name(ROWAN),
                days: 30,
                start: "2026-06-01".into(),
                end: "2026-06-30".into(),
            },
            group_mvp: GroupFact {
                name: "Roommates 🏠".into(),
                total: room.len() as u32,
                mvp: self.name(mvp),
                mvp_count,
                quietest: self.name(DREW),
                quietest_count: 0,
                me_count,
                me_rank,
                members: self.group_members[0].len() as u32 + 1,
            },
            conversations: self.convos.len() as u32,
            started_by_me: self.convos.iter().filter(|c| c.1).count() as u32,
            double_texts: self.double_texts,
            chase_you: self.name(JAMIE),
            you_chase: self.name(MORGAN),
            fastest: self.name(AVERY),
            slowest: self.name(MORGAN),
            laughs: LaughFact {
                lol: self.tally.lol,
                lmao: self.tally.lmao,
                haha: self.tally.haha,
                crying: self.tally.crying,
                skull: self.tally.skull,
                haha_tapbacks: self.taps.iter().filter(|t| t.from_me && t.laugh).count() as u32,
            },
            emoji_top: emoji,
            reactions_received: self.taps.iter().filter(|t| !t.from_me && t.on_mine).count() as u32,
            reactions_given: self.taps.iter().filter(|t| t.from_me).count() as u32,
            most_reactive: self.name(most_reactive),
            tough_crowd: self.name(tough_crowd),
            signature_phrase: SIGNATURE.into(),
            signature_count: self.signature_used,
            smashes,
            quotes,
            avery_name: self.name(AVERY),
            sam_name: self.name(SAM),
            uncontacted_name: self.name(22),
        }
    }

    /// Self-check: within a 1:1 line, conversations are > 3 h apart and
    /// messages inside one are ≤ 3 h apart, so the conversation truth holds.
    pub fn check_conversation_gaps(&self) -> Result<(), String> {
        let mut by: BTreeMap<usize, Vec<i64>> = BTreeMap::new();
        for c in self.counted.iter().filter(|c| c.group.is_none()) {
            let p = c.persona.expect("1:1");
            by.entry(p).or_default().push(c.utc.timestamp());
        }
        let mut starts = 0;
        for times in by.values_mut() {
            times.sort_unstable();
            starts += 1 + times.windows(2).filter(|w| w[1] - w[0] > GAP_3H).count();
        }
        if starts != self.convos.len() {
            return Err(format!(
                "{} gaps vs {} planned conversations",
                starts,
                self.convos.len()
            ));
        }
        Ok(())
    }
}
