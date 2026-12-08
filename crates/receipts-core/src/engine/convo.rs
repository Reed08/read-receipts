//! Conversation analysis in 1:1 chats: who starts, reply times, double texts.
//!
//! - A new **conversation** starts after a gap of more than 3 h; its starter
//!   sends the first message.
//! - A **reply** is a change of sender within a conversation; the reply time
//!   runs from the other side's last message to the first message back.
//! - A **double text** is me sending again ≥ 20 min after my own last message
//!   within a conversation, with no reply in between.

use std::collections::HashMap;

use super::{Ids, median, round1};
use crate::norm::{Dataset, NormMsg, PersonIdx};
use crate::stats::{Carrying, PersonReply, ReplySpeed};

pub const CONVO_GAP_MS: i64 = 3 * 60 * 60 * 1000;
pub const DOUBLE_TEXT_MS: i64 = 20 * 60 * 1000;
const MIN_REPLY_PAIRS: usize = 10;
const MIN_REPLIERS: usize = 3;
const MIN_CONVOS: u32 = 20;
const MIN_CONVOS_PER_PERSON: u32 = 5;

#[derive(Default, Debug)]
pub struct Analysis {
    /// Per person: (conversations, started by me).
    pub convos: HashMap<PersonIdx, (u32, u32)>,
    /// Their reply times to me, seconds.
    pub their_replies: HashMap<PersonIdx, Vec<i64>>,
    /// My reply times, seconds.
    pub my_replies: Vec<i64>,
    pub double_texts: u32,
}

impl Analysis {
    pub fn total_convos(&self) -> u32 {
        self.convos.values().map(|c| c.0).sum()
    }

    pub fn started_by_me(&self) -> u32 {
        self.convos.values().map(|c| c.1).sum()
    }
}

pub fn analyze(ds: &Dataset) -> Analysis {
    let mut by_chat: HashMap<u32, Vec<&NormMsg>> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_message() && !m.is_group) {
        by_chat.entry(m.chat).or_default().push(m);
    }
    let mut a = Analysis::default();
    for msgs in by_chat.values() {
        let mut prev: Option<&NormMsg> = None;
        for &m in msgs {
            let Some(person) = m.person else { continue };
            match prev {
                Some(p) if m.utc_ms - p.utc_ms <= CONVO_GAP_MS => {
                    let gap = m.utc_ms - p.utc_ms;
                    if m.from_me != p.from_me {
                        let secs = gap / 1000;
                        if m.from_me {
                            a.my_replies.push(secs);
                        } else {
                            a.their_replies.entry(person).or_default().push(secs);
                        }
                    } else if m.from_me && gap >= DOUBLE_TEXT_MS {
                        a.double_texts += 1;
                    }
                }
                _ => {
                    let c = a.convos.entry(person).or_default();
                    c.0 += 1;
                    c.1 += u32::from(m.from_me);
                }
            }
            prev = Some(m);
        }
    }
    a
}

pub fn reply_speed(a: &Analysis, ids: &Ids) -> Option<ReplySpeed> {
    let mut medians: Vec<(u32, u32)> = a
        .their_replies
        .iter()
        .filter(|(_, v)| v.len() >= MIN_REPLY_PAIRS)
        .filter_map(|(p, v)| {
            let mut v = v.clone();
            Some((median(&mut v)? as u32, ids.person(*p)?))
        })
        .collect();
    if medians.len() < MIN_REPLIERS {
        return None;
    }
    medians.sort_unstable();
    let fastest = medians[0];
    let slowest = *medians
        .iter()
        .max_by(|x, y| x.0.cmp(&y.0).then(y.1.cmp(&x.1)))?;
    let mut mine = a.my_replies.clone();
    Some(ReplySpeed {
        fastest: PersonReply {
            person_id: fastest.1,
            median_sec: fastest.0,
        },
        slowest: PersonReply {
            person_id: slowest.1,
            median_sec: slowest.0,
        },
        my_median_sec: median(&mut mine).map(|m| m as u32),
    })
}

pub fn carrying(a: &Analysis, ids: &Ids) -> Option<Carrying> {
    let total = a.total_convos();
    if total < MIN_CONVOS {
        return None;
    }
    // (share, convos, id): highest share, then more conversations, then lower id.
    let pick = |mine: bool| {
        a.convos
            .iter()
            .filter(|(_, c)| c.0 >= MIN_CONVOS_PER_PERSON)
            .filter_map(|(p, &(n, by_me))| {
                let started = if mine { by_me } else { n - by_me };
                // Strictly more than half, compared exactly in integers.
                (started * 2 > n).then_some((started, n, ids.person(*p)?))
            })
            .max_by(|x, y| {
                (u64::from(x.0) * u64::from(y.1))
                    .cmp(&(u64::from(y.0) * u64::from(x.1)))
                    .then(x.1.cmp(&y.1))
                    .then(y.2.cmp(&x.2))
            })
            .map(|t| t.2)
    };
    Some(Carrying {
        conversations: total,
        started_pct: round1(100.0 * f64::from(a.started_by_me()) / f64::from(total)),
        chase_you: pick(false),
        you_chase: pick(true),
        double_texts: a.double_texts,
    })
}

#[cfg(test)]
mod tests {
    use super::super::people_table;
    use super::super::testkit::*;
    use super::*;

    #[test]
    fn splits_conversations_and_measures_replies() {
        let mut b = Builder::new(2);
        // Convo 1 (I start): me, me (+30 s), them (+2 min), me (+1 min).
        b.dm(at(1, 5, 9, 0, 0), 0, true, "a")
            .dm(at(1, 5, 9, 0, 30), 0, true, "b")
            .dm(at(1, 5, 9, 2, 30), 0, false, "c")
            .dm(at(1, 5, 9, 3, 30), 0, true, "d");
        // Exactly 3 h later: same conversation, and a double text (I sent last).
        // Then another double text (+25 min).
        b.dm(at(1, 5, 12, 3, 30), 0, true, "e")
            .dm(at(1, 5, 12, 28, 30), 0, true, "f")
            .dm(at(1, 5, 12, 29, 30), 0, false, "g");
        // 3 h + 1 s later: new conversation, they start.
        b.dm(at(1, 5, 15, 29, 31), 0, false, "h");
        // Group messages are ignored.
        let g = b.group(&[0, 1], "g");
        b.gm(at(1, 5, 9, 1, 0), g, Some(1), "x");
        let ds = b.build();
        let a = analyze(&ds);
        assert_eq!(a.convos[&0], (2, 1));
        assert_eq!(a.their_replies[&0], vec![120, 60]);
        assert_eq!(a.my_replies, vec![60]);
        assert_eq!(a.double_texts, 2);
    }

    #[test]
    fn picks_fastest_and_slowest() {
        let mut b = Builder::new(4);
        for (p, delay) in [(0u32, 30u32), (1, 600), (2, 3000), (3, 5)] {
            let n = if p == 3 { 9 } else { 10 }; // person 3: too few pairs
            for d in 0..n {
                b.dm(at(2, 1 + d, 10, 0, 0), p, true, "q");
                b.dm(at(2, 1 + d, 10, delay / 60, delay % 60), p, false, "a");
            }
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let r = reply_speed(&analyze(&ds), &ids).unwrap();
        assert_eq!(
            r.fastest,
            PersonReply {
                person_id: ids.p(0),
                median_sec: 30
            }
        );
        assert_eq!(
            r.slowest,
            PersonReply {
                person_id: ids.p(2),
                median_sec: 3000
            }
        );
        assert_eq!(r.my_median_sec, None);
    }

    #[test]
    fn carrying_shares() {
        let mut b = Builder::new(3);
        // Person 0 starts 8 of 10; I start 9 of 10 with person 1; person 2: only 3 convos.
        for d in 0..10u32 {
            b.dm(at(3, 1 + d, 9, 0, 0), 0, d >= 8, "hi");
            b.dm(at(3, 1 + d, 9, 1, 0), 0, d < 8, "hey");
            b.dm(at(4, 1 + d, 9, 0, 0), 1, d < 9, "hi");
        }
        for d in 0..3 {
            b.dm(at(5, 1 + d, 9, 0, 0), 2, false, "hi");
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let c = carrying(&analyze(&ds), &ids).unwrap();
        assert_eq!(c.conversations, 23);
        assert_eq!(c.started_pct, round1(100.0 * 11.0 / 23.0));
        assert_eq!(c.chase_you, Some(ids.p(0)));
        assert_eq!(c.you_chase, Some(ids.p(1)));
    }
}
