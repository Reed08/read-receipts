//! Contacts from the system address book via `CNContactStore`.
//!
//! Only release builds (or `IMW_ALLOW_REAL_DATA=1`) use this provider; debug
//! builds and tests use `FakeContacts`, so development never touches the
//! developer's real contacts. Nothing here logs names, numbers or emails.

#[cfg(target_os = "macos")]
mod mac {
    use std::cell::RefCell;
    use std::ptr::NonNull;
    use std::sync::mpsc;
    use std::time::Duration;

    use block2::{RcBlock, StackBlock};
    use objc2::AnyThread;
    use objc2::runtime::{Bool, ProtocolObject};
    use objc2_contacts::{
        CNAuthorizationStatus, CNContact, CNContactEmailAddressesKey, CNContactFamilyNameKey,
        CNContactFetchRequest, CNContactGivenNameKey, CNContactNicknameKey,
        CNContactPhoneNumbersKey, CNContactStore, CNEntityType, CNKeyDescriptor,
    };
    use objc2_foundation::{NSArray, NSError, NSString};
    use receipts_core::contacts::{ContactCard, ContactsError, ContactsProvider};
    use receipts_core::stats::ContactsStatus;

    /// The system Contacts store.
    pub struct MacContacts;

    fn status() -> ContactsStatus {
        // SAFETY: a thread-safe class method with a valid entity type.
        let s = unsafe { CNContactStore::authorizationStatusForEntityType(CNEntityType::Contacts) };
        match s {
            CNAuthorizationStatus::Authorized | CNAuthorizationStatus::Limited => {
                ContactsStatus::Granted
            }
            CNAuthorizationStatus::NotDetermined => ContactsStatus::NotDetermined,
            _ => ContactsStatus::Denied,
        }
    }

    /// Ask for access (shows the system prompt the first time). Blocks until
    /// the user answers or five minutes pass.
    pub fn request_access() -> ContactsStatus {
        if status() != ContactsStatus::NotDetermined {
            return status();
        }
        let (tx, rx) = mpsc::channel();
        let block = RcBlock::new(move |granted: Bool, _error: *mut NSError| {
            let _ = tx.send(granted.as_bool());
        });
        // SAFETY: the store is valid; the completion block is 'static and may
        // run on any queue (it only sends on a channel).
        unsafe {
            let store = CNContactStore::new();
            store.requestAccessForEntityType_completionHandler(CNEntityType::Contacts, &block);
        }
        match rx.recv_timeout(Duration::from_secs(300)) {
            Ok(true) => ContactsStatus::Granted,
            Ok(false) => ContactsStatus::Denied,
            Err(_) => status(),
        }
    }

    impl ContactsProvider for MacContacts {
        fn status(&self) -> ContactsStatus {
            status()
        }

        fn load(&self) -> Result<Vec<ContactCard>, ContactsError> {
            if status() != ContactsStatus::Granted {
                return Err(ContactsError::NotGranted);
            }
            let cards = RefCell::new(Vec::new());
            // SAFETY: standard CNContactStore enumeration. The key constants
            // are valid statics; the block only reads the properties we
            // asked for and is not retained beyond the call.
            let ok = unsafe {
                let keys: [&NSString; 5] = [
                    CNContactGivenNameKey,
                    CNContactFamilyNameKey,
                    CNContactNicknameKey,
                    CNContactPhoneNumbersKey,
                    CNContactEmailAddressesKey,
                ];
                let keys: Vec<&ProtocolObject<dyn CNKeyDescriptor>> =
                    keys.iter().map(|k| ProtocolObject::from_ref(*k)).collect();
                let keys = NSArray::from_slice(&keys);
                let request = CNContactFetchRequest::initWithKeysToFetch(
                    CNContactFetchRequest::alloc(),
                    &keys,
                );
                let block = StackBlock::new(|contact: NonNull<CNContact>, _stop: NonNull<Bool>| {
                    let c = contact.as_ref();
                    let text = |s: objc2::rc::Retained<NSString>| {
                        let s = s.to_string();
                        (!s.trim().is_empty()).then_some(s)
                    };
                    let phones = c
                        .phoneNumbers()
                        .iter()
                        .map(|lv| lv.value().stringValue().to_string())
                        .collect();
                    let emails = c
                        .emailAddresses()
                        .iter()
                        .map(|lv| lv.value().to_string())
                        .collect();
                    cards.borrow_mut().push(ContactCard {
                        given_name: text(c.givenName()),
                        family_name: text(c.familyName()),
                        nickname: text(c.nickname()),
                        phones,
                        emails,
                    });
                });
                let store = CNContactStore::new();
                let mut error = None;
                store.enumerateContactsWithFetchRequest_error_usingBlock(
                    &request,
                    Some(&mut error),
                    &block,
                )
            };
            if !ok {
                return Err(ContactsError::Read("enumeration failed".into()));
            }
            Ok(cards.into_inner())
        }
    }
}

#[cfg(target_os = "macos")]
pub use mac::{MacContacts, request_access};
