//! `src/lib/stats/types.ts` is generated from `stats.rs` by ts-rs. This test
//! fails when the committed file is stale; `pnpm gen:types` (which sets
//! `UPDATE_TYPES=1`) rewrites it.

use std::path::Path;

use receipts_core::stats::*;
use ts_rs::{Config, TS};

fn generate() -> String {
    let cfg = Config::new();
    let decls = [
        WrappedStats::decl(&cfg),
        Meta::decl(&cfg),
        Person::decl(&cfg),
        GroupChat::decl(&cfg),
        Totals::decl(&cfg),
        Typing::decl(&cfg),
        NovelRef::decl(&cfg),
        BusiestDay::decl(&cfg),
        TopPeople::decl(&cfg),
        RankedPerson::decl(&cfg),
        MonthlyRace::decl(&cfg),
        RaceEntry::decl(&cfg),
        GlowUp::decl(&cfg),
        Carrying::decl(&cfg),
        GroupMvp::decl(&cfg),
        MemberCount::decl(&cfg),
        LateNight::decl(&cfg),
        ReplySpeed::decl(&cfg),
        PersonReply::decl(&cfg),
        Laughs::decl(&cfg),
        LaughKind::decl(&cfg),
        EmojiStats::decl(&cfg),
        EmojiCount::decl(&cfg),
        Reactions::decl(&cfg),
        PersonRate::decl(&cfg),
        ArchetypeId::decl(&cfg),
        Personality::decl(&cfg),
        PersonalityEvidence::decl(&cfg),
        Streak::decl(&cfg),
        SignaturePhrase::decl(&cfg),
        Smash::decl(&cfg),
        WhoSaidIt::decl(&cfg),
        StatsOptions::decl(&cfg),
        Progress::decl(&cfg),
        AccessStatus::decl(&cfg),
        ContactsStatus::decl(&cfg),
        BackupEntry::decl(&cfg),
        BackupList::decl(&cfg),
        OpenedBackup::decl(&cfg),
    ];
    let mut out = String::from(
        "// Generated from crates/receipts-core/src/stats.rs by ts-rs. Do not edit.\n// Regenerate with `pnpm gen:types`.\n\n",
    );
    for d in decls {
        out.push_str("export ");
        out.push_str(&d);
        out.push_str("\n\n");
    }
    out.trim_end().to_owned() + "\n"
}

#[test]
fn types_ts_is_current() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/lib/stats/types.ts");
    let fresh = generate();
    if std::env::var_os("UPDATE_TYPES").is_some() {
        std::fs::write(&path, &fresh).unwrap();
    }
    let committed = std::fs::read_to_string(&path).unwrap_or_default();
    assert!(
        committed == fresh,
        "src/lib/stats/types.ts is stale: run `pnpm gen:types`"
    );
}
