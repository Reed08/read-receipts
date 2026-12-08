//! Stats that emit message text. Only called when `include_text` is on.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::text::{self, is_smash};
use super::{Ids, round1};
use crate::norm::{Dataset, PersonIdx};
use crate::stats::{PersonId, SignaturePhrase, Smash, WhoSaidIt};

const MIN_PHRASE_USES: u32 = 5;
const MIN_PHRASE_RATIO: f64 = 3.0;
const MAX_NGRAM: usize = 3;
const SMASHES: usize = 5;
const QUESTIONS: usize = 5;
const CHOICES: usize = 3;

fn lower_words(s: &str) -> Vec<String> {
    text::words(s).map(str::to_lowercase).collect()
}

/// The phrase (1–3 words) I use most out of proportion to everyone else,
/// per word written. Links are ignored; longer phrases win ties.
pub fn signature_phrase(ds: &Dataset) -> Option<SignaturePhrase> {
    let mut mine: HashMap<String, u32> = HashMap::new();
    let mut theirs: HashMap<String, u32> = HashMap::new();
    let (mut my_words, mut their_words) = (0u64, 0u64);
    for m in ds.msgs.iter().filter(|m| m.is_message()) {
        let w = lower_words(&text::without_urls(m.text()));
        let (map, total) = if m.from_me {
            (&mut mine, &mut my_words)
        } else {
            (&mut theirs, &mut their_words)
        };
        *total += w.len() as u64;
        for n in 1..=MAX_NGRAM {
            for g in w.windows(n) {
                *map.entry(g.join(" ")).or_default() += 1;
            }
        }
    }
    if my_words == 0 {
        return None;
    }
    let mut best: Option<(f64, usize, String, u32)> = None;
    for (phrase, &count) in &mine {
        if count < MIN_PHRASE_USES {
            continue;
        }
        let others = theirs.get(phrase).copied().unwrap_or(0);
        let ratio = (f64::from(count) / my_words as f64)
            / (f64::from(others + 1) / (their_words + 1) as f64);
        if ratio < MIN_PHRASE_RATIO {
            continue;
        }
        let n = phrase.split(' ').count();
        let better = best
            .as_ref()
            .is_none_or(|b| ratio > b.0 || ratio == b.0 && (n > b.1 || n == b.1 && *phrase < b.2));
        if better {
            best = Some((ratio, n, phrase.clone(), count));
        }
    }
    best.map(|(ratio, _, phrase, count)| SignaturePhrase {
        phrase,
        count,
        vs_others: round1(ratio),
    })
}

/// My longest distinct keyboard smashes.
pub fn smashes(ds: &Dataset) -> Option<Vec<Smash>> {
    let mut seen: HashSet<String> = HashSet::new();
    for m in ds.msgs.iter().filter(|m| m.from_me && m.is_message()) {
        for w in text::words(m.text()) {
            if is_smash(w) {
                seen.insert(w.to_ascii_lowercase());
            }
        }
    }
    let mut v: Vec<String> = seen.into_iter().collect();
    v.sort_by(|a, b| b.len().cmp(&a.len()).then(a.cmp(b)));
    v.truncate(SMASHES);
    (!v.is_empty()).then(|| {
        v.into_iter()
            .map(|text| Smash {
                length: text.len() as u32,
                text,
            })
            .collect()
    })
}

/// FNV-1a: a stable, dependency-free hash for deterministic "random" picks.
fn fnv(s: &str) -> u64 {
    s.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

fn quotable(t: &str) -> bool {
    let n = text::word_count(t);
    let mut digits = 0;
    let long_number = t.chars().any(|c| {
        digits = if c.is_ascii_digit() { digits + 1 } else { 0 };
        digits >= 4
    });
    (4..=12).contains(&n) && !t.contains("http") && !t.contains('@') && !long_number
}

/// Quiz: who sent this? Quotes come from the top people's 1:1 messages and
/// must have been sent by exactly one person.
pub fn who_said_it(ds: &Dataset, ids: &Ids) -> Option<Vec<WhoSaidIt>> {
    // Who sent each phrase (normalized), across every chat.
    let mut senders: HashMap<String, HashSet<Option<PersonIdx>>> = HashMap::new();
    let mut received: HashMap<PersonIdx, u32> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_message()) {
        let key = lower_words(m.text()).join(" ");
        senders
            .entry(key)
            .or_default()
            .insert((!m.from_me).then_some(m.person).flatten());
        if !m.from_me
            && !m.is_group
            && let Some(p) = m.person
        {
            *received.entry(p).or_default() += 1;
        }
    }
    let mut top: Vec<(u32, PersonId, PersonIdx)> = received
        .iter()
        .filter_map(|(&p, &n)| Some((n, ids.person(p)?, p)))
        .collect();
    top.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    top.truncate(5);
    if top.len() < CHOICES {
        return None;
    }

    // Each person's best candidate quote (smallest hash = a stable shuffle).
    let mut pick: BTreeMap<PersonId, (u64, String)> = BTreeMap::new();
    for m in ds
        .msgs
        .iter()
        .filter(|m| m.is_message() && !m.from_me && !m.is_group)
    {
        let Some(p) = m.person else { continue };
        let Some(&(_, id, _)) = top.iter().find(|t| t.2 == p) else {
            continue;
        };
        let t = m.text();
        if !quotable(t) {
            continue;
        }
        let key = lower_words(t).join(" ");
        if senders.get(&key).is_none_or(|s| s.len() != 1) {
            continue;
        }
        let h = fnv(t);
        let slot = pick.entry(id).or_insert((u64::MAX, String::new()));
        if h < slot.0 || h == slot.0 && t < slot.1.as_str() {
            *slot = (h, t.to_owned());
        }
    }
    let order: Vec<PersonId> = top.iter().map(|t| t.1).collect();
    let questions: Vec<WhoSaidIt> = order
        .iter()
        .enumerate()
        .filter_map(|(i, id)| {
            let (h, phrase) = pick.get(id)?;
            let mut choices: Vec<PersonId> =
                (0..CHOICES).map(|k| order[(i + k) % order.len()]).collect();
            choices.rotate_left((*h % CHOICES as u64) as usize);
            Some(WhoSaidIt {
                phrase: phrase.clone(),
                answer_id: *id,
                choices,
            })
        })
        .take(QUESTIONS)
        .collect();
    (!questions.is_empty()).then_some(questions)
}

#[cfg(test)]
mod tests {
    use super::super::people_table;
    use super::super::testkit::*;
    use super::*;

    #[test]
    fn finds_my_phrase() {
        let mut b = Builder::new(2);
        for i in 0..20u32 {
            let t = |s| at(1, 1 + i, 10, s, 0);
            b.dm(t(0), 0, true, "ok see you later")
                .dm(t(1), 0, false, "ok see you later")
                .dm(t(2), 1, false, "sounds good see you")
                .dm(
                    t(3),
                    1,
                    true,
                    if i < 8 {
                        "that's so real"
                    } else {
                        "sounds good"
                    },
                );
        }
        let s = signature_phrase(&b.build()).unwrap();
        assert_eq!(s.phrase, "that's so real");
        assert_eq!(s.count, 8);
        assert!(s.vs_others > 3.0);
    }

    #[test]
    fn collects_smashes() {
        let mut b = Builder::new(1);
        b.dm(at(1, 1, 1, 0, 0), 0, true, "ASDFGHJKL omg")
            .dm(at(1, 1, 1, 1, 0), 0, true, "asdfghjkl sdkjfhskdjfh")
            .dm(at(1, 1, 1, 2, 0), 0, false, "ajskdhfkajsdfkjh");
        let s = smashes(&b.build()).unwrap();
        let t: Vec<&str> = s.iter().map(|x| x.text.as_str()).collect();
        assert_eq!(t, vec!["sdkjfhskdjfh", "asdfghjkl"]);
        assert_eq!(s[0].length, 12);
    }

    #[test]
    fn quiz_uses_unique_quotes() {
        let mut b = Builder::new(4);
        for p in 0..4u32 {
            for d in 0..(10 - p) {
                b.dm(
                    at(2, 1 + d, 9, p, 0),
                    p,
                    false,
                    "shared line said by everyone here",
                );
            }
            b.dm(
                at(3, 1, 9, p, 0),
                p,
                false,
                &format!("only person {p} would ever say this"),
            );
            b.dm(at(3, 2, 9, p, 0), p, false, "short");
            b.dm(at(3, 3, 9, p, 0), p, false, "my code is 123456 ok thanks");
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let q = who_said_it(&ds, &ids).unwrap();
        assert_eq!(q.len(), 4);
        for item in &q {
            assert!(item.phrase.starts_with("only person"));
            assert_eq!(item.choices.len(), 3);
            assert!(item.choices.contains(&item.answer_id));
            let p = item
                .phrase
                .split(' ')
                .nth(2)
                .unwrap()
                .parse::<u32>()
                .unwrap();
            assert_eq!(item.answer_id, ids.p(p));
        }
        assert!(!quotable("see https://example.com now please"));
    }
}
