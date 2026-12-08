//! Contacts behind a trait. The real CNContactStore provider lives in the
//! `receipts-macos` crate; development and tests use [`FakeContacts`].

use std::fmt;
use std::path::Path;

use serde::Deserialize;

use crate::stats::ContactsStatus;

/// One contact card. Holds names and numbers, so `Debug` is redacted.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactCard {
    pub given_name: Option<String>,
    pub family_name: Option<String>,
    pub nickname: Option<String>,
    #[serde(default)]
    pub phones: Vec<String>,
    #[serde(default)]
    pub emails: Vec<String>,
}

impl ContactCard {
    /// `(display name, first name)`, or `None` when the card has no name.
    pub fn names(&self) -> Option<(String, Option<String>)> {
        let given = non_empty(self.given_name.as_deref());
        let family = non_empty(self.family_name.as_deref());
        let nick = non_empty(self.nickname.as_deref());
        let full = match (given, family) {
            (Some(g), Some(f)) => format!("{g} {f}"),
            (Some(g), None) => g.to_owned(),
            (None, Some(f)) => f.to_owned(),
            (None, None) => nick?.to_owned(),
        };
        let first = nick.or(given).map(str::to_owned);
        Some((full, first))
    }
}

fn non_empty(s: Option<&str>) -> Option<&str> {
    s.map(str::trim).filter(|s| !s.is_empty())
}

impl fmt::Debug for ContactCard {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ContactCard")
            .field("phones", &self.phones.len())
            .field("emails", &self.emails.len())
            .finish_non_exhaustive()
    }
}

#[derive(Debug, thiserror::Error)]
pub enum ContactsError {
    #[error("contacts access was not granted")]
    NotGranted,
    #[error("could not read contacts: {0}")]
    Read(String),
}

pub trait ContactsProvider: Send + Sync {
    fn status(&self) -> ContactsStatus;
    fn load(&self) -> Result<Vec<ContactCard>, ContactsError>;
}

/// No contacts at all (permission denied or skipped).
pub struct NoContacts;

impl ContactsProvider for NoContacts {
    fn status(&self) -> ContactsStatus {
        ContactsStatus::Denied
    }
    fn load(&self) -> Result<Vec<ContactCard>, ContactsError> {
        Ok(Vec::new())
    }
}

/// Cards from a JSON fixture (`fixtures/contacts.json`).
pub struct FakeContacts {
    cards: Vec<ContactCard>,
}

impl FakeContacts {
    pub fn new(cards: Vec<ContactCard>) -> Self {
        Self { cards }
    }

    pub fn from_json_file(path: &Path) -> Result<Self, ContactsError> {
        let bytes = std::fs::read(path).map_err(|e| ContactsError::Read(e.kind().to_string()))?;
        let cards =
            serde_json::from_slice(&bytes).map_err(|e| ContactsError::Read(e.to_string()))?;
        Ok(Self { cards })
    }
}

impl ContactsProvider for FakeContacts {
    fn status(&self) -> ContactsStatus {
        ContactsStatus::Granted
    }
    fn load(&self) -> Result<Vec<ContactCard>, ContactsError> {
        Ok(self.cards.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_names() {
        let mut c = ContactCard {
            given_name: Some("Avery".into()),
            family_name: Some("Quinn".into()),
            ..Default::default()
        };
        assert_eq!(
            c.names(),
            Some(("Avery Quinn".into(), Some("Avery".into())))
        );
        c.nickname = Some("Ave".into());
        assert_eq!(c.names(), Some(("Avery Quinn".into(), Some("Ave".into()))));
        let n = ContactCard {
            nickname: Some(" ".into()),
            ..Default::default()
        };
        assert_eq!(n.names(), None);
    }

    #[test]
    fn debug_is_redacted() {
        let c = ContactCard {
            given_name: Some("Secret".into()),
            phones: vec!["+12015550100".into()],
            ..Default::default()
        };
        let s = format!("{c:?}");
        assert!(!s.contains("Secret") && !s.contains("555"));
    }
}
