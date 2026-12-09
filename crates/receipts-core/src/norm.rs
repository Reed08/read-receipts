//! Our own normalized message model. The engine only ever sees these types,
//! never `imessage-database` ones, so it can be tested with hand-built vectors.

use std::collections::HashSet;
use std::fmt;

use chrono::NaiveDateTime;

/// Index into the people table built by [`crate::people`].
pub type PersonIdx = u32;
/// Deduplicated conversation index.
pub type ChatIdx = u32;

/// One counted message or one (net) tapback.
///
/// Holds message text in memory only. `Debug` is implemented by hand so the
/// text can never end up in a log line.
#[derive(Clone)]
pub struct NormMsg {
    /// Milliseconds since the Unix epoch (UTC). Used for ordering and gaps.
    pub utc_ms: i64,
    /// Wall-clock time in the chosen zone. Used for every day/hour bucket.
    pub local: NaiveDateTime,
    pub from_me: bool,
    /// Received: the sender. Sent in a 1:1 chat: the other person.
    /// Sent in a group: `None`.
    pub person: Option<PersonIdx>,
    pub chat: ChatIdx,
    pub is_group: bool,
    pub kind: MsgKind,
    /// Plain text, if any. Never logged.
    pub text: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MsgKind {
    /// A real message: text, attachment, or app balloon.
    Message { has_attachment: bool },
    /// A tapback that was still in place at the end of the data.
    Reaction(Reaction),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reaction {
    pub kind: ReactionKind,
    /// Whether the message reacted to was mine. `None` if the target is unknown.
    pub target_from_me: Option<bool>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum ReactionKind {
    Love,
    Like,
    Dislike,
    Laugh,
    Emphasize,
    Question,
    Emoji,
    Sticker,
}

impl NormMsg {
    pub fn is_message(&self) -> bool {
        matches!(self.kind, MsgKind::Message { .. })
    }

    pub fn reaction(&self) -> Option<Reaction> {
        match self.kind {
            MsgKind::Reaction(r) => Some(r),
            MsgKind::Message { .. } => None,
        }
    }

    pub fn text(&self) -> &str {
        self.text.as_deref().unwrap_or("")
    }
}

impl fmt::Debug for NormMsg {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("NormMsg")
            .field("utc_ms", &self.utc_ms)
            .field("local", &self.local)
            .field("from_me", &self.from_me)
            .field("person", &self.person)
            .field("chat", &self.chat)
            .field("is_group", &self.is_group)
            .field("kind", &self.kind)
            .field("text", &self.text.as_ref().map(|_| "<redacted>"))
            .finish()
    }
}

/// A person after handle merging and contact matching. Holds names and
/// handles, so `Debug` is redacted.
#[derive(Clone)]
pub struct PersonInfo {
    /// Normalized key of the person's first handle (E.164 or lowercase email).
    pub key: String,
    /// Every normalized key that maps to this person.
    pub keys: Vec<String>,
    pub display_name: String,
    pub first_name: Option<String>,
    pub matched_contact: bool,
}

impl fmt::Debug for PersonInfo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PersonInfo")
            .field("keys", &self.keys.len())
            .field("matched_contact", &self.matched_contact)
            .finish_non_exhaustive()
    }
}

/// A deduplicated conversation.
#[derive(Clone)]
pub struct ChatInfo {
    pub is_group: bool,
    /// Other participants (never includes me).
    pub members: Vec<PersonIdx>,
    /// Group display name, if the chat has one.
    pub name: Option<String>,
}

impl fmt::Debug for ChatInfo {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ChatInfo")
            .field("is_group", &self.is_group)
            .field("members", &self.members.len())
            .field("named", &self.name.is_some())
            .finish()
    }
}

/// Everything the engine needs.
#[derive(Clone, Debug, Default)]
pub struct Dataset {
    /// Sorted by `utc_ms`.
    pub msgs: Vec<NormMsg>,
    pub people: Vec<PersonInfo>,
    pub chats: Vec<ChatInfo>,
    /// People who are really me: I've texted my own number or email.
    pub me: HashSet<PersonIdx>,
}
