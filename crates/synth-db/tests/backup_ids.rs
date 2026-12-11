//! A backup names each file with the SHA-1 of `domain-path`.

use sha1::{Digest, Sha1};
use synth_db::backup::*;

#[test]
fn file_ids_are_the_sha1_of_domain_and_path() {
    for (path, id) in [
        (MESSAGES_PATH, MESSAGES_ID),
        (ADDRESS_BOOK_PATH, ADDRESS_BOOK_ID),
    ] {
        let hash: String = Sha1::digest(format!("HomeDomain-{path}"))
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        assert_eq!(hash, id, "{path}");
    }
}
