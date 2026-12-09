//! The stats engine: pure functions over a [`Dataset`]. One module per stat
//! family; [`compute`] assembles them into a [`WrappedStats`].

pub mod convo;
pub mod days;
pub mod fun;
pub mod groups;
pub mod personality;
pub mod ranking;
pub mod text;
pub mod text_stats;

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Datelike, NaiveDate, Utc};
use chrono_tz::Tz;

use crate::norm::{Dataset, PersonIdx};
use crate::people::initials;
use crate::stats::{Meta, Person, PersonId, Totals, WrappedStats};

/// Everything about a run that isn't data.
#[derive(Clone, Debug)]
pub struct EngineContext {
    pub year: i32,
    pub tz: String,
    /// First local day of the range (Jan 1).
    pub range_start: NaiveDate,
    /// Last local day of the range, inclusive (Dec 31, or today for the current year).
    pub range_end: NaiveDate,
    pub include_text: bool,
    pub demo: bool,
    pub generated_at: DateTime<Utc>,
}

impl EngineContext {
    pub fn new(year: i32, tz: Tz, now: DateTime<Utc>, include_text: bool, demo: bool) -> Self {
        let range_start = NaiveDate::from_ymd_opt(year, 1, 1).unwrap_or_default();
        let dec31 = NaiveDate::from_ymd_opt(year, 12, 31).unwrap_or_default();
        let today = now.with_timezone(&tz).date_naive();
        let range_end = today.clamp(range_start, dec31);
        Self {
            year,
            tz: tz.name().to_owned(),
            range_start,
            range_end,
            include_text,
            demo,
            generated_at: now,
        }
    }

    pub fn is_partial(&self) -> bool {
        self.range_end < NaiveDate::from_ymd_opt(self.year, 12, 31).unwrap_or_default()
    }

    /// Days in range, inclusive.
    pub fn days_in_range(&self) -> u32 {
        (self.range_end - self.range_start).num_days() as u32 + 1
    }

    /// Days in the calendar year.
    pub fn days_in_year(&self) -> u32 {
        if NaiveDate::from_ymd_opt(self.year, 2, 29).is_some() {
            366
        } else {
            365
        }
    }

    /// Months in range (1–12).
    pub fn months_in_range(&self) -> u32 {
        self.range_end.month()
    }
}

/// Maps internal person indexes to output ids (ordered by activity).
pub struct Ids {
    person: HashMap<PersonIdx, PersonId>,
}

impl Ids {
    pub fn person(&self, p: PersonIdx) -> Option<PersonId> {
        self.person.get(&p).copied()
    }

    /// For sections that only ever see people with messages.
    pub fn p(&self, p: PersonIdx) -> PersonId {
        self.person[&p]
    }
}

/// Compute every section.
pub fn compute(ds: &Dataset, ctx: &EngineContext) -> WrappedStats {
    let (people, ids) = people_table(ds);
    let (groups, group_ids) = groups::groups_table(ds, &ids);

    let totals = totals(ds, ctx);
    let convos = convo::analyze(ds);
    let laughs = fun::laughs(ds);
    let emoji = fun::emoji(ds);
    let reactions = fun::reactions(ds, &ids);
    let late_night = days::late_night(ds, &ids);
    let reply_speed = convo::reply_speed(&convos, &ids);
    let carrying = convo::carrying(&convos, &ids);
    let evidence = personality::evidence(ds, &convos, &totals);
    let personality = personality::pick(&evidence);

    WrappedStats {
        meta: Meta {
            year: ctx.year,
            tz: ctx.tz.clone(),
            generated_at: ctx
                .generated_at
                .to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
            is_partial_year: ctx.is_partial(),
            range_start: ctx.range_start.to_string(),
            range_end: ctx.range_end.to_string(),
            include_text: ctx.include_text,
            demo: ctx.demo,
            engine_version: env!("CARGO_PKG_VERSION").to_owned(),
        },
        typing: fun::typing(totals.words),
        busiest_day: days::busiest_day(ds, ctx, &ids),
        top_people: ranking::top_people(ds, &ids),
        monthly_race: ranking::monthly_race(ds, ctx, &ids),
        glow_up: ranking::glow_up(ds, ctx, &ids),
        carrying,
        group_mvp: groups::group_mvp(ds, &ids, &group_ids),
        late_night,
        reply_speed,
        laughs,
        emoji,
        reactions,
        personality,
        streak: days::streak(ds, &ids),
        signature_phrase: ctx
            .include_text
            .then(|| text_stats::signature_phrase(ds))
            .flatten(),
        smashes: ctx.include_text.then(|| text_stats::smashes(ds)).flatten(),
        who_said_it: ctx
            .include_text
            .then(|| text_stats::who_said_it(ds, &ids))
            .flatten(),
        people,
        groups,
        totals,
    }
}

fn people_table(ds: &Dataset) -> (Vec<Person>, Ids) {
    let mut counts: HashMap<PersonIdx, u32> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_message()) {
        if let Some(p) = m.person {
            *counts.entry(p).or_default() += 1;
        }
    }
    // Members of groups with messages appear too (the quiet ones matter).
    let active_chats: std::collections::HashSet<u32> = ds.msgs.iter().map(|m| m.chat).collect();
    for (i, c) in ds.chats.iter().enumerate() {
        if c.is_group && active_chats.contains(&(i as u32)) {
            for &p in &c.members {
                counts.entry(p).or_default();
            }
        }
    }
    let mut order: Vec<(PersonIdx, u32)> = counts.into_iter().collect();
    order.sort_by(|a, b| {
        b.1.cmp(&a.1).then_with(|| {
            ds.people[a.0 as usize]
                .key
                .cmp(&ds.people[b.0 as usize].key)
        })
    });
    let mut person = HashMap::new();
    let mut people = Vec::with_capacity(order.len());
    for (id, (idx, _)) in order.into_iter().enumerate() {
        let info = &ds.people[idx as usize];
        let id = id as PersonId;
        person.insert(idx, id);
        people.push(Person {
            id,
            key: info.key.clone(),
            display_name: info.display_name.clone(),
            first_name: info.first_name.clone(),
            initials: initials(&info.display_name),
            matched_contact: info.matched_contact,
            color_index: id % 8,
        });
    }
    (people, Ids { person })
}

fn totals(ds: &Dataset, ctx: &EngineContext) -> Totals {
    let mut sent = 0;
    let mut received = 0;
    let mut words = 0;
    let mut chars = 0;
    let mut days = HashSet::new();
    let mut one_to_one = HashSet::new();
    // Who spoke in each group, and which groups I spoke in.
    let mut group_speakers = HashSet::new();
    let mut my_groups = HashSet::new();
    for m in ds.msgs.iter().filter(|m| m.is_message()) {
        days.insert(m.local.date());
        if !m.is_group {
            one_to_one.extend(m.person);
        } else if m.from_me {
            my_groups.insert(m.chat);
        } else if let Some(p) = m.person {
            group_speakers.insert((m.chat, p));
        }
        if m.from_me {
            sent += 1;
            // Links aren't typing: leave them out of words and characters.
            let typed = text::without_urls(m.text());
            words += text::word_count(&typed);
            chars += text::char_count(&typed);
        } else {
            received += 1;
        }
    }
    let total = f64::from(sent + received);
    let mut people: HashSet<PersonIdx> = one_to_one;
    people.extend(
        group_speakers
            .into_iter()
            .filter(|(chat, _)| my_groups.contains(chat))
            .map(|(_, p)| p),
    );
    people.retain(|p| !ds.me.contains(p));
    Totals {
        sent,
        received,
        words,
        chars,
        per_day: round1(total / f64::from(ctx.days_in_range())),
        active_days: days.len() as u32,
        people: people.len() as u32,
    }
}

pub(crate) fn round1(x: f64) -> f64 {
    (x * 10.0).round() / 10.0
}

pub(crate) fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

pub(crate) fn median(values: &mut [i64]) -> Option<i64> {
    if values.is_empty() {
        return None;
    }
    values.sort_unstable();
    let n = values.len();
    Some(if n % 2 == 1 {
        values[n / 2]
    } else {
        (values[n / 2 - 1] + values[n / 2]) / 2
    })
}

#[cfg(test)]
pub(crate) mod testkit {
    //! Hand-built datasets for unit tests.
    use chrono::{NaiveDate, NaiveDateTime, TimeZone, Utc};

    use super::EngineContext;
    use crate::norm::{
        ChatInfo, Dataset, MsgKind, NormMsg, PersonIdx, PersonInfo, Reaction, ReactionKind,
    };

    pub fn ctx() -> EngineContext {
        EngineContext::new(
            2026,
            chrono_tz::UTC,
            Utc.with_ymd_and_hms(2027, 1, 10, 0, 0, 0).unwrap(),
            true,
            false,
        )
    }

    pub fn at(month: u32, day: u32, h: u32, m: u32, s: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, month, day)
            .unwrap()
            .and_hms_opt(h, m, s)
            .unwrap()
    }

    /// Builder: people `0..n_people`; chat `i` is the 1:1 with person `i`;
    /// extra group chats are appended with [`Builder::group`].
    pub struct Builder {
        pub ds: Dataset,
        n_people: u32,
    }

    impl Builder {
        pub fn new(n_people: u32) -> Self {
            let people = (0..n_people)
                .map(|i| PersonInfo {
                    key: format!("+1201555{i:04}"),
                    keys: vec![format!("+1201555{i:04}")],
                    display_name: format!("Person {i}"),
                    first_name: Some(format!("P{i}")),
                    matched_contact: true,
                })
                .collect();
            let chats = (0..n_people)
                .map(|i| ChatInfo {
                    is_group: false,
                    members: vec![i],
                    name: None,
                })
                .collect();
            Self {
                ds: Dataset {
                    msgs: vec![],
                    people,
                    chats,
                    me: Default::default(),
                },
                n_people,
            }
        }

        /// Add a group chat; returns its chat index.
        pub fn group(&mut self, members: &[PersonIdx], name: &str) -> u32 {
            self.ds.chats.push(ChatInfo {
                is_group: true,
                members: members.to_vec(),
                name: Some(name.into()),
            });
            self.ds.chats.len() as u32 - 1
        }

        fn push(
            &mut self,
            t: NaiveDateTime,
            from_me: bool,
            person: Option<PersonIdx>,
            chat: u32,
            kind: MsgKind,
            text: &str,
        ) {
            assert!(person.is_none_or(|p| p < self.n_people));
            let is_group = self.ds.chats[chat as usize].is_group;
            self.ds.msgs.push(NormMsg {
                utc_ms: t.and_utc().timestamp_millis(),
                local: t,
                from_me,
                person,
                chat,
                is_group,
                kind,
                text: (!text.is_empty()).then(|| text.to_owned()),
            });
        }

        /// 1:1 message with person `p`.
        pub fn dm(
            &mut self,
            t: NaiveDateTime,
            p: PersonIdx,
            from_me: bool,
            text: &str,
        ) -> &mut Self {
            self.push(
                t,
                from_me,
                Some(p),
                p,
                MsgKind::Message {
                    has_attachment: false,
                },
                text,
            );
            self
        }

        /// Group message; `sender = None` is me.
        pub fn gm(
            &mut self,
            t: NaiveDateTime,
            chat: u32,
            sender: Option<PersonIdx>,
            text: &str,
        ) -> &mut Self {
            self.push(
                t,
                sender.is_none(),
                sender,
                chat,
                MsgKind::Message {
                    has_attachment: false,
                },
                text,
            );
            self
        }

        /// Tapback in the 1:1 chat with `p`.
        pub fn tap(
            &mut self,
            t: NaiveDateTime,
            p: PersonIdx,
            from_me: bool,
            kind: ReactionKind,
        ) -> &mut Self {
            let r = Reaction {
                kind,
                target_from_me: Some(!from_me),
            };
            self.push(t, from_me, Some(p), p, MsgKind::Reaction(r), "");
            self
        }

        pub fn build(&mut self) -> Dataset {
            let mut ds = std::mem::take(&mut self.ds);
            ds.msgs.sort_by_key(|m| m.utc_ms);
            ds
        }
    }
}

#[cfg(test)]
mod tests {
    use super::testkit::*;
    use super::*;

    #[test]
    fn context_ranges() {
        let tz: Tz = "America/New_York".parse().unwrap();
        let now = Utc.with_ymd_and_hms(2026, 12, 8, 12, 0, 0).unwrap();
        let c = EngineContext::new(2026, tz, now, false, false);
        assert!(c.is_partial());
        assert_eq!(c.range_end.to_string(), "2026-12-08");
        assert_eq!(c.days_in_range(), 342);
        assert_eq!(c.months_in_range(), 12);
        let c = EngineContext::new(2025, tz, now, false, false);
        assert!(!c.is_partial());
        assert_eq!(c.days_in_range(), 365);
        assert_eq!(
            EngineContext::new(2024, tz, now, false, false).days_in_year(),
            366
        );
    }

    use chrono::TimeZone;

    #[test]
    fn links_are_not_typed_words() {
        let mut b = Builder::new(1);
        b.dm(
            at(1, 1, 10, 0, 0),
            0,
            true,
            "look https://www.example.com/some/long/path now",
        );
        let s = compute(&b.build(), &ctx());
        assert_eq!(s.totals.words, 2);
        assert_eq!(s.totals.chars, 8);
    }

    #[test]
    fn totals_and_people_order() {
        let mut b = Builder::new(3);
        b.dm(at(1, 1, 10, 0, 0), 2, true, "hello there friend")
            .dm(at(1, 1, 10, 1, 0), 2, false, "hi")
            .dm(at(1, 2, 10, 0, 0), 2, false, "yo")
            .dm(at(1, 3, 10, 0, 0), 0, true, "👍🏽")
            .tap(
                at(1, 3, 10, 1, 0),
                0,
                false,
                crate::norm::ReactionKind::Love,
            );
        let ds = b.build();
        let s = compute(&ds, &ctx());
        assert_eq!(s.totals.sent, 2);
        assert_eq!(s.totals.received, 2);
        assert_eq!(s.totals.words, 3);
        assert_eq!(s.totals.chars, 19);
        assert_eq!(s.totals.active_days, 3);
        // Person 2 has the most messages, so gets id 0.
        assert_eq!(s.people[0].display_name, "Person 2");
        assert_eq!(s.people[0].initials, "P");
        assert_eq!(s.people.len(), 2);
    }

    fn people_texted(b: &mut Builder) -> u32 {
        compute(&b.build(), &ctx()).totals.people
    }

    #[test]
    fn people_counts_one_to_ones_in_either_direction_once() {
        let mut b = Builder::new(3);
        b.dm(at(1, 1, 10, 0, 0), 0, true, "hi")
            .dm(at(1, 1, 10, 1, 0), 0, false, "hey")
            .dm(at(1, 2, 10, 0, 0), 1, true, "hi")
            .dm(at(1, 3, 10, 0, 0), 2, false, "hi");
        assert_eq!(people_texted(&mut b), 3);
    }

    #[test]
    fn people_in_groups_count_only_when_both_of_us_spoke() {
        let mut b = Builder::new(4);
        let ours = b.group(&[0, 1], "ours");
        let silent_me = b.group(&[2, 3], "never spoke");
        b.gm(at(1, 1, 10, 0, 0), ours, None, "hi all")
            .gm(at(1, 1, 10, 1, 0), ours, Some(0), "hi")
            // Person 1 only lurks; I never speak in the other group.
            .gm(at(1, 2, 10, 0, 0), silent_me, Some(2), "anyone?")
            .gm(at(1, 2, 10, 1, 0), silent_me, Some(3), "hello?");
        assert_eq!(people_texted(&mut b), 1);
    }

    #[test]
    fn a_person_in_a_dm_and_a_group_counts_once() {
        let mut b = Builder::new(2);
        let g = b.group(&[0, 1], "g");
        b.dm(at(1, 1, 10, 0, 0), 0, true, "hi")
            .gm(at(1, 1, 11, 0, 0), g, None, "hi all")
            .gm(at(1, 1, 11, 1, 0), g, Some(0), "hi");
        assert_eq!(people_texted(&mut b), 1);
    }

    #[test]
    fn tapbacks_do_not_make_someone_a_person_i_texted() {
        let mut b = Builder::new(1);
        b.tap(
            at(1, 1, 10, 0, 0),
            0,
            false,
            crate::norm::ReactionKind::Love,
        );
        assert_eq!(people_texted(&mut b), 0);
    }

    #[test]
    fn medians() {
        assert_eq!(median(&mut []), None);
        assert_eq!(median(&mut [5, 1, 3]), Some(3));
        assert_eq!(median(&mut [4, 1, 3, 2]), Some(2));
    }
}
