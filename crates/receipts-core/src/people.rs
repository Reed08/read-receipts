//! Handle normalization, filtering of short codes and businesses, and merging
//! handles into people (handle groups → normalized keys → contact cards).

use std::collections::{BTreeMap, HashMap};

use imessage_database::tables::handle::{Handle, HandleGroups};
use phonenumber::metadata::DATABASE;
use phonenumber::{Mode, country};

use crate::contacts::ContactCard;
use crate::norm::{PersonIdx, PersonInfo};

/// What a raw handle id turned out to be.
#[derive(Clone, PartialEq, Eq)]
pub enum HandleKind {
    /// E.164 (`+12015550142`) when the country is known; otherwise the bare
    /// digits as written (`13800138000`), never a guessed country code.
    Phone(String),
    /// Lowercased, trimmed.
    Email(String),
    /// ≤ 6 digits: 2FA codes, alerts. Excluded.
    ShortCode,
    /// Business chat or no-reply sender. Excluded.
    Business,
    /// Anything else, lowercased.
    Other(String),
}

impl HandleKind {
    pub fn key(&self) -> Option<&str> {
        match self {
            HandleKind::Phone(k) | HandleKind::Email(k) | HandleKind::Other(k) => Some(k),
            HandleKind::ShortCode | HandleKind::Business => None,
        }
    }
}

const NO_REPLY_LOCAL_PARTS: [&str; 9] = [
    "noreply",
    "no-reply",
    "donotreply",
    "do-not-reply",
    "alerts",
    "alert",
    "notifications",
    "notification",
    "verify",
];

pub fn parse_region(region: &str) -> Option<country::Id> {
    region.trim().to_ascii_uppercase().parse().ok()
}

/// The ISO 3166 region in a locale tag: the first subtag after the language
/// that is two letters (`en-US` → `US`, `zh-Hans-CN` → `CN`,
/// `sr_Latn_RS.UTF-8` → `RS`). `None` for `en`, or for numeric regions like
/// `es-419`, which don't identify a phone numbering plan.
pub fn region_from_locale(locale: &str) -> Option<String> {
    let tag = locale.split(['.', '@']).next()?;
    tag.split(['-', '_'])
        .skip(1)
        .find(|t| t.len() == 2 && t.chars().all(|c| c.is_ascii_alphabetic()))
        .map(str::to_ascii_uppercase)
}

/// The region of a number written with its country code (`+44 …` → `GB`;
/// the main one where several share a code). `None` without a `+`.
pub fn region_of_number(number: &str) -> Option<String> {
    let number = number.trim();
    if !number.starts_with('+') {
        return None;
    }
    let parsed = phonenumber::parse(None, number).ok()?;
    let country = parsed.country();
    let region = match country.id() {
        Some(id) => id.as_ref().to_owned(),
        // The digits don't fit any one region's pattern.
        None => (*DATABASE.region(&country.code())?.first()?).to_owned(),
    };
    // Some codes aren't a country (`001`).
    parse_region(&region).map(|_| region)
}

/// Normalize a raw handle id from the `handle` table.
pub fn normalize_handle(raw: &str, region: Option<country::Id>) -> HandleKind {
    let id = raw.trim();
    let lower = id.to_lowercase();
    if lower.starts_with("urn:biz:") {
        return HandleKind::Business;
    }
    if let Some((local, _domain)) = lower.split_once('@') {
        if NO_REPLY_LOCAL_PARTS.contains(&local) {
            return HandleKind::Business;
        }
        return HandleKind::Email(lower);
    }
    let digits: String = id.chars().filter(char::is_ascii_digit).collect();
    let phoneish = id
        .chars()
        .all(|c| c.is_ascii_digit() || " +-().".contains(c));
    if phoneish && !digits.is_empty() {
        if digits.len() <= 6 {
            return HandleKind::ShortCode;
        }
        if let Ok(n) = phonenumber::parse(region, id) {
            return HandleKind::Phone(n.format().mode(Mode::E164).to_string());
        }
        // Unparseable: keep a "+" only if the number was written with one.
        let international = id.trim_start().starts_with('+');
        return HandleKind::Phone(if international {
            format!("+{digits}")
        } else {
            digits
        });
    }
    HandleKind::Other(lower)
}

/// A readable form of a normalized key: national format for numbers in the
/// user's region, international otherwise.
pub fn pretty_key(key: &str, region: Option<country::Id>) -> String {
    if key.starts_with('+')
        && let Ok(n) = phonenumber::parse(None, key)
    {
        let same_region = region.is_some() && n.country().id() == region;
        let mode = if same_region {
            Mode::National
        } else {
            Mode::International
        };
        return n.format().mode(mode).to_string();
    }
    key.to_owned()
}

/// Up to two initials from a display name; `#` when there are no letters.
pub fn initials(name: &str) -> String {
    let letters: Vec<char> = name
        .split_whitespace()
        .filter_map(|w| w.chars().find(|c| c.is_alphabetic()))
        .collect();
    match letters.as_slice() {
        [] => "#".to_owned(),
        [one] => one.to_uppercase().collect(),
        [first, .., last] => first.to_uppercase().chain(last.to_uppercase()).collect(),
    }
}

/// Result of [`resolve_people`].
pub struct Resolution {
    pub people: Vec<PersonInfo>,
    /// Handle row id → person. Excluded handles are absent.
    pub handle_person: HashMap<i32, PersonIdx>,
    /// Handle row id → merged group id, for `ChatToHandle::dedupe`.
    pub handle_groups: HashMap<i32, i32>,
    /// Handles that are short codes or businesses.
    pub excluded_handles: Vec<i32>,
}

/// Merge handles into people:
/// 1. `HandleGroups` (same raw id or `person_centric_id`);
/// 2. same normalized key (`+1 201…` and `(201) …` are one person);
/// 3. every handle on one contact card is one person.
pub fn resolve_people(
    handles: &[Handle],
    cards: &[ContactCard],
    region: Option<country::Id>,
) -> Resolution {
    let mut groups = HandleGroups::from_rows(handles);
    let kinds: Vec<HandleKind> = handles
        .iter()
        .map(|h| normalize_handle(&h.id, region))
        .collect();

    // Contact lookup: normalized key → card index.
    let mut card_of_key: HashMap<String, usize> = HashMap::new();
    for (i, card) in cards.iter().enumerate() {
        for raw in card.phones.iter().chain(card.emails.iter()) {
            if let Some(k) = normalize_handle(raw, region).key() {
                card_of_key.entry(k.to_owned()).or_insert(i);
            }
        }
    }

    // Union handles sharing a key or a card.
    let mut first_by_key: HashMap<&str, i32> = HashMap::new();
    let mut first_by_card: HashMap<usize, i32> = HashMap::new();
    for (h, kind) in handles.iter().zip(&kinds) {
        let Some(key) = kind.key() else { continue };
        let first = *first_by_key.entry(key).or_insert(h.rowid);
        groups.union(h.rowid, first);
        if let Some(&card) = card_of_key.get(key) {
            let first = *first_by_card.entry(card).or_insert(h.rowid);
            groups.union(h.rowid, first);
        }
    }
    let handle_groups = groups.finalize();

    // Collect keys per group (sorted for determinism).
    let mut keys_by_group: BTreeMap<i32, Vec<(i32, String)>> = BTreeMap::new();
    let mut excluded_handles = Vec::new();
    for (h, kind) in handles.iter().zip(&kinds) {
        match kind.key() {
            Some(k) => {
                let g = handle_groups[&h.rowid];
                keys_by_group
                    .entry(g)
                    .or_default()
                    .push((h.rowid, k.to_owned()));
            }
            None => excluded_handles.push(h.rowid),
        }
    }

    let mut people = Vec::with_capacity(keys_by_group.len());
    let mut handle_person = HashMap::new();
    for entries in keys_by_group.into_values() {
        let idx = people.len() as PersonIdx;
        let mut keys: Vec<String> = entries.iter().map(|(_, k)| k.clone()).collect();
        // Phones first, then emails, then the rest; alphabetical within each.
        keys.sort_by_key(|k| (!k.starts_with('+'), !k.contains('@'), k.clone()));
        keys.dedup();
        let card = keys
            .iter()
            .find_map(|k| card_of_key.get(k))
            .map(|&i| &cards[i]);
        let key = keys[0].clone();
        let (display_name, first_name) = match card.and_then(ContactCard::names) {
            Some((full, first)) => (full, first),
            None => (pretty_key(&key, region), None),
        };
        people.push(PersonInfo {
            key,
            keys,
            display_name,
            first_name,
            matched_contact: card.is_some(),
        });
        for (rowid, _) in entries {
            handle_person.insert(rowid, idx);
        }
    }

    Resolution {
        people,
        handle_person,
        handle_groups,
        excluded_handles,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_number_with_its_country_code_names_a_region() {
        let region = |n| region_of_number(n);
        assert_eq!(region("+1 (201) 555-0100").as_deref(), Some("US"));
        assert_eq!(region("+44 7700 900000").as_deref(), Some("GB"));
        assert_eq!(region(" +61 491 570 156 ").as_deref(), Some("AU"));
        // Without a "+" there's no telling, and junk names nothing.
        assert_eq!(region("07700 900000"), None);
        assert_eq!(region("+"), None);
        assert_eq!(region(""), None);
        assert_eq!(region("+999 12345678"), None);
    }

    fn us() -> Option<country::Id> {
        parse_region("us")
    }

    fn handle(rowid: i32, id: &str) -> Handle {
        Handle {
            rowid,
            id: id.to_owned(),
            person_centric_id: None,
        }
    }

    #[test]
    fn normalizes_handles() {
        let p = |s| normalize_handle(s, us());
        assert!(matches!(p("+12015550142"), HandleKind::Phone(k) if k == "+12015550142"));
        assert!(matches!(p("(201) 555-0142"), HandleKind::Phone(k) if k == "+12015550142"));
        assert!(matches!(p("2015550142"), HandleKind::Phone(k) if k == "+12015550142"));
        assert!(
            matches!(p(" Jordan@Example.com "), HandleKind::Email(k) if k == "jordan@example.com")
        );
        assert!(matches!(p("262966"), HandleKind::ShortCode));
        assert!(matches!(p("72975"), HandleKind::ShortCode));
        assert!(matches!(p("urn:biz:1234-abcd"), HandleKind::Business));
        assert!(matches!(
            p("no-reply@shop.example.com"),
            HandleKind::Business
        ));
        assert!(matches!(p("+442071838750"), HandleKind::Phone(k) if k == "+442071838750"));
    }

    #[test]
    fn reads_regions_from_locales() {
        assert_eq!(region_from_locale("en-US").as_deref(), Some("US"));
        assert_eq!(region_from_locale("en_GB.UTF-8").as_deref(), Some("GB"));
        assert_eq!(region_from_locale("zh-Hans-CN").as_deref(), Some("CN"));
        assert_eq!(region_from_locale("sr_Latn_RS").as_deref(), Some("RS"));
        assert_eq!(region_from_locale("de-de").as_deref(), Some("DE"));
        assert_eq!(region_from_locale("en"), None);
        assert_eq!(region_from_locale("es-419"), None);
        assert!(parse_region(&region_from_locale("zh-Hans-CN").unwrap()).is_some());
    }

    #[test]
    fn never_invents_a_country_code() {
        // No region: a national number stays bare instead of becoming "+1…".
        let k = normalize_handle("13800138000", None);
        assert!(matches!(&k, HandleKind::Phone(d) if d == "13800138000"));
        assert_eq!(pretty_key(k.key().unwrap(), None), "13800138000");
        // With the right region it merges with the international form.
        let cn = parse_region("CN");
        let a = normalize_handle("13800138000", cn);
        let b = normalize_handle("+86 138 0013 8000", None);
        assert_eq!(a.key(), b.key());
        assert_eq!(a.key(), Some("+8613800138000"));
    }

    #[test]
    fn pretty_prints_keys() {
        assert_eq!(pretty_key("+12015550142", us()), "(201) 555-0142");
        assert_eq!(pretty_key("+442071838750", us()), "+44 20 7183 8750");
        assert_eq!(pretty_key("a@example.com", us()), "a@example.com");
    }

    #[test]
    fn makes_initials() {
        assert_eq!(initials("Avery Quinn"), "AQ");
        assert_eq!(initials("Mary Ann de la Cruz"), "MC");
        assert_eq!(initials("sam"), "S");
        assert_eq!(initials("(201) 555-0142"), "#");
    }

    #[test]
    fn merges_formats_and_contacts() {
        let handles = [
            handle(1, "+12015550142"),
            handle(2, "2015550142"),
            handle(3, "jordan.blake@example.com"),
            handle(4, "+12015550150"),
            handle(5, "262966"),
            handle(6, "+12015550142"),
        ];
        // Without contacts: the two phone formats merge, the email does not.
        let r = resolve_people(&handles, &[], us());
        assert_eq!(r.people.len(), 3);
        assert_eq!(r.handle_person[&1], r.handle_person[&2]);
        assert_eq!(r.handle_person[&1], r.handle_person[&6]);
        assert_ne!(r.handle_person[&1], r.handle_person[&3]);
        assert_eq!(r.excluded_handles, vec![5]);
        assert!(!r.handle_person.contains_key(&5));

        // With a card listing the phone and the email: one person.
        let card = ContactCard {
            given_name: Some("Jordan".into()),
            family_name: Some("Blake".into()),
            nickname: None,
            phones: vec!["(201) 555-0142".into()],
            emails: vec!["Jordan.Blake@example.com".into()],
        };
        let r = resolve_people(&handles, &[card], us());
        assert_eq!(r.people.len(), 2);
        let jordan = &r.people[r.handle_person[&3] as usize];
        assert_eq!(r.handle_person[&1], r.handle_person[&3]);
        assert_eq!(jordan.display_name, "Jordan Blake");
        assert_eq!(jordan.first_name.as_deref(), Some("Jordan"));
        assert_eq!(jordan.key, "+12015550142");
        assert_eq!(jordan.keys.len(), 2);
        assert!(jordan.matched_contact);
        // The dedupe map groups all of Jordan's handles too.
        assert_eq!(r.handle_groups[&1], r.handle_groups[&3]);
    }
}
