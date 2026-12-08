//! Texting personality: score every archetype against a threshold, reveal the
//! strongest as the primary and up to two more as traits. Always flattering:
//! with nothing standing out you're a Steady Texter.

use std::collections::HashMap;

use chrono::Timelike;

use super::convo::Analysis;
use super::days::LATE_END_HOUR;
use super::{median, round1, round2, text};
use crate::norm::{Dataset, NormMsg};
use crate::stats::{ArchetypeId, Personality, PersonalityEvidence, Totals};

const BURST_GAP_MS: i64 = 60 * 1000;

pub fn evidence(ds: &Dataset, convos: &Analysis, totals: &Totals) -> PersonalityEvidence {
    // Every archetype is about my own behaviour, so only my messages count.
    let mut late = 0u32;
    let mut early = 0u32;
    let mut emoji = 0usize;
    let mut in_groups = 0u32;
    let mut given = 0u32;
    // Bursts: runs of my messages < 60 s apart in one chat, with nobody in between.
    let mut last_in_chat: HashMap<u32, &NormMsg> = HashMap::new();
    let mut runs = 0u32;
    for m in &ds.msgs {
        if !m.is_message() {
            given += u32::from(m.from_me);
            continue;
        }
        let hour = m.local.hour();
        if m.from_me {
            late += u32::from(hour < LATE_END_HOUR);
            early += u32::from((5..9).contains(&hour));
            emoji += text::emoji(m.text()).len();
            in_groups += u32::from(m.is_group);
            let continues = last_in_chat
                .get(&m.chat)
                .is_some_and(|p| p.from_me && m.utc_ms - p.utc_ms < BURST_GAP_MS);
            runs += u32::from(!continues);
        }
        last_in_chat.insert(m.chat, m);
    }
    let sent = f64::from(totals.sent.max(1));
    let total_convos = convos.total_convos();
    PersonalityEvidence {
        late_night_pct: round1(100.0 * f64::from(late) / sent),
        early_bird_pct: round1(100.0 * f64::from(early) / sent),
        my_median_reply_sec: median(&mut convos.my_replies.clone()).map(|s| s as u32),
        avg_words_per_message: round1(f64::from(totals.words) / sent),
        avg_burst_length: round2(f64::from(totals.sent) / f64::from(runs.max(1))),
        emoji_per_message: round2(emoji as f64 / sent),
        started_pct: (total_convos > 0)
            .then(|| round1(100.0 * f64::from(convos.started_by_me()) / f64::from(total_convos))),
        group_share_pct: round1(100.0 * f64::from(in_groups) / sent),
        reactions_per_100: round1(100.0 * f64::from(given) / sent),
    }
}

/// Score ≥ 1 means the archetype qualifies.
pub fn scores(e: &PersonalityEvidence) -> Vec<(ArchetypeId, f64)> {
    use ArchetypeId::*;
    vec![
        (NightOwl, e.late_night_pct / 10.0),
        (EarlyBird, e.early_bird_pct / 12.0),
        (
            InstantReplier,
            e.my_median_reply_sec
                .map_or(0.0, |s| 120.0 / f64::from(s.max(1))),
        ),
        (ParagraphWriter, e.avg_words_per_message / 15.0),
        (RapidFire, e.avg_burst_length / 2.0),
        (EmojiArtist, e.emoji_per_message / 0.3),
        (ConversationStarter, e.started_pct.map_or(0.0, |p| p / 60.0)),
        (GroupChatHero, e.group_share_pct / 40.0),
        (HypeReactor, e.reactions_per_100 / 15.0),
    ]
}

pub fn pick(e: &PersonalityEvidence) -> Personality {
    let mut qualified: Vec<(ArchetypeId, f64)> =
        scores(e).into_iter().filter(|(_, s)| *s >= 1.0).collect();
    // Highest score first; ties keep the declaration order.
    qualified.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    let mut ids = qualified.into_iter().map(|(a, _)| a);
    Personality {
        primary: ids.next().unwrap_or(ArchetypeId::SteadyTexter),
        traits: ids.take(2).collect(),
        evidence: e.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::super::testkit::*;
    use super::super::{compute, convo};
    use super::*;

    fn quiet() -> PersonalityEvidence {
        PersonalityEvidence {
            late_night_pct: 1.0,
            early_bird_pct: 2.0,
            my_median_reply_sec: Some(900),
            avg_words_per_message: 6.0,
            avg_burst_length: 1.2,
            emoji_per_message: 0.05,
            started_pct: Some(40.0),
            group_share_pct: 10.0,
            reactions_per_100: 3.0,
        }
    }

    #[test]
    fn falls_back_to_steady() {
        let p = pick(&quiet());
        assert_eq!(p.primary, ArchetypeId::SteadyTexter);
        assert!(p.traits.is_empty());
    }

    #[test]
    fn strongest_wins() {
        let mut e = quiet();
        e.late_night_pct = 25.0; // 2.5
        e.emoji_per_message = 0.9; // 3.0
        e.started_pct = Some(66.0); // 1.1
        e.reactions_per_100 = 16.5; // 1.1
        let p = pick(&e);
        assert_eq!(p.primary, ArchetypeId::EmojiArtist);
        assert_eq!(
            p.traits,
            vec![ArchetypeId::NightOwl, ArchetypeId::ConversationStarter]
        );
    }

    #[test]
    fn night_owl_is_about_my_messages() {
        let mut b = Builder::new(1);
        // They text all night; I only answer in the morning.
        for d in 1..=20 {
            for m in 0..5 {
                b.dm(at(1, d, 2, m, 0), 0, false, "up?");
            }
            b.dm(at(1, d, 9, 0, 0), 0, true, "morning!");
        }
        let ds = b.build();
        let s = compute(&ds, &ctx());
        assert_eq!(s.personality.evidence.late_night_pct, 0.0);
        assert_ne!(s.personality.primary, ArchetypeId::NightOwl);
        // The 3 AM Club slide still counts both sides.
        assert_eq!(s.late_night.unwrap().count, 100);
    }

    #[test]
    fn measures_evidence() {
        let mut b = Builder::new(1);
        // Three bursts: 3, 1, 2 messages.
        b.dm(at(1, 1, 6, 0, 0), 0, true, "one two three")
            .dm(at(1, 1, 6, 0, 30), 0, true, "four 😂")
            .dm(at(1, 1, 6, 1, 0), 0, true, "five")
            .dm(at(1, 1, 6, 2, 0), 0, false, "reply")
            .dm(at(1, 1, 6, 4, 0), 0, true, "six")
            .dm(at(1, 1, 23, 0, 0), 0, true, "seven 😂😂")
            .dm(at(1, 1, 23, 0, 10), 0, true, "eight")
            .tap(at(1, 1, 23, 1, 0), 0, true, crate::norm::ReactionKind::Love);
        let ds = b.build();
        let s = compute(&ds, &ctx());
        let e = evidence(&ds, &convo::analyze(&ds), &s.totals);
        assert_eq!(e.avg_burst_length, 2.0);
        assert_eq!(e.early_bird_pct, round1(400.0 / 6.0));
        assert_eq!(e.emoji_per_message, 0.5);
        assert_eq!(e.avg_words_per_message, round1(8.0 / 6.0));
        assert_eq!(e.my_median_reply_sec, Some(120));
        assert_eq!(e.reactions_per_100, round1(100.0 / 6.0));
        assert_eq!(e.started_pct, Some(100.0));
        assert_eq!(s.personality.evidence, e);
    }
}
