//! Group chats: the output table and the Group Chat MVP.

use std::collections::HashMap;

use super::Ids;
use crate::norm::{ChatIdx, Dataset, PersonIdx};
use crate::stats::{GroupChat, GroupId, GroupMvp, MemberCount};

const MIN_GROUP_MSGS: u32 = 100;
/// Other members, not counting me (so ≥ 3 people in the chat).
const MIN_OTHER_MEMBERS: usize = 2;

fn message_counts(ds: &Dataset) -> HashMap<ChatIdx, u32> {
    let mut counts = HashMap::new();
    for m in ds.msgs.iter().filter(|m| m.is_group && m.is_message()) {
        *counts.entry(m.chat).or_default() += 1;
    }
    counts
}

/// Groups with at least one message, busiest first.
pub fn groups_table(ds: &Dataset, ids: &Ids) -> (Vec<GroupChat>, HashMap<ChatIdx, GroupId>) {
    let mut order: Vec<(ChatIdx, u32)> = message_counts(ds).into_iter().collect();
    order.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    let mut map = HashMap::new();
    let groups = order
        .into_iter()
        .enumerate()
        .map(|(i, (chat, _))| {
            let id = i as GroupId;
            map.insert(chat, id);
            let info = &ds.chats[chat as usize];
            GroupChat {
                id,
                name: info.name.clone(),
                member_ids: info.members.iter().filter_map(|&p| ids.person(p)).collect(),
            }
        })
        .collect();
    (groups, map)
}

pub fn group_mvp(
    ds: &Dataset,
    ids: &Ids,
    group_ids: &HashMap<ChatIdx, GroupId>,
) -> Option<GroupMvp> {
    let counts = message_counts(ds);
    let (&chat, &total) = counts
        .iter()
        .filter(|(c, n)| {
            **n >= MIN_GROUP_MSGS && ds.chats[**c as usize].members.len() >= MIN_OTHER_MEMBERS
        })
        .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0)))?;

    let mut per: HashMap<PersonIdx, u32> = ds.chats[chat as usize]
        .members
        .iter()
        .map(|&p| (p, 0))
        .collect();
    let mut mine = 0u32;
    for m in ds.msgs.iter().filter(|m| m.chat == chat && m.is_message()) {
        match (m.from_me, m.person) {
            (true, _) => mine += 1,
            (false, Some(p)) => *per.entry(p).or_default() += 1,
            _ => {}
        }
    }
    let mut ranked: Vec<(u32, u32)> = per
        .iter()
        .filter_map(|(&p, &n)| Some((n, ids.person(p)?)))
        .collect();
    // Most messages first; ties by lower id.
    ranked.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    let (mvp_n, mvp_id) = *ranked.first()?;
    // Quietest: a current member, fewest messages; ties by lower id.
    let members = &ds.chats[chat as usize].members;
    let (quiet_n, quiet_id) = ranked
        .iter()
        .filter(|(_, id)| members.iter().any(|&p| ids.person(p) == Some(*id)))
        .min_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)))
        .copied()?;
    // MVP vs silent legend needs an actual difference.
    if mvp_n == quiet_n {
        return None;
    }
    Some(GroupMvp {
        group_id: group_ids[&chat],
        total,
        mvp: MemberCount {
            person_id: mvp_id,
            count: mvp_n,
        },
        quietest: MemberCount {
            person_id: quiet_id,
            count: quiet_n,
        },
        me_rank: 1 + ranked.iter().filter(|(n, _)| *n > mine).count() as u32,
        me_count: mine,
        members: members.len() as u32 + 1,
    })
}

#[cfg(test)]
mod tests {
    use super::super::people_table;
    use super::super::testkit::*;
    use super::*;

    #[test]
    fn no_mvp_when_everyone_ties() {
        let mut b = Builder::new(3);
        let g = b.group(&[0, 1, 2], "Even");
        for i in 0..40u32 {
            let t = |s| at(1, 1 + i / 10, 10 + i % 10, s, 0);
            b.gm(t(0), g, Some(0), "x")
                .gm(t(1), g, Some(1), "x")
                .gm(t(2), g, Some(2), "x");
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let (_, gids) = groups_table(&ds, &ids);
        assert!(group_mvp(&ds, &ids, &gids).is_none());
    }

    #[test]
    fn mvp_lurker_and_rank() {
        let mut b = Builder::new(5);
        let small = b.group(&[0, 1], "small");
        let roomies = b.group(&[0, 1, 2, 3], "Roommates");
        for i in 0..60u32 {
            let t = |s| at(1, 1 + i / 10, 10 + i % 10, s, 0);
            b.gm(t(0), roomies, Some(0), "x")
                .gm(t(1), roomies, Some(0), "x")
                .gm(t(2), roomies, Some(1), "x")
                .gm(t(3), roomies, None, "x");
        }
        // Persons 2 and 3 never say a word. Person 4 left (not a member) but spoke once.
        b.gm(at(2, 1, 10, 0, 0), roomies, Some(4), "bye");
        for i in 0..150u32 {
            b.gm(at(3, 1 + i / 60, 10, i % 60, 0), small, Some(1), "x");
        }
        let ds = b.build();
        let (_, ids) = people_table(&ds);
        let (groups, gids) = groups_table(&ds, &ids);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].name.as_deref(), Some("Roommates"));
        assert_eq!(groups[0].member_ids.len(), 4);
        let g = group_mvp(&ds, &ids, &gids).unwrap();
        assert_eq!(g.group_id, 0);
        assert_eq!(g.total, 241);
        assert_eq!(
            g.mvp,
            MemberCount {
                person_id: ids.p(0),
                count: 120
            }
        );
        // Persons 2 and 3 are both silent; the tie goes to the lower id.
        let silent = ids.p(2).min(ids.p(3));
        assert_eq!(
            g.quietest,
            MemberCount {
                person_id: silent,
                count: 0
            }
        );
        assert_eq!((g.me_rank, g.me_count, g.members), (2, 60, 5));
    }
}
