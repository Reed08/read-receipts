//! Typing volume, laughs, emoji, tapbacks.

use std::collections::HashMap;

use super::text::{self, LaughCounts};
use super::{Ids, round1};
use crate::norm::{Dataset, PersonIdx, ReactionKind};
use crate::stats::{
    EmojiCount, EmojiStats, LaughKind, Laughs, NovelRef, PersonRate, Reactions, Typing,
};

const MIN_WORDS: u32 = 2000;
const WORDS_PER_MINUTE: u32 = 36;
const MIN_LAUGHS: u32 = 20;
const MIN_EMOJI_USES: u32 = 5;
const MIN_EMOJI_KINDS: usize = 3;
const MIN_REACTIONS: u32 = 30;
const MIN_MSGS_FOR_RATE: u32 = 30;

/// Public-domain books (approximate word counts), longest first.
const BOOKS: [(&str, &str, u32); 5] = [
    ("Moby-Dick", "Herman Melville", 206_000),
    ("Pride and Prejudice", "Jane Austen", 122_000),
    ("Frankenstein", "Mary Shelley", 75_000),
    ("The Great Gatsby", "F. Scott Fitzgerald", 47_000),
    ("Alice's Adventures in Wonderland", "Lewis Carroll", 26_000),
];

pub fn typing(words: u32) -> Option<Typing> {
    if words < MIN_WORDS {
        return None;
    }
    // The longest book you wrote at least twice over; else the shortest.
    let (title, author, book) = BOOKS
        .iter()
        .find(|b| words >= 2 * b.2)
        .unwrap_or(&BOOKS[BOOKS.len() - 1]);
    Some(Typing {
        words_sent: words,
        novels: round1(f64::from(words) / f64::from(*book)),
        novel_ref: NovelRef {
            title: (*title).to_owned(),
            author: (*author).to_owned(),
            words: *book,
        },
        typing_minutes: (words + WORDS_PER_MINUTE / 2) / WORDS_PER_MINUTE,
    })
}

/// Laughs in messages I sent, plus the "Haha" tapbacks I gave.
pub fn laughs(ds: &Dataset) -> Option<Laughs> {
    let mut c = LaughCounts::default();
    let mut taps = 0;
    for m in ds.msgs.iter().filter(|m| m.from_me) {
        match m.reaction() {
            Some(r) if r.kind == ReactionKind::Laugh => taps += 1,
            Some(_) => {}
            None => c.add(text::laughs(m.text())),
        }
    }
    if c.total() + taps < MIN_LAUGHS {
        return None;
    }
    // Ties go to the earlier kind in this order.
    let all = [
        (LaughKind::Lol, c.lol),
        (LaughKind::Lmao, c.lmao),
        (LaughKind::Haha, c.haha),
        (LaughKind::Crying, c.crying),
        (LaughKind::Skull, c.skull),
        (LaughKind::HahaTapbacks, taps),
    ];
    let winner = all
        .iter()
        .rev()
        .max_by_key(|(_, n)| *n)
        .map(|(k, _)| *k)
        .unwrap_or(LaughKind::Lol);
    Some(Laughs {
        lol: c.lol,
        lmao: c.lmao,
        haha: c.haha,
        crying: c.crying,
        skull: c.skull,
        haha_tapbacks: taps,
        winner,
    })
}

/// Emoji in messages I sent (not tapbacks).
pub fn emoji(ds: &Dataset) -> Option<EmojiStats> {
    let mut counts: HashMap<&'static str, u32> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.from_me && m.is_message()) {
        for e in text::emoji(m.text()) {
            *counts.entry(e).or_default() += 1;
        }
    }
    let mut v: Vec<(&str, u32)> = counts.into_iter().collect();
    v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
    if v.iter().filter(|e| e.1 >= MIN_EMOJI_USES).count() < MIN_EMOJI_KINDS {
        return None;
    }
    Some(EmojiStats {
        top: v
            .iter()
            .take(3)
            .map(|(e, n)| EmojiCount {
                emoji: (*e).to_owned(),
                count: *n,
            })
            .collect(),
        distinct: v.len() as u32,
        total: v.iter().map(|e| e.1).sum(),
    })
}

pub fn reactions(ds: &Dataset, ids: &Ids) -> Option<Reactions> {
    let mut received = 0;
    let mut given = 0;
    let mut mine_to: HashMap<PersonIdx, u32> = HashMap::new();
    let mut theirs_on_mine: HashMap<PersonIdx, u32> = HashMap::new();
    for m in &ds.msgs {
        match (m.reaction(), m.from_me) {
            (Some(_), true) => given += 1,
            (Some(r), false) if r.target_from_me == Some(true) => {
                received += 1;
                if !m.is_group
                    && let Some(p) = m.person
                {
                    *theirs_on_mine.entry(p).or_default() += 1;
                }
            }
            (None, true) if !m.is_group => {
                if let Some(p) = m.person {
                    *mine_to.entry(p).or_default() += 1;
                }
            }
            _ => {}
        }
    }
    if received < MIN_REACTIONS {
        return None;
    }
    let mut rates: Vec<(f64, u32)> = mine_to
        .iter()
        .filter(|(_, n)| **n >= MIN_MSGS_FOR_RATE)
        .filter_map(|(p, n)| {
            let r = f64::from(theirs_on_mine.get(p).copied().unwrap_or(0)) / f64::from(*n);
            Some((r, ids.person(*p)?))
        })
        .collect();
    if rates.len() < 2 {
        return None;
    }
    rates.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    let low = rates[0];
    let high = *rates
        .iter()
        .max_by(|a, b| a.0.total_cmp(&b.0).then(b.1.cmp(&a.1)))?;
    // "Most reactive" vs "hardest to impress" needs an actual difference, as shown.
    if super::round2(high.0) == super::round2(low.0) {
        return None;
    }
    let rate = |(r, id): (f64, u32)| PersonRate {
        person_id: id,
        rate: super::round2(r),
    };
    Some(Reactions {
        most_reactive: rate(high),
        tough_crowd: rate(low),
        received,
        given,
    })
}

#[cfg(test)]
mod tests {
    use super::super::people_table;
    use super::super::testkit::*;
    use super::*;

    #[test]
    fn picks_a_book() {
        assert!(typing(1999).is_none());
        let t = typing(3000).unwrap();
        assert_eq!(t.novel_ref.title, "Alice's Adventures in Wonderland");
        assert_eq!(t.novels, 0.1);
        assert_eq!(t.typing_minutes, 83);
        let t = typing(250_000).unwrap();
        assert_eq!(t.novel_ref.title, "Pride and Prejudice");
        assert_eq!(t.novels, 2.0);
        assert_eq!(typing(100_000).unwrap().novel_ref.title, "The Great Gatsby");
    }

    #[test]
    fn counts_my_laughs_and_haha_tapbacks() {
        let mut b = Builder::new(1);
        for i in 0..10 {
            b.dm(at(1, 1, 10, i, 0), 0, true, "lol 😂");
            b.dm(at(1, 1, 11, i, 0), 0, false, "lmao lmao lmao");
        }
        b.tap(at(1, 2, 10, 0, 0), 0, true, ReactionKind::Laugh);
        b.tap(at(1, 2, 10, 1, 0), 0, true, ReactionKind::Love);
        b.tap(at(1, 2, 10, 2, 0), 0, false, ReactionKind::Laugh);
        let l = laughs(&b.build()).unwrap();
        assert_eq!((l.lol, l.lmao, l.crying, l.haha_tapbacks), (10, 0, 10, 1));
        assert_eq!(l.winner, LaughKind::Lol);
    }

    #[test]
    fn emoji_podium() {
        let mut b = Builder::new(1);
        for i in 0..6 {
            b.dm(at(1, 1, 10, i, 0), 0, true, "🔥🔥 👍🏽 ❤️");
            b.dm(at(1, 1, 11, i, 0), 0, true, "👍🏿 ❤ 🎉");
            b.dm(at(1, 1, 12, i, 0), 0, false, "💀💀💀💀💀");
        }
        let e = emoji(&b.build()).unwrap();
        let top: Vec<(&str, u32)> = e.top.iter().map(|x| (x.emoji.as_str(), x.count)).collect();
        assert_eq!(top, vec![("❤️", 12), ("👍", 12), ("🔥", 12)]);
        assert_eq!(e.distinct, 4);
        assert_eq!(e.total, 42);
    }

    #[test]
    fn tied_rates_hide_the_contrast() {
        let build = |extra: u32| {
            let mut b = Builder::new(2);
            for i in 0..40u32 {
                let t = at(1 + i / 28, 1 + i % 28, 10, 0, 0);
                b.dm(t, 0, true, "x").dm(t, 1, true, "x");
                if i < 15 {
                    let r = at(1 + i / 28, 1 + i % 28, 10, 1, 0);
                    b.tap(r, 0, false, ReactionKind::Love)
                        .tap(r, 1, false, ReactionKind::Love);
                }
                if i < extra {
                    b.tap(
                        at(1 + i / 28, 1 + i % 28, 10, 2, 0),
                        0,
                        false,
                        ReactionKind::Like,
                    );
                }
            }
            b.build()
        };
        // 30 reactions received, both people at 15/40: no contrast to show.
        let ds = build(0);
        let (_, ids) = people_table(&ds);
        assert!(reactions(&ds, &ids).is_none());
        // One person clearly ahead: shown.
        let ds = build(10);
        let (_, ids) = people_table(&ds);
        let r = reactions(&ds, &ids).unwrap();
        assert_eq!(r.most_reactive.person_id, ids.p(0));
    }

    #[test]
    fn reaction_rates() {
        let mut b = Builder::new(3);
        for i in 0..40u32 {
            let t = at(1 + i / 28, 1 + i % 28, 10, 0, 0);
            b.dm(t, 0, true, "x")
                .dm(t, 1, true, "x")
                .dm(t, 2, true, "x");
            if i < 20 {
                b.tap(
                    at(1 + i / 28, 1 + i % 28, 10, 1, 0),
                    0,
                    false,
                    ReactionKind::Love,
                );
            }
            if i < 12 {
                b.tap(
                    at(1 + i / 28, 1 + i % 28, 10, 2, 0),
                    1,
                    false,
                    ReactionKind::Like,
                );
            }
        }
        b.tap(at(3, 1, 10, 0, 0), 2, true, ReactionKind::Like);
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let r = reactions(&ds, &ids).unwrap();
        assert_eq!(r.received, 32);
        assert_eq!(r.given, 1);
        assert_eq!(
            r.most_reactive,
            PersonRate {
                person_id: ids.p(0),
                rate: 0.5
            }
        );
        assert_eq!(
            r.tough_crowd,
            PersonRate {
                person_id: ids.p(2),
                rate: 0.0
            }
        );
    }
}
