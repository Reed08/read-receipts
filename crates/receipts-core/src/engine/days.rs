//! Calendar stats: the busiest day, the 3 AM club, the longest streak.

use std::collections::{BTreeSet, HashMap};

use chrono::{Datelike, NaiveDate, Timelike};

use super::{EngineContext, Ids, round1};
use crate::norm::{Dataset, PersonIdx};
use crate::stats::{BusiestDay, LateNight, Streak};

/// Late night = 00:00–04:59 local.
pub const LATE_END_HOUR: u32 = 5;
const MIN_LATE: u32 = 20;
const MIN_STREAK_DAYS: u32 = 7;
const MIN_BUSIEST: u32 = 10;

/// Pick the key with the highest count; ties go to the lowest output id.
fn top_person(counts: &HashMap<PersonIdx, u32>, ids: &Ids) -> Option<u32> {
    counts
        .iter()
        .filter_map(|(&p, &c)| ids.person(p).map(|id| (c, id)))
        .max_by(|a, b| a.0.cmp(&b.0).then(b.1.cmp(&a.1)))
        .map(|(_, id)| id)
}

pub fn busiest_day(ds: &Dataset, ctx: &EngineContext, ids: &Ids) -> Option<BusiestDay> {
    let mut daily = vec![0u32; ctx.days_in_year() as usize];
    for m in ds.msgs.iter().filter(|m| m.is_message()) {
        if let Some(slot) = daily.get_mut(m.local.ordinal0() as usize) {
            *slot += 1;
        }
    }
    let in_range = &daily[..ctx.days_in_range() as usize];
    let (best, &count) = in_range
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(&a.0)))?;
    let mut sorted: Vec<i64> = in_range.iter().map(|&c| i64::from(c)).collect();
    sorted.sort_unstable();
    let n = sorted.len();
    let median_day = if n % 2 == 1 {
        sorted[n / 2] as f64
    } else {
        (sorted[n / 2 - 1] + sorted[n / 2]) as f64 / 2.0
    };
    if count < MIN_BUSIEST || f64::from(count) < 3.0 * median_day {
        return None;
    }
    let date = ctx.range_start + chrono::Duration::days(best as i64);
    let mut who: HashMap<PersonIdx, u32> = HashMap::new();
    for m in ds
        .msgs
        .iter()
        .filter(|m| m.is_message() && m.local.date() == date)
    {
        if let Some(p) = m.person {
            *who.entry(p).or_default() += 1;
        }
    }
    Some(BusiestDay {
        date: date.to_string(),
        count,
        top_person_id: top_person(&who, ids),
        daily,
        median_day,
    })
}

pub fn late_night(ds: &Dataset, ids: &Ids) -> Option<LateNight> {
    let mut count = 0u32;
    let mut total = 0u32;
    let mut who: HashMap<PersonIdx, u32> = HashMap::new();
    let mut latest: Option<chrono::NaiveTime> = None;
    for m in ds.msgs.iter().filter(|m| m.is_message()) {
        total += 1;
        if m.local.hour() >= LATE_END_HOUR {
            continue;
        }
        count += 1;
        if let Some(p) = m.person {
            *who.entry(p).or_default() += 1;
        }
        if m.from_me {
            let t = m.local.time();
            latest = Some(latest.map_or(t, |l| l.max(t)));
        }
    }
    if count < MIN_LATE {
        return None;
    }
    Some(LateNight {
        count,
        pct: round1(100.0 * f64::from(count) / f64::from(total)),
        top_person_id: top_person(&who, ids),
        latest_local_time: latest.map(|t| t.format("%H:%M").to_string()),
    })
}

/// Longest run of consecutive days with messages both ways in a 1:1 chat.
pub fn streak(ds: &Dataset, ids: &Ids) -> Option<Streak> {
    let mut sent: HashMap<PersonIdx, BTreeSet<NaiveDate>> = HashMap::new();
    let mut recv: HashMap<PersonIdx, BTreeSet<NaiveDate>> = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_message() && !m.is_group) {
        let Some(p) = m.person else { continue };
        let map = if m.from_me { &mut sent } else { &mut recv };
        map.entry(p).or_default().insert(m.local.date());
    }
    // (days, start, person id): longest, then earliest, then lowest id.
    let mut best: Option<(u32, NaiveDate, u32)> = None;
    for (p, days) in &sent {
        let Some(theirs) = recv.get(p) else { continue };
        let Some(id) = ids.person(*p) else { continue };
        let both: Vec<NaiveDate> = days.intersection(theirs).copied().collect();
        let mut run_start = 0;
        for i in 0..both.len() {
            let breaks =
                i + 1 == both.len() || both[i + 1] != both[i].succ_opt().unwrap_or(both[i]);
            if breaks {
                let len = (i - run_start + 1) as u32;
                let cand = (len, both[run_start], id);
                let better = match best {
                    None => true,
                    Some((bl, bs, bid)) => {
                        len > bl || len == bl && (cand.1 < bs || cand.1 == bs && id < bid)
                    }
                };
                if better {
                    best = Some(cand);
                }
                run_start = i + 1;
            }
        }
    }
    let (days, start, person_id) = best.filter(|b| b.0 >= MIN_STREAK_DAYS)?;
    Some(Streak {
        person_id,
        days,
        start: start.to_string(),
        end: (start + chrono::Duration::days(i64::from(days) - 1)).to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::super::testkit::*;
    use super::super::{compute, people_table};
    use super::*;

    #[test]
    fn finds_the_spike() {
        let mut b = Builder::new(3);
        for d in 1..=28 {
            b.dm(at(2, d, 12, 0, 0), 0, false, "x");
        }
        for i in 0..30 {
            b.dm(at(7, 4, 13, i, 0), 1, i % 2 == 0, "x");
        }
        for i in 0..5 {
            b.dm(at(7, 4, 14, i, 0), 2, false, "x");
        }
        let ds = b.build();
        let s = compute(&ds, &ctx());
        let bd = s.busiest_day.unwrap();
        assert_eq!(bd.date, "2026-07-04");
        assert_eq!(bd.count, 35);
        assert_eq!(bd.daily.len(), 365);
        assert_eq!(bd.daily[184], 35);
        assert_eq!(bd.median_day, 0.0);
        // Person 1 has the most messages that day.
        let top = bd.top_person_id.unwrap();
        assert_eq!(s.people[top as usize].display_name, "Person 1");
    }

    #[test]
    fn hides_flat_years() {
        let mut b = Builder::new(1);
        let jan1 = at(1, 1, 6, 0, 0);
        for d in 0..365 {
            for h in 0..12 {
                b.dm(
                    jan1 + chrono::Duration::days(d) + chrono::Duration::hours(h),
                    0,
                    false,
                    "x",
                );
            }
        }
        // A day with 30 is busier, but not 3× the median of 12.
        for i in 0..18 {
            b.dm(at(5, 5, 20, i, 0), 0, false, "x");
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        assert!(busiest_day(&ds, &ctx(), &ids).is_none());
    }

    #[test]
    fn late_night_counts_and_latest() {
        let mut b = Builder::new(2);
        for d in 1..=15 {
            b.dm(at(3, d, 2, 10, 0), 0, false, "up?");
            b.dm(at(3, d, 2, 11, 0), 0, true, "yeah");
        }
        b.dm(at(3, 20, 4, 59, 30), 1, true, "late");
        b.dm(at(3, 20, 5, 0, 0), 1, true, "early");
        b.dm(at(3, 20, 23, 59, 0), 1, true, "not late");
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let l = late_night(&ds, &ids).unwrap();
        assert_eq!(l.count, 31);
        assert_eq!(l.pct, round1(100.0 * 31.0 / 33.0));
        assert_eq!(l.latest_local_time.as_deref(), Some("04:59"));
        assert_eq!(l.top_person_id, ids.person(0));
    }

    #[test]
    fn streak_needs_both_directions() {
        let mut b = Builder::new(2);
        // Person 0: 10 days both ways, then a gap, then 3 more.
        for d in 1..=10 {
            b.dm(at(5, d, 9, 0, 0), 0, true, "a")
                .dm(at(5, d, 9, 5, 0), 0, false, "b");
        }
        for d in 12..=14 {
            b.dm(at(5, d, 9, 0, 0), 0, true, "a")
                .dm(at(5, d, 9, 5, 0), 0, false, "b");
        }
        // Person 1: 20 days but only one way.
        for d in 1..=20 {
            b.dm(at(6, d, 9, 0, 0), 1, true, "hello?");
        }
        // Across a month boundary counts as consecutive.
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let s = streak(&ds, &ids).unwrap();
        assert_eq!(s.days, 10);
        assert_eq!(s.start, "2026-05-01");
        assert_eq!(s.end, "2026-05-10");
        assert_eq!(Some(s.person_id), ids.person(0));
    }
}
