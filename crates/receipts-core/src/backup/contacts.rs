//! The phone's address book, from `AddressBook.sqlitedb`: one row per person in
//! `ABPerson`, their numbers and emails in `ABMultiValue`.

use crate::contacts::{ContactCard, ContactsError, ContactsProvider};
use crate::source::MemoryDb;
use crate::stats::ContactsStatus;

/// `ABMultiValue.property` values.
const PHONE: i64 = 3;
const EMAIL: i64 = 4;

/// Contacts read from a backup. Used instead of the Mac's Contacts, which
/// belong to whoever owns the Mac.
#[derive(Default)]
pub struct BackupContacts {
    cards: Vec<ContactCard>,
}

impl BackupContacts {
    /// `None` if the bytes aren't an address book we can read.
    pub(super) fn from_image(image: Vec<u8>) -> Option<Self> {
        let db = MemoryDb::open(image).ok()?;
        let cards = read_cards(&db).ok()?;
        Some(Self { cards })
    }

    pub fn len(&self) -> usize {
        self.cards.len()
    }

    pub fn is_empty(&self) -> bool {
        self.cards.is_empty()
    }
}

fn read_cards(db: &MemoryDb) -> rusqlite::Result<Vec<ContactCard>> {
    let mut stmt = db.prepare(
        "SELECT p.ROWID, p.First, p.Last, p.Nickname, v.property, v.value
         FROM ABPerson p JOIN ABMultiValue v ON v.record_id = p.ROWID
         WHERE v.property IN (?1, ?2) AND v.value IS NOT NULL
         ORDER BY p.ROWID, v.ROWID",
    )?;
    let mut rows = stmt.query([PHONE, EMAIL])?;
    let mut cards: Vec<ContactCard> = Vec::new();
    let mut current = None;
    while let Some(row) = rows.next()? {
        let person: i64 = row.get(0)?;
        if current != Some(person) {
            current = Some(person);
            cards.push(ContactCard {
                given_name: row.get(1)?,
                family_name: row.get(2)?,
                nickname: row.get(3)?,
                ..Default::default()
            });
        }
        // One oddly-typed value shouldn't lose the whole address book.
        let Ok(value) = row.get::<_, String>(5) else {
            continue;
        };
        if let Some(card) = cards.last_mut() {
            if row.get::<_, i64>(4)? == PHONE {
                card.phones.push(value);
            } else {
                card.emails.push(value);
            }
        }
    }
    Ok(cards)
}

impl ContactsProvider for BackupContacts {
    fn status(&self) -> ContactsStatus {
        ContactsStatus::Granted
    }
    fn load(&self) -> Result<Vec<ContactCard>, ContactsError> {
        Ok(self.cards.clone())
    }
}
