//! Who you text: top 5, the monthly race, the glow up. 1:1 chats only.

use std::collections::HashMap;

use chrono::Datelike;

use super::{EngineContext, Ids, round1, round2};
use crate::norm::{Dataset, PersonIdx};
use crate::stats::{GlowUp, MonthlyRace, PersonId, RaceEntry, RankedPerson, TopPeople};

const MIN_TOP_MSGS: u32 = 20;
const RACERS: usize = 8;
const MIN_GLOW_MSGS: u32 = 50;
const MIN_GLOW_FACTOR: f64 = 3.0;

#[derive(Default, Clone, Copy)]
struct Counts {
    sent: u32,
    received: u32,
}

/// 1:1 message counts per person, ranked by total (ties: lower output id).
fn ranked(ds: &Dataset, ids: &Ids) -> Vec<(PersonId, Counts)> {
    let mut by: HashMap<PersonIdx, Counts> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_message() && !m.is_group) {
        let Some(p) = m.person else { continue };
        let c = by.entry(p).or_default();
        if m.from_me {
            c.sent += 1;
        } else {
            c.received += 1;
        }
    }
    let mut v: Vec<(PersonId, Counts)> = by
        .into_iter()
        .filter_map(|(p, c)| ids.person(p).map(|id| (id, c)))
        .collect();
    v.sort_by(|a, b| {
        (b.1.sent + b.1.received)
            .cmp(&(a.1.sent + a.1.received))
            .then(a.0.cmp(&b.0))
    });
    v
}

pub fn top_people(ds: &Dataset, ids: &Ids) -> Option<TopPeople> {
    let all = ranked(ds, ids);
    let qualified = all
        .iter()
        .take_while(|(_, c)| c.sent + c.received >= MIN_TOP_MSGS)
        .count();
    let n = match qualified {
        5.. => 5,
        3 | 4 => 3,
        _ => return None,
    };
    let ranked: Vec<RankedPerson> = all[..n]
        .iter()
        .map(|(id, c)| RankedPerson {
            person_id: *id,
            sent: c.sent,
            received: c.received,
            total: c.sent + c.received,
        })
        .collect();
    // Decoys: the next people down the list (not yet revealed), else #2/#3.
    let mut decoys: Vec<PersonId> = all[n..].iter().take(2).map(|(id, _)| *id).collect();
    for r in &ranked[1..] {
        if decoys.len() >= 2 {
            break;
        }
        decoys.push(r.person_id);
    }
    Some(TopPeople { ranked, decoys })
}

/// Per-person 1:1 messages per month (index 0 = January).
fn monthly(ds: &Dataset) -> HashMap<PersonIdx, [u32; 12]> {
    let mut out: HashMap<PersonIdx, [u32; 12]> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_message() && !m.is_group) {
        if let Some(p) = m.person {
            out.entry(p).or_insert([0; 12])[m.local.month0() as usize] += 1;
        }
    }
    out
}

pub fn monthly_race(ds: &Dataset, ctx: &EngineContext, ids: &Ids) -> Option<MonthlyRace> {
    let months = ctx.months_in_range() as usize;
    let racers: Vec<PersonId> = ranked(ds, ids).iter().take(RACERS).map(|r| r.0).collect();
    if racers.len() < 3 || months < 2 {
        return None;
    }
    let per_month = monthly(ds);
    let by_id: HashMap<PersonId, [u32; 12]> = per_month
        .into_iter()
        .filter_map(|(p, m)| ids.person(p).map(|id| (id, m)))
        .collect();
    let mut cumulative: HashMap<PersonId, u32> = HashMap::new();
    let months = (0..months)
        .map(|mi| {
            racers
                .iter()
                .map(|id| {
                    let c = cumulative.entry(*id).or_default();
                    *c += by_id.get(id).map_or(0, |m| m[mi]);
                    RaceEntry {
                        person_id: *id,
                        cumulative: *c,
                    }
                })
                .collect()
        })
        .collect();
    Some(MonthlyRace { months })
}

/// Rarely in the first half of the range, constantly in the last three months.
pub fn glow_up(ds: &Dataset, ctx: &EngineContext, ids: &Ids) -> Option<GlowUp> {
    let months = ctx.months_in_range() as usize;
    if months < 6 {
        return None;
    }
    let half = months / 2;
    let mut best: Option<(f64, PersonId, f64, f64, Vec<u32>)> = None;
    for (p, m) in monthly(ds) {
        let Some(id) = ids.person(p) else { continue };
        let m = &m[..months];
        let total: u32 = m.iter().sum();
        if total < MIN_GLOW_MSGS {
            continue;
        }
        let before = f64::from(m[..half].iter().sum::<u32>()) / half as f64;
        let after = f64::from(m[months - 3..].iter().sum::<u32>()) / 3.0;
        let factor = after / before.max(0.5);
        if factor < MIN_GLOW_FACTOR {
            continue;
        }
        let better = best
            .as_ref()
            .is_none_or(|b| factor > b.0 || factor == b.0 && id < b.1);
        if better {
            best = Some((factor, id, before, after, m.to_vec()));
        }
    }
    best.map(|(factor, person_id, before, after, monthly)| GlowUp {
        person_id,
        before: round2(before),
        after: round2(after),
        factor: round1(factor),
        monthly,
    })
}

#[cfg(test)]
mod tests {
    use super::super::people_table;
    use super::super::testkit::*;
    use super::*;

    fn burst(b: &mut Builder, month: u32, p: PersonIdx, n: u32) {
        for i in 0..n {
            b.dm(at(month, 1 + i % 28, 12, i / 28, 0), p, i % 2 == 0, "x");
        }
    }

    #[test]
    fn ranks_top_five_and_decoys() {
        let mut b = Builder::new(8);
        for (p, n) in [
            (0, 30),
            (1, 90),
            (2, 60),
            (3, 50),
            (4, 40),
            (5, 25),
            (6, 21),
            (7, 5),
        ] {
            burst(&mut b, 3, p, n);
        }
        // Group messages don't count toward the top 5.
        let g = b.group(&[0, 7], "g");
        for i in 0..200 {
            b.gm(at(4, 1, 1, i % 60, i / 60), g, Some(7), "x");
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let t = top_people(&ds, &ids).unwrap();
        let order: Vec<u32> = t.ranked.iter().map(|r| r.total).collect();
        assert_eq!(order, vec![90, 60, 50, 40, 30]);
        assert_eq!(t.ranked[0].sent, 45);
        assert_eq!(t.decoys, vec![ids.p(5), ids.p(6)]);
    }

    #[test]
    fn falls_back_to_top_three() {
        let mut b = Builder::new(4);
        for (p, n) in [(0, 30), (1, 25), (2, 20), (3, 19)] {
            burst(&mut b, 1, p, n);
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let t = top_people(&ds, &ids).unwrap();
        assert_eq!(t.ranked.len(), 3);
        assert_eq!(t.decoys, vec![ids.p(3), ids.p(1)]);
        let mut b = Builder::new(2);
        burst(&mut b, 1, 0, 30);
        burst(&mut b, 1, 1, 30);
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        assert!(top_people(&ds, &ids).is_none());
    }

    #[test]
    fn race_is_cumulative() {
        let mut b = Builder::new(3);
        burst(&mut b, 1, 0, 10);
        burst(&mut b, 3, 0, 5);
        burst(&mut b, 2, 1, 4);
        burst(&mut b, 12, 2, 20);
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let r = monthly_race(&ds, &ctx(), &ids).unwrap();
        assert_eq!(r.months.len(), 12);
        let p0 = |m: usize| {
            r.months[m]
                .iter()
                .find(|e| e.person_id == ids.p(0))
                .unwrap()
                .cumulative
        };
        assert_eq!((p0(0), p0(1), p0(2), p0(11)), (10, 10, 15, 15));
    }

    #[test]
    fn finds_the_glow_up() {
        let mut b = Builder::new(3);
        burst(&mut b, 2, 0, 2);
        for m in 10..=12 {
            burst(&mut b, m, 0, 40);
        }
        // Steady person: no glow up.
        for m in 1..=12 {
            burst(&mut b, m, 1, 30);
        }
        // Grows, but from a high base.
        for m in 1..=6 {
            burst(&mut b, m, 2, 10);
        }
        for m in 10..=12 {
            burst(&mut b, m, 2, 25);
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let g = glow_up(&ds, &ctx(), &ids).unwrap();
        assert_eq!(g.person_id, ids.p(0));
        assert_eq!(g.before, round2(2.0 / 6.0));
        assert_eq!(g.after, 40.0);
        assert_eq!(g.factor, 80.0);
        assert_eq!(g.monthly[9], 40);
    }
}
