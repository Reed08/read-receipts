//! Text helpers: words, graphemes, laughs, emoji, keyboard smashes.
//! All counting rules live here so they can be tested in one place.

use unicode_segmentation::UnicodeSegmentation;

/// U+FFFC marks where an inline attachment sits in the body text.
const OBJECT_REPLACEMENT: char = '\u{FFFC}';

/// Text with attachment placeholders removed and whitespace trimmed.
pub fn clean(text: &str) -> String {
    text.replace(OBJECT_REPLACEMENT, "").trim().to_owned()
}

pub fn has_visible_text(text: &str) -> bool {
    text.chars()
        .any(|c| c != OBJECT_REPLACEMENT && !c.is_whitespace())
}

/// The text with links removed (anything containing `://` or starting `www.`).
pub fn without_urls(text: &str) -> String {
    text.split_whitespace()
        .filter(|t| !t.contains("://") && !t.to_ascii_lowercase().starts_with("www."))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Unicode words (UAX #29). Emoji and punctuation are not words.
pub fn words(text: &str) -> impl Iterator<Item = &str> {
    text.unicode_words()
}

pub fn word_count(text: &str) -> u32 {
    words(text).count() as u32
}

/// User-perceived characters, ignoring attachment placeholders.
pub fn char_count(text: &str) -> u32 {
    text.graphemes(true)
        .filter(|g| !g.contains(OBJECT_REPLACEMENT))
        .count() as u32
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct LaughCounts {
    pub lol: u32,
    pub lmao: u32,
    pub haha: u32,
    pub crying: u32,
    pub skull: u32,
}

impl LaughCounts {
    pub fn add(&mut self, other: LaughCounts) {
        self.lol += other.lol;
        self.lmao += other.lmao;
        self.haha += other.haha;
        self.crying += other.crying;
        self.skull += other.skull;
    }

    pub fn total(&self) -> u32 {
        self.lol + self.lmao + self.haha + self.crying + self.skull
    }
}

/// Count laughs. Each matching word or emoji counts once.
/// - lol: `lol`, `lool`, `lolol`… · lmao: `lmao`, `lmfao`, `lmaooo`
/// - haha: only `h`/`a`, ≥ 4 letters, ≥ 2 `h`, no doubled `h` (`haha`, `ahah`, `hahaha`)
/// - crying: 😂 🤣 · skull: 💀
pub fn laughs(text: &str) -> LaughCounts {
    let mut c = LaughCounts::default();
    for w in words(text) {
        let w = w.to_lowercase();
        if is_lol(&w) {
            c.lol += 1;
        } else if is_lmao(&w) {
            c.lmao += 1;
        } else if is_haha(&w) {
            c.haha += 1;
        }
    }
    for ch in text.chars() {
        match ch {
            '\u{1F602}' | '\u{1F923}' => c.crying += 1,
            '\u{1F480}' => c.skull += 1,
            _ => {}
        }
    }
    c
}

fn is_lol(w: &str) -> bool {
    // l, then one or more of (o+ l)
    let b = w.as_bytes();
    if b.len() < 3 || b[0] != b'l' || *b.last().unwrap() != b'l' {
        return false;
    }
    let inner = &w[1..];
    let mut seen_o = false;
    for ch in inner.chars() {
        match ch {
            'o' => seen_o = true,
            'l' if seen_o => seen_o = false,
            _ => return false,
        }
    }
    true
}

fn is_lmao(w: &str) -> bool {
    let rest = w.strip_prefix("lmfao").or_else(|| w.strip_prefix("lmao"));
    rest.is_some_and(|r| r.chars().all(|c| c == 'o'))
}

fn is_haha(w: &str) -> bool {
    w.len() >= 4
        && w.chars().all(|c| c == 'h' || c == 'a')
        && w.chars().filter(|&c| c == 'h').count() >= 2
        && !w.contains("hh")
}

/// Emoji in the text, one entry per occurrence, with skin tones folded into
/// the base emoji and presentation selectors normalized.
pub fn emoji(text: &str) -> Vec<&'static str> {
    let mut out = Vec::new();
    for g in text.graphemes(true) {
        if g.is_ascii() {
            continue;
        }
        let found = emojis::get(g).or_else(|| emojis::get(&g.replace('\u{FE0F}', "")));
        if let Some(e) = found {
            let base = match e.skin_tone() {
                Some(_) => e.with_skin_tone(emojis::SkinTone::Default).unwrap_or(e),
                None => e,
            };
            out.push(base.as_str());
        }
    }
    out
}

/// A keyboard smash: ≥ 8 ASCII letters, ≤ 25 % vowels, ≥ 60 % home-row keys.
pub fn is_smash(word: &str) -> bool {
    let w = word.to_ascii_lowercase();
    let n = w.len();
    if n < 8 || !w.bytes().all(|b| b.is_ascii_lowercase()) {
        return false;
    }
    let vowels = w.bytes().filter(|b| b"aeiouy".contains(b)).count();
    let home = w.bytes().filter(|b| b"asdfghjkl".contains(b)).count();
    vowels * 4 <= n && home * 5 >= n * 3
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_words_and_chars() {
        assert_eq!(word_count("hey, what's up? 😂"), 3);
        assert_eq!(word_count(""), 0);
        assert_eq!(char_count("hi👍🏽"), 3);
        assert_eq!(char_count("\u{FFFC}ok"), 2);
        assert!(!has_visible_text(" \u{FFFC} "));
        assert!(has_visible_text("\u{FFFC}a"));
    }

    #[test]
    fn strips_links() {
        assert_eq!(
            without_urls("look https://example.com/a?b=c now www.Example.com"),
            "look now"
        );
    }

    #[test]
    fn classifies_laughs() {
        let c = laughs(
            "LOL lolol lool lmao LMFAO lmaooo haha hahaha ahah ha hah 😂🤣💀💀 hhaa lollipop",
        );
        assert_eq!(c.lol, 3);
        assert_eq!(c.lmao, 3);
        assert_eq!(c.haha, 3);
        assert_eq!(c.crying, 2);
        assert_eq!(c.skull, 2);
        assert_eq!(c.total(), 13);
        assert_eq!(laughs("lo l, aha, hello").total(), 0);
    }

    #[test]
    fn folds_skin_tones_and_selectors() {
        let e = emoji("👍🏽 👍 ❤️ ❤ 🇺🇸 👩‍👩‍👧 abc");
        assert_eq!(e[0], e[1]);
        assert_eq!(e[2], e[3]);
        assert_eq!(e[2], "❤️");
        assert_eq!(e.len(), 6);
        assert_eq!(e[4], "🇺🇸");
        assert_eq!(e[5], "👩‍👩‍👧");
    }

    #[test]
    fn detects_smashes() {
        for s in ["asdfghjkl", "ajskdhfkajsdf", "SDKJFHSKDJFH"] {
            assert!(is_smash(s), "{s}");
        }
        for s in [
            "tomorrow",
            "strengths",
            "hahahaha",
            "asdf",
            "asdf1234jkl",
            "everyone",
        ] {
            assert!(!is_smash(s), "{s}");
        }
    }
}
