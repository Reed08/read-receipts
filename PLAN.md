# PLAN.md: Read Receipts

**Read Receipts** is a macOS app that turns a year of iMessages into an animated, shareable, Stories-style recap. It runs 100% locally and is GPL-3.0-or-later.
This file is the single source of truth: a fresh session should be able to continue from here alone. **Update the Status and Decision log sections as you go.**

---

## 0. Status

| Milestone | State |
|---|---|
| 1. Plan, risks, slide list, PLAN.md, CLAUDE.md | ✅ done (2026-12-08) |
| 2. Scaffold, synthetic DB, stats engine + tests | ✅ done (2026-12-08, merged to `main`) |
| 3. One polished slide + MP4 export (template) | ✅ done (2026-12-09, merged to `main`). The look is approved; the live-audio redesign passed two reviews. Manual checks still open for the user: see §10 |
| 4. Remaining slides + navigation | ✅ done (2026-12-09, merged to `main`). Look, copy and audio checks done by the user; reviewed + `/simplify` |
| 5. Onboarding, privacy options, release polish | ✅ done (2026-12-09, merged to `main`). Two code reviews fixed; the user's security audit passed; the by-ear music and app checks done. CI green on `main` |
| 6. Custom export (presets + pick slides) | ✅ done (2026-12-09, merged to `main`). Reviewed and findings fixed; the user approved the Export screen and played the full-show and custom exports |
| 7. People count ("texted N people") | ✅ done (2026-12-09, merged to `main`). Reviewed and findings fixed; self-chats are ignored; the user approved the two slides |
| 8. Project website (`readreceipts.reed920.xyz`) | ✅ done (2026-12-09, merged to `main`). The user approved the look; reviewed and findings fixed. Custom domain set up, HTTPS enforced |
| Release v0.1.0 | ✅ **published 2026-12-10** (unsigned): https://github.com/Reed08/read-receipts/releases/tag/v0.1.0. The site switched to the download automatically; the `rc` release and tag are deleted |
| 9. Wrap an iPhone backup | ✅ done (2026-12-11, merged to `main`, not yet released). Code and security reviews done and findings fixed; the user tested it and reports it working. **v0.2.0 is not released yet** (§10) |
| 10. Replay other years (smoother flow) | ✅ done (2026-12-11, merged to `main`, not yet released). Screens approved by the user; `/code-review high` (6 findings, fixed) and `/security-review` (no findings) done |
| Signing (Developer ID + notarization) | 🔧 set up 2026-12-11 on `signing-v0.2.0`: the user's Developer ID certificate and the six secrets are in GitHub; the workflow also notarizes the DMG; the site drops "Open Anyway" once 0.2.0 is the latest release. **Not yet proven:** the first signed build is the `v0.2.0-rc.1` dry run |

### Decisions
- ~~D1: Name~~ **Decided 2026-12-08: "Read Receipts".** "iMessage" (Apple) and "Wrapped" (Spotify) are trademarks, so neither goes in the product name. They may appear only as plain description, e.g. "your year in iMessages", plus a non-affiliation disclaimer in the README. Use these identifiers everywhere:

  | Thing | Value |
  |---|---|
  | Display / window / `productName` | `Read Receipts` |
  | Bundle identifier (`tauri.conf.json` `identifier`) | `xyz.reed920.readreceipts` (changed 2026-12-09 from `io.github.reed08.readreceipts`, before any release, to match the domain). Don't change it after the first release: FDA and Contacts grants are tied to it. |
  | npm package name | `read-receipts` |
  | Tauri app crate (`src-tauri`) | `read-receipts` (lib `read_receipts_lib`) |
  | Library crates | `receipts-core`, `receipts-macos`, `synth-db` |
  | Env vars | keep the `IMW_` prefix (`IMW_DB_PATH`, `IMW_ALLOW_REAL_DATA`). It's internal only, and CLAUDE.md refers to it. |
  | GitHub repo | `Reed08/read-receipts` (renamed 2026-12-08; `origin` is `git@github.com:Reed08/read-receipts.git`). The README and release links use `read-receipts`. |
  | Tagline | "Your year in texts, wrapped up." (Generic wording; no Spotify branding.) |
- ~~D2: Animation library~~ **Decided 2026-12-08: no animation library.** GSAP's proprietary license very likely conflicts with GPL-3.0. Every slide already has to be a pure function of `t` for export, so a small in-house timeline (`src/lib/engine/timeline.ts`, see §5) fits better than a library with its own clock. The user delegated stack choices.

---

## 1. Product summary

1. **Onboarding:** welcome → Full Disk Access guide → Contacts permission (optional) → pick a year (defaults to the current year) and privacy options.
2. **Crunching:** the Rust engine reads chat.db read-only and returns one typed `WrappedStats` object, with progress events along the way.
3. **The Show:** 13–15 full-screen 9:16 slides. Tap or arrow keys to navigate, hold to pause. Slides with too little data hide themselves.
4. **Bonus Round** (opt-in after the finale): text-based slides and the interactive game.
5. **Share:** MP4 (1080×1920, rendered frame by frame): the ≤ 60 s highlight by default, or the full show or a custom pick of slides; a PNG of any slide (Summary Card by default); names-redaction choice.
6. **Demo mode:** the whole experience runs on bundled fake data, with no permissions needed.
7. **iPhone backup mode** (M9): wrap an iPhone from a local Finder backup on any Mac, unencrypted or encrypted.
8. **Replay** (M10, planned): switch years from Home with the same choices; permission screens only when needed; Back on every screen before the show.

---

## 2. Architecture

```
repo/
├─ Cargo.toml                 # cargo workspace: crates/*, src-tauri
├─ package.json               # pnpm; scripts below
├─ crates/
│  ├─ receipts-core/             # PURE Rust lib, no Tauri. Source → normalize → engine → WrappedStats
│  │  ├─ src/source/          #   imessage-database adapter → Vec<NormMsg> (only place that queries a Messages db)
│  │  ├─ src/backup/          #   iPhone backups → an in-memory Db + the phone's contacts (list, decrypt, open)
│  │  ├─ src/contacts/        #   ContactsProvider trait + FakeContacts (fixture JSON) + matching/normalization
│  │  ├─ src/engine/          #   one module per stat family, pure fns over &[NormMsg]
│  │  └─ src/stats.rs         #   WrappedStats (serde + ts-rs derive → src/lib/stats/types.ts)
│  ├─ receipts-macos/            # CNContactStore via objc2-contacts (behind the ContactsProvider trait). macOS-only.
│  └─ synth-db/               # bin: generates fixtures/synthetic.db + fixtures/expected.json + fixtures/contacts.json
├─ src-tauri/                 # thin shell: commands, capabilities, Info.plist strings, CSP
├─ src/                       # Svelte 5 SPA (plain Vite, no SvelteKit)
│  ├─ lib/stats/              # generated types.ts, privacy.ts (applyPrivacy), demo loader
│  ├─ lib/engine/             # Stage (Pixi app), Player (live clock), Exporter (frame loop + Mediabunny), audio
│  ├─ lib/slides/<slide-id>/  # one folder per slide: index.ts (definition) + assets
│  ├─ lib/slides/registry.ts  # ordered list: main show, bonus, highlight
│  └─ screens/                # Onboarding, Crunching, Show, End, Export (Svelte)
└─ fixtures/                  # demo-stats.json (committed), synthetic.db + expected.json (generated, gitignored)
```

### Data flow
`chat.db` → `source::load(year, tz)` → `Vec<NormMsg>` → `engine::compute(&msgs, &people, &opts)` → `WrappedStats` → JSON over Tauri IPC → `applyPrivacy(stats, opts)` in TS → slides.
- **The front end reads only `WrappedStats`.** Slides never call Tauri commands.
- `NormMsg` is our own struct (timestamp in local time, `from_me`, `person_id`, `chat_id`, `is_group`, kind, text (only kept in memory), reaction info). The engine never sees imessage-database types, so it's trivially unit-testable with hand-built vectors.
- People live in one `people` table in the stats object; everything else refers to people by id. **Redacting names means rewriting one table.** Group chat names live in the same kind of table.

### Tauri commands (the entire IPC surface)
- `access_status() -> {fullDiskAccess, contacts: granted|denied|notDetermined}`
- `request_contacts() -> status`
- `available_years() -> [i32]`
- `compute_stats(opts: StatsOptions, source: 'mac' | {backup: id}, progress: Channel<Progress>) -> WrappedStats`
- `list_backups() -> {needsAccess, backups: BackupEntry[], usingFixture}`, `pick_backup_folder() -> BackupEntry | null` (native dialog), `open_backup(id, password?) -> {years, encrypted}`, `close_backup()`. The front end refers to backups by id, never by path.
- `save_file(bytes, suggestedName)` via the dialog + fs plugins (scoped to the user-chosen path)
- `open_privacy_settings(pane)` opens the Full Disk Access or Contacts pane of System Settings (`x-apple.systempreferences:…`, a local URL scheme, not network; `pane` is a fixed enum, never a URL)
- `relaunch()` (process plugin), needed after FDA is granted

`StatsOptions { year, tz (IANA, default system via iana-time-zone), include_text: bool (default false), excluded_people: [PersonKey] }`

### Safety rails (enforced in code, not just in docs)
- **Data path guard:** in debug builds, `source` refuses `~/Library/Messages/*` unless `IMW_ALLOW_REAL_DATA=1` (which Claude never sets), checking the path as given and with symlinks resolved. (A hard link can't be detected without stat-ing the real folder, which dev must not do.) Debug builds default to `fixtures/synthetic.db`. Contacts likewise: debug builds use `FakeContacts` unless that flag is set.
- **Read-only:** open via `imessage_database::tables::table::get_connection` (read-only) with a busy timeout. **No copy fallback** (decided in the M2 review): a WAL reader isn't blocked by Messages writing, a copy would put the user's messages on disk, and it couldn't be made consistent when SQLite itself can't read the file. A lock that outlasts the timeout is reported as "busy, try again". Test: the fixture's mtime and hash are unchanged after a run.
- **No network:** CSP is `default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src ipc: http://ipc.localhost`. No http or updater plugins. All fonts and audio are bundled. CI greps the built `dist/` for `http(s)://` outside license comments.
- **No content in logs:** `tracing` logs only counts and timings. Structs that hold text don't derive `Debug` (or they redact it). Snapshot tests don't contain text unless it is synthetic.
- **No text unless opted in:** when `include_text` is false, every text-bearing field is `None`, computed in Rust. The UI can't leak what it never received.

---

## 3. Data rules (stats engine)

**Verify against imessage-database 5.0.1 docs before coding.** Facts gathered on 2026-12-08:
- `get_connection(path)` opens read-only. `Capabilities::determine(&db)` is passed to the queries.
- `Message::stream_rows(db, caps, &QueryContext)`. `QueryContext::set_start/set_end("YYYY-MM-DD", &tz)` sets the year bounds in local time.
- `Message` has `text` ("decoded from attributedBody when available"; check whether a method has to be called to populate it), `components`, `variant()`, `is_tapback()`, `is_announcement()`, `group_action()`, `is_fully_unsent()`, `is_edited()`, `date() -> DateTime<Utc>` (handles the 2001 epoch and ns/s), `chat_rowid()`, `associated_message_type/guid`, `item_type`, `is_from_me`, `handle_id`.
- `HandleGroups::from_db(db)?.finalize()` merges handles by exact id or `person_centric_id`. `ChatToHandle::participants_by_chat`, `dedupe`, `representatives` and `Chat::by_rowid` handle group chats.

**Counting rules**
- A **message** is a non-tapback, non-announcement (item_type 0, no group_action), not-fully-unsent message with text or an attachment, or an app/sticker balloon that isn't a reaction. Edited messages count once.
- **My own handles** (from `message.destination_caller_id`, `chat.account_login`, and contact cards sharing those) never become a person. A chat with only myself is skipped entirely, so notes to self count nowhere.
- **Tapbacks/reactions** (`is_tapback()`, including emoji/sticker tapbacks) are counted separately, only for Tough Crowd, the Laugh Report (the "Haha" tapback) and personality.
- **Excluded senders:** short codes (≤ 6 digits), handles that look like businesses/alerts, and chats where I never sent a message (spam, 2FA). People and chats the user excludes are removed before computing.
- **Time:** convert with `date()` to UTC, then to the chosen IANA tz (`chrono-tz`). The year boundaries and every hour/day bucket use local time. DST is handled by chrono-tz. Known limitation: messages sent while traveling are bucketed in the current tz.
- **People merging:** (1) `HandleGroups` (same id / `person_centric_id`). (2) Normalize: phone → E.164 (`phonenumber` crate; region from the first preferred locale that names a 2-letter region, see "Phone region" below; bare digits if none), email → lowercase/trimmed. (3) Contacts: every phone/email on a CNContact maps to that one person. (4) Without Contacts, use the normalized handle as the person, display it nicely (`+1 (555) 010-1234`), and let the user rename their top people on a "Who's this?" screen (names stored only in memory).
- **1:1 vs group:** a chat with >1 other participant is a group. 1:1 stats use only 1:1 chats, except where a slide says otherwise.
- **Conversation:** messages in a chat that are separated by a gap of more than 3 h start a new conversation. The **starter** is the sender of the first message.
- **Reply time:** in 1:1 chats, the time from their message to my next message within the same conversation. Per person, we report the median (we need ≥ 10 reply pairs).
- **Double text:** I send again ≥ 20 min after my own last message, with no reply in between, *within one conversation* (so ≤ 3 h). A follow-up after more than 3 h starts a new conversation instead.
- **Streak:** consecutive local days with messages *both ways* in a 1:1 chat; shown from 7 days.
- **Laughs, emoji, signature phrase, smashes** are about *my* messages. Laughs: `lol`/`lolol`, `lmao`/`lmfao`, `haha`-style words (only h/a, ≥ 4 letters), 😂 🤣, 💀, plus my "Haha" tapbacks. Links are ignored for phrases.
- **Tapbacks:** only the net state counts. One person has at most one tapback per message: a newer add from the same sender on the same message replaces the older one whatever its kind; a removal cancels the active tapback only if the kinds match (so a "remove Love" logged after "add Laugh" during a change keeps the Laugh).
- **Recently deleted** rows (`chat_recoverable_message_join`) are not counted; the source reads with `Capabilities::without_derived_features()` (see Decision log).
- **Chats with no `chat_handle_join` rows** take their participants from their messages' handles. A chat whose handles are all short codes/businesses is skipped entirely, including my replies to them.
- **Available years** are the local years that actually contain messages (gaps stay gaps).
- **Phone region** comes from the first preferred locale that names a 2-letter region (`zh-Hans-CN` → CN). With no region, numbers without a `+` are kept as bare digits, never given a guessed country code. For an iPhone backup, the country of the phone's own number (`Info.plist` "Phone Number") comes first, since the Mac may be someone else's; the Mac's locale is the fallback.
- **Personality** evidence uses only my messages (Night Owl = share of *my* messages sent 00:00–04:59). The 3 AM Club slide counts both sides.
- **Words and characters** leave out links.
- **People texted** (`totals.people`): distinct merged people with a counted message in a 1:1 (either direction), plus anyone who sent one in a group where I also sent one. Silent members, groups I never spoke in and tapbacks don't count.
- **Contrast slides hide on ties:** no Most Reactive / Tough Crowd when the two rates are equal as shown (2 decimals), no Group MVP when the MVP and the quietest member have the same count.
- Section thresholds (when a slide hides) are constants at the top of each `crates/receipts-core/src/engine/*.rs` module and match §4.
- **Words:** Unicode word segmentation (`unicode-segmentation`). **Emoji:** grapheme clusters that are emoji (`emojis` crate), skin tones normalized.
- **Performance target:** 1M messages in under 10 s on an M1. A single streaming pass, then per-metric aggregation.

### `WrappedStats` (sketch; Rust `crates/receipts-core/src/stats.rs` is the source of truth, `src/lib/stats/types.ts` is generated by ts-rs via `pnpm gen:types`. The implemented shape differs in details, e.g. `personality.evidence` is a typed struct and several sections carry extra fields.)
```ts
WrappedStats {
  meta: { year, tz, generatedAt, isPartialYear, rangeStart, rangeEnd, includeText, demo: boolean, engineVersion }
  people: Person[]            // { id, displayName, firstName?, initials, matchedContact, colorIndex }
  groups: GroupChat[]         // { id, name, memberIds }
  totals: { sent, received, words, chars, perDay, activeDays, people }  // always present
  // every section below is `| null` = hide its slide
  typing: { wordsSent, novels, novelRef, typingMinutes } | null
  busiestDay: { date, count, topPersonId, daily: number[] /*365/366*/ } | null
  topPeople: { ranked: { personId, sent, received, total }[] /*≤5*/, decoys: personId[] } | null
  monthlyRace: { months: { personId, cumulative }[][] } | null
  glowUp: { personId, before, after, factor } | null
  carrying: { startedPct, chaseYou: personId|null, youChase: personId|null, doubleTexts } | null
  groupMvp: { groupId, mvp: {personId,count}, quietest: {personId,count}, meRank } | null
  lateNight: { count, pct, topPersonId, latestLocalTime } | null
  replySpeed: { fastest: {personId, medianSec}, slowest: {...}, myMedianSec } | null
  laughs: { lol, lmao, haha, crying /*😂🤣*/, skull /*💀*/, hahaTapbacks, winner } | null
  emoji: { top: { emoji, count }[] /*3*/, distinct } | null
  reactions: { mostReactive: {personId, rate}, toughCrowd: {personId, rate}, received, given } | null
  personality: { primary: ArchetypeId, traits: ArchetypeId[], evidence: Record<string, number> }   // always present
  streak: { personId, days, start, end } | null
  // include_text only:
  signaturePhrase: { phrase, count, vsOthers } | null
  smashes: { text, length }[] | null
  whoSaidIt: { phrase, answerId, choices: personId[] }[] | null
}
```

### Planted facts (synth-db → expected.json → integration test)
The generator is seeded and deterministic. It writes about 40k messages with ~25 fake people (fake names, 555-01xx numbers, `example.com` emails), plus:
busiest day = a known date; known top-5 order; one person with phone in two formats + email (must merge to 1); a short-code 2FA sender (must be excluded); tapbacks of every type (must not be counted); group renames/joins (system events, not counted); one group with a clear MVP and a 0-message lurker; a Glow Up person (rare H1, heavy Q4); 3 AM chats with one person; messages straddling Dec 31/Jan 1 local vs UTC and a DST transition; some messages with `text` NULL and only `attributedBody`; edited and unsent messages; laughs and emoji with known counts; keyboard smashes; a 30-day streak.
- **attributedBody:** the generator must write real typedstream blobs. First check whether `crabstep` (imessage-database's parser) can also serialize. If it can't, write a minimal NSAttributedString/NSString typedstream encoder and **round-trip test it through imessage-database's own parser**. Fallback: reuse the crate's GPL test blobs, with attribution.
- **Schema:** hand-write `crates/synth-db/schema.sql` covering the tables and columns imessage-database queries for the newest schema (message, handle, chat, chat_message_join, chat_handle_join, attachment, message_attachment_join, chat_recoverable_message_join, and any others the crate's `Capabilities` probes). Iterate until `stream_rows` accepts it. Take column names from the crate's source/docs, **never from the local machine's real DB**.

---

## 4. Final slide list

### What changed from the original ideas, and why
| Change | Why |
|---|---|
| Split the **Big Numbers** differently: *Your Year in Texts* = message count, sent vs received; *Thumb Marathon* = words → novels → hours typed | "Novels" is about words, not message count. That gives each slide one idea and two clean number reveals. |
| **Guess Who** merged into **Top 5** (a guess beat right before #1; in video it becomes the drumroll) | The guess is the buildup. A separate slide would spoil or repeat the reveal. |
| **Conversation Starter** merged into **Carrying the Convo** | Both measure "who puts in the effort", so it's one idea. |
| **Race to the Top** → Bonus | It repeats Top 5 and would spoil #1 if placed earlier. It's a great replay *after* the finale. |
| **Signature Phrase**, **Keyboard Smash**, **Who Said It?** → Bonus, shown only when "Include words from messages" is on | They are message text, and quotes are off by default. The main show must work fully without them. |
| **Laugh Report** also counts "Haha" tapbacks | A lot of laughing happens as reactions. |
| **Added: Cold Open** (intro), **Streak** (bonus: longest daily streak with one person) | The show needs a buildup intro. A streak is cheap to compute and always reads as warm. |
| **Texting Personality** moved near the end | A synthesis reveal belongs right before the finale, Wrapped-style. |
| Added **exclude people** and **business/2FA filtering** | Avoids awkward top-5s (an ex, a bank's 2FA codes) and keeps the tone kind. |
| Added a **Summary Card PNG** export next to the video | The most-shared artifact and nearly free to make. |

### Main show (15 max; order is the energy curve)
| # | id | Slide | Hide when | Tone notes |
|---|---|---|---|---|
| 1 | `cold-open` | **Cold Open**: "2026. You had a lot to say." Bubbles assemble into the year | never | buildup |
| 2 | `year-in-texts` | **Your Year in Texts**: counter rolls to total; sent vs received split; "that's N a day" | never (gate for the whole show: <200 messages → "not enough to wrap" screen) | |
| 3 | `thumb-marathon` | **Thumb Marathon**: words typed → "≈ N × *Pride and Prejudice*" (public-domain books by length) → hours of thumb time (est. 36 wpm, labeled as an estimate) | <2k words sent | |
| 4 | `popped-off` | **The Day It Popped Off**: year timeline draws itself, the spike erupts, date + count + who | max day < 3× median day | |
| 5 | `3am-club` | **3 AM Club**: messages 0:00–4:59, who you're up with, latest night | <20 late msgs | cozy, not judgy |
| 6 | `speed-demon` | **Speed Demon vs. Ghost**: fastest vs slowest typical replier (to you) + your own median | <3 people with ≥10 reply pairs | "Ghost" = "playing it cool" |
| 7 | `laugh-report` | **Laugh Report**: lol vs lmao vs haha vs 😂 vs 💀 bar battle, winner crowned | <20 laughs | |
| 8 | `emoji-podium` | **Emoji Podium**: top 3 rain down and land on the podium | <3 distinct emoji with ≥5 uses | |
| 9 | `tough-crowd` | **Tough Crowd**: who reacts to you most / least (rate, not count) | <30 reactions received | least = "hardest to impress" |
| 10 | `carrying` | **Carrying the Convo**: you start N% of convos; who you chase, who chases you; double-text count | <20 conversations | playful both ways |
| 11 | `group-mvp` | **Group Chat MVP**: top group, MVP vs quietest legend, your rank | no group with ≥100 msgs & ≥3 members | lurker = "silent legend" |
| 12 | `glow-up` | **Glow Up**: rarely → constantly texted, before/after line | no one with ≥3× growth & ≥50 msgs | "new favorite" |
| 13 | `top-5` | **Top 5**: countdown 5→2, then a "Guess #1?" (3 choices; auto in video), drumroll, reveal with particles | <5 people with ≥20 msgs (falls back to Top 3) | |
| 14 | `personality` | **Texting Personality**: archetype reveal + 2 traits with evidence (Night Owl, Early Bird, Instant Replier, Paragraph Writer, Rapid-Fire, Emoji Artist, Conversation Starter, Group Chat Hero, Hype Reactor, Steady Texter as the always-positive fallback) | never | always flattering |
| 15 | `summary` | **Summary Card**: top stats on one screenshot-ready slide; save PNG | never | |

### Bonus round (after the finale, "Want more?")
`race` Race to the Top (monthly bar race) · `streak` Longest Streak · `signature` Signature Phrase* (your phrase with the highest your-usage vs everyone-else ratio, so no word-frequency list is needed) · `smash` Keyboard Smash Hall of Fame* · `who-said-it` Who Said It?* (interactive, never in video).
\* Only appears when "Include words from messages" is on.

### Highlight video (≤ 60 s, 30 fps)
cold-open 3 s → year-in-texts 6 → thumb-marathon 6 → popped-off 6 → 3am-club 5 → emoji-podium 6 → top-5 condensed 14 (auto guess) → personality 7 → summary 6 ≈ **59 s** with transitions. Skipped slides give their time to the others. Each slide definition has `videoDuration` and an optional `videoVariant`.

---

## 5. Slide system (built in M3; this is the contract)

```ts
interface SlideDef {
  id: string; title: string;                       // title doubles as accessible label
  section: 'main' | 'bonus'; highlight?: boolean;
  isAvailable(s: WrappedStats): boolean;           // usually `s.section !== null`
  duration: number; videoDuration?: number;        // seconds
  needsText?: boolean; interactive?: boolean;
  altText(s: WrappedStats): string;                // screen-reader sentence (aria-live)
  build(ctx: SlideContext): SlideInstance;         // create Pixi objects + a PAUSED timeline
}
interface SlideInstance { seek(t: number): void; onInput?(e): void; sfx: SfxCue[]; destroy(): void }
```
**Determinism rules (required for frame-by-frame export):** a slide's visual state is a pure function of `t`. No `Math.random` (use `ctx.rng(seed)`), no `Date.now`/`performance.now`, no rAF inside slides. Particles use closed-form motion (`p0 + v·t + ½g·t²`), not integration. All visible content is drawn in the Pixi canvas (an HTML overlay would be missing from the video). Fonts are loaded (`document.fonts.load`) before the first frame.
**Timeline (in-house, no dependency):** `timeline()` collects tweens declaratively, e.g. `tl.to(sprite, { x: [0, 540], alpha: [0, 1] }, { at: 0.4, dur: 0.6, ease: 'backOut', stagger: 0.05 })`, plus `tl.call(at, fn)` only for SFX cue *registration* (never for visual state). `tl.seek(t)` is **stateless**: for each (target, prop) it applies the last tween that started at or before `t`, clamped and eased, so seeking in any order gives identical results. Easing: the standard Penner set plus a closed-form damped spring. Keep it at ~200 lines with full unit tests (out-of-order seek, overlapping tweens, stagger, t before start and after end).
**Player (live):** a clock drives `seek(t)` each rAF. Tap right/left (or →/←/space) for next/prev, hold >200 ms to pause, Esc for the menu. A Stories-style progress bar. `prefers-reduced-motion` means fewer particles, no flashes, and crossfades.
**Exporter:** an offscreen 1080×1920 Pixi renderer (forced WebGL) → for frame i: `seek(i/fps)`, `render()`, `await CanvasSource.add(i/fps, 1/fps)`. Audio: `OfflineAudioContext` renders music plus the slide SFX cues → `AudioBufferSource`. Codecs: `avc` video and `aac` audio, checked with `canEncode`. If AAC is missing (WebKit before Safari 26 lacks AudioEncoder), register `@mediabunny/aac-encoder`. Show a progress bar, allow cancel, then save via dialog.
**Look:** original identity. Huge display type (bundled OFL fonts, e.g. Bricolage Grotesque + Inter, never loaded remotely), a bold palette per slide, chat-bubble motifs, particles, punchy transitions, and buildup before each reveal. No Spotify-like branding, no Apple UI imitation, system emoji only for content.
**Audio:** everything is synthesized in WebAudio (no audio files, no licenses to track), which makes it original and reproducible. SFX (tick, whoosh, drumroll, pop, chime, blip) are in `engine/audio.ts`. **Music is synthesized too, and final** (decided 2026-12-09: the user found CC0 tracks hard to find and prefers the synthesized sound as closer to the brand): a 32-bar score in C major at 112 BPM. `engine/score.ts` holds the notes as pure data (sections, chords, melodies, the live loop, the video arrangement for any length, the ducking under cues); `engine/music.ts` holds the instruments and renders the score. The live show loops one folded 68.6 s pass; the video gets its own arrangement that ends on a final chord at its last frame. See the decision log (2026-12-09, music) for the design.
**Adding a slide** = a new folder in `src/lib/slides/`, an entry in `registry.ts`, an engine section (if new data is needed), a fixture fact, and tests. `docs/ADDING_A_SLIDE.md` is written in M3 using the template slide.

---

## 6. Privacy UX
- Onboarding says it plainly: "Nothing leaves your Mac. No internet, no analytics. Messages are read, never changed."
- **Before the show:** "Include words from your messages" (signature phrase, smashes, Who Said It), **off** by default. "Leave people out" picker.
- **Before export:** Names: *As in Contacts / First names only (default) / Initials / Hidden ("Friend 1")*, with a live preview. Group chat names follow the same choice. `applyPrivacy` is a pure TS function with unit tests. Text slides stay out of the video by default. From M6, a custom export may include `signature`/`smash` (your own words) only when `includeText` is on and the user ticks them; `who-said-it` (friends' words) is never exported.
- No persistence: stats live in memory only. Nothing is written to disk except the user's own exported files.

---

## 7. Risks and mitigations
| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Dependency licenses vs GPL-3.0 | Legal/distribution | Resolved for animation (in-house timeline, no GSAP). Allow only GPL-compatible deps (MIT/Apache/BSD/MPL/ISC/OFL/CC0); add `cargo deny` + a JS license check in CI (M5). |
| R2 | **WebCodecs in Tauri's WKWebView.** VideoEncoder needs WebKit ≥16.4, and AudioEncoder needs Safari/WebKit 26+. WKWebView follows the installed Safari/WebKit. | Export broken on older macOS | **M2 smoke test** inside the Tauri window: `typeof VideoEncoder`, `canEncode('avc')`, `canEncode('aac')`. AAC fallback: `@mediabunny/aac-encoder`. Minimum macOS 14 (with a current Safari); feature-detect and show a friendly error. Plan B if VideoEncoder is unusable: send frames to Rust and encode with AVFoundation (big; escalate). |
| R3 | **Synthetic DB doesn't match the real schema/typedstream** | Engine passes tests but breaks on real data | Build the schema from crate source, use the round-trip typedstream test, and keep the integration test on imessage-database's own query path. Before release, the **user** runs a manual "real data smoke test" (release build; counts only, nothing logged) and reports the numbers. |
| R4 | chat.db schema drift on future macOS | Crash or wrong counts | Rely on imessage-database `Capabilities`; pin the crate and update it deliberately; turn errors into friendly messages ("Your macOS version isn't supported yet"). |
| R5 | Live WAL database while Messages runs | Open fails / stale data | Read-only WAL open (readers aren't blocked) with a busy timeout; a persistent lock shows "busy, try again". No copies (see Safety rails). |
| R6 | Full Disk Access UX: the grant needs a relaunch, and in dev it applies to the terminal | Onboarding friction | Detect → deep link to Settings → "Relaunch" button; screenshots in the guide. Dev never needs FDA (fixture path). |
| R7 | Contacts matching (formats, country codes, duplicate cards) | Split people / wrong names | E.164 normalization, HandleGroups, a manual rename screen; planted-fact tests for format variants. |
| R8 | Unsigned app blocked by Gatekeeper (macOS 15+ removed the right-click bypass) | Non-programmers can't install | Document signing/notarization with an Apple Developer ID ($99/yr) in CI secrets; README walkthrough for unsigned builds (System Settings → Privacy & Security → Open Anyway). |
| R9 | Tone: top-5 includes an ex or someone deceased; "Ghost"/"lurker" reads as mean | Hurt feelings | Exclude-people picker, positive copy review in M4, no negative superlatives about the user. |
| R10 | Trademarks ("iMessage", "Wrapped", Apple emoji in marketing) | Takedown | Renamed to Read Receipts (D1); README disclaimer of non-affiliation; README screenshots use demo data. |
| R11 | Export perf/memory (1800 frames at 1080×1920) | Slow or OOM | Await `add()` for backpressure, interleave audio, target ≤ 2× realtime on M1, and allow cancel. |
| R12 | Visual quality is hard to judge for an agent | Bland slides | `pnpm dev:web` with `?slide=<id>&t=<sec>` freeze-frame URLs; the user reviews screenshots/GIFs at the end of each milestone. |
| R13 | The emoji/grapheme and word segmentation edge cases | Wrong counts | Dedicated unit tests (ZWJ, skin tones, flags). |

---

## 8. Milestones (each ends with `pnpm verify` green, a PLAN.md update and a summary, then stop)

### M2: Scaffold, synthetic DB, stats engine with tests ✅
**Result (2026-12-08):** all eight items done; `pnpm verify` green. Synthetic DB: 36,404 rows, 31,395 counted messages, 25 people; every planted fact asserted in `crates/receipts-core/tests/synthetic.rs`. Engine speed on it: 117 ms (release), ~0.8 s (debug, inside `tauri dev`). WebCodecs smoke test: see Decision log. Layout: `crates/receipts-core` (guard, source, people, contacts, engine/*, stats), `crates/synth-db` (schema.sql, typedstream encoder, story generator, writer), `crates/receipts-macos`, `src-tauri`, `src/` (debug screen, `lib/stats`, `lib/api.ts`, `lib/debug/smoke.ts`).
1. Use the names and identifiers in §0 Decisions (D1). Check current docs: Tauri 2 (2.13 at time of writing), create-tauri-app, Svelte 5, Vite, imessage-database 5.0.1, ts-rs, objc2-contacts 0.3.x.
2. Scaffold: Tauri 2 + Svelte 5 + TS + Vite (plain SPA; if the `svelte-ts` template generates SvelteKit, scaffold `pnpm create vite --template svelte-ts` and run `pnpm tauri init` instead). Set up the cargo workspace (`crates/*`, `src-tauri`), LICENSE (GPL-3.0 text), `.gitignore` (fixtures/*.db, target, dist), CSP, and no unused plugins.
3. Scripts: `pnpm verify` = `pnpm check && pnpm test && cargo fmt --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace && pnpm build && pnpm tauri build --no-bundle` (check that the flag exists in the current CLI). Also `pnpm synth`, `pnpm dev:web`.
4. **WebCodecs smoke test (R2):** a temporary debug panel in the Tauri window that prints VideoEncoder/AudioEncoder presence and Mediabunny `canEncode('avc'|'aac')`. Record the results in the Decision log.
5. `synth-db`: schema.sql, seeded generator, typedstream encoder + round-trip test, planted facts → `expected.json`, fake contacts → `contacts.json`.
6. `receipts-core`: the data-path guard, source adapter, people merging + ContactsProvider (Fake), and the engine modules for every section in §3. Unit tests per module (hand-built `NormMsg`), an integration test against synthetic.db asserting expected.json, a snapshot of `fixtures/demo-stats.json` (`insta`), and a read-only/unchanged-file test. ts-rs generates `src/lib/stats/types.ts`. Add a TS test that demo-stats.json typechecks.
7. Tauri commands wired up (`compute_stats` with a progress channel, `available_years`, `access_status`). `receipts-macos` Contacts provider compiles but is never invoked in dev/tests.
8. A minimal UI: a "Load demo / Load fixture" button that dumps a **counts-only** summary table (proves end to end).
**Done when:** `pnpm verify` is green, planted facts pass, the stats for 40k msgs compute in < 2 s, and the smoke-test results are recorded.

### M3: One polished slide + MP4 export (the template) ✅
**Result (2026-12-08):** all 11 steps done; `pnpm verify` green (58 TS tests, Rust tests including `save_file` name validation). The user approved the look at the step 6 checkpoint with no changes. The demo highlight export (Top 5 only for now) is H.264 1080×1920 at 30 fps plus 48 kHz stereo AAC, 13.8 s, rendered in about 1.8 s in WebKit; audio peaks line up with the visual beats (checked at the reveal). Verified in headless WebKit under the production CSP and a frozen `Object.prototype`: the show, MP4 export with native AAC, MP4 export with the WASM AAC fallback, PNG export, and the name-mode preview. `pnpm tauri dev` starts without errors. **Not verified by Claude:** the native save dialog (needs a click) and playback in QuickTime/Photos; those are the user's.
**Step 1–5 notes:** Tests: timeline/easing/rng, applyPrivacy, player (gate loop, cues, taps, hold), registry, and Top 5 determinism (scene-graph snapshots equal whatever order `seek` is called in, live and video, with and without a guess). Layout: `src/lib/engine/` (easing, rng, timeline, sfx names, stage, player), `src/lib/look/` (tokens, fonts, text, shapes, particles, backdrop, motion), `src/lib/slides/` (types, context, registry, `top-5/{beats,scene,index}.ts`), `src/lib/stats/privacy.ts`, `src/lib/testing/` (Node canvas stub + scene snapshot for tests), `src/screens/` (Home, Show, Debug). Step 10: Home ("Play demo", "Export") replaced the debug screen, which is behind a dev-only link.
**Step 7–11 layout:** `engine/audio.ts` (synthesized SFX, placeholder music (replaced in M5 by `score.ts` + `music.ts`), `renderMix` for export, `LiveAudio` for the show), `engine/sequence.ts` (slides end to end → frames and cues), `engine/exporter.ts` (`exportVideo`, `exportStill`), `lib/save.ts` + the `save_file` Rust command, `screens/Export.svelte`, `docs/ADDING_A_SLIDE.md`. Checkpoint artifacts (screenshots + a 19 s live capture) were made with Playwright WebKit from the scratchpad, not a project dependency.
Everything M4 copies is set here, so favor clean, small, well-named pieces over cleverness. Contract: §5. Data: `demoStats()` in `pnpm dev:web`.
1. **Timeline** (`src/lib/engine/timeline.ts`) + easings + seeded `rng`, with full unit tests (see §5).
2. **Look foundation:** bundle 1–2 OFL fonts (download once at dev time into `src/assets/fonts/` with their `OFL.txt`; never loaded remotely), design tokens (palette, type scale, spacing for 1080×1920), and shared helpers slides reuse (big-number text, bubble shape, particle emitter with closed-form motion, transitions).
3. **Stage + Player:** Pixi 8 app (forced WebGL) at a fixed 1080×1920 logical size, scaled to fit the window; a live clock driving `seek(t)`; tap/arrows/space/hold/Esc; progress bar; `prefers-reduced-motion`. Freeze-frame dev URLs `?slide=<id>&t=<sec>` (R12) and a `?slide=<id>` loop.
4. **`applyPrivacy`** (`src/lib/stats/privacy.ts`, the name modes in §6) + unit tests.
5. **Top 5 slide** (`src/lib/slides/top-5/`): countdown 5→2, a "Guess #1?" beat (3 choices from `topPeople.decoys`; auto-resolves in the video variant), drumroll, reveal with particles. Live and video variants. Alt text.
6. **Checkpoint with the user (stop and wait):** share freeze-frame screenshots at key beats (and a short screen capture if possible) and ask for feedback on the look *before* polishing. Taste is the main risk in this milestone; adjust, then continue.
7. **Audio:** WebAudio-synthesized SFX (tick, whoosh, drumroll, pop) driven by the slide's SFX cues; a synthesized placeholder music loop; `OfflineAudioContext` mix for export.
8. **Exporter:** offscreen renderer → Mediabunny `CanvasSource` (avc) + `AudioBufferSource` (aac, `@mediabunny/aac-encoder` fallback), progress + cancel. Saving: add Tauri's dialog + fs plugins, granting only save-dialog and writing to the path the user picked (in `pnpm dev:web`, fall back to a browser download). Export the Top 5 video variant from demo data.
9. **PNG export:** save one frame as a PNG through the same path (a full Summary Card slide comes in M4; M3 proves the pipeline).
10. Replace the debug screen's entry point with a minimal "Play demo / Export" screen. Keep the counts-only debug view behind a dev-only toggle.
11. `docs/ADDING_A_SLIDE.md`, using Top 5 as the worked example.
**Tests:** timeline, rng, determinism (render state after `seek(t)` is identical whether reached directly or after other seeks), applyPrivacy, registry availability, and an export smoke test where feasible.
**Done when:** `pnpm verify` is green, the user approves the look, and the exported MP4 plays in QuickTime and Photos with audio in sync.

### M4: Remaining slides + navigation
All main + bonus slides per §4, the show flow (Cold Open → … → Summary → Bonus prompt), navigation/hold/progress/reduced-motion, alt text, the highlight-video sequence ≤ 60 s, and a copy/tone pass. **Done when:** demo mode runs the whole show and the highlight export is ≤ 60 s.

**M4 thread (a) result (2026-12-09):** slides 1–8 are built (`cold-open`, `year-in-texts`, `thumb-marathon`, `popped-off`, `3am-club`, `speed-demon`, `laugh-report`, `emoji-podium`), registered in `mainShow` ahead of Top 5. `pnpm verify` is green (158 TS tests). Checked in headless WebKit: every slide at several times, the whole show by arrow keys, and an MP4 export (45.8 s, H.264 1080×1920 + AAC, 6 s to render). The look is **not yet approved by the user**: this is the "look check after the first few slides" from §10. The highlight video has 7 slides so far (cold-open, year-in-texts, thumb-marathon, popped-off, 3am-club, emoji-podium, Top 5); the budget test (`slides.test.ts`, ≤ 60 s) stays in force as the rest are added.

**M4 thread (b) result (2026-12-09):** slides 9–15 (`tough-crowd`, `carrying`, `group-mvp`, `glow-up`, `personality`, `summary`) are in `mainShow` in §4 order, and the bonus round is `race`, `streak`, `signature`, `smash`, `who-said-it-1…3`. `pnpm verify` is green (240 TS tests). Checked in headless WebKit: every new slide's last frame (screenshots read by Claude), and the highlight MP4 (58.8 s, H.264 1080×1920 + AAC, nine slides). Not checked by Claude: the whole show by keys with the bonus prompt on the new bonus slides, and the real-app audio (user's checks in §10). The Summary Card is now the Export screen's PNG (`STILL_SLIDE = 'summary'`).

### M5: Onboarding, privacy options, release polish ✅
**Music (2026-12-09, same branch):** the placeholder loop became a full synthesized score, final by the user's decision (no CC0 tracks). `engine/score.ts` (pure note data: sections, chords, melodies, the live loop, the video arrangement for any length, ducking), `engine/music.ts` (instruments, mixing rig with a seeded room and an echo, chunked lazy rendering, loop folding), `engine/synth.ts` (helpers shared with the SFX), `lib/debug/musicCheck.ts` + Debug → "Check music". `LiveAudio` gained ducking under cues; the rest of its machinery is unchanged. Tests: `score.test.ts` (key, chime-safe voicings, no minor-ninth clashes, ranges below the SFX, filters, loop bounds and fold, video endings for 14 lengths from 1 s to 300 s, ducking), new `audio.test.ts` cases for the live dips, `musicCheck.test.ts`. Checked in headless WebKit: every "Check music" item passes; the highlight export (58.8 s) has the music, ends silent, peaks at −2.4 dBFS; live, the music starts ~0.5 s after Play and pause/resume restarts at the right loop offset. Not checkable by Claude: how it sounds (§10, by-ear music check).
**M5 result (2026-12-09):** Onboarding is Welcome → Access (Full Disk Access: open Settings, Relaunch) → Contacts (optional) → Setup (year, "Include words from my messages", which sets `includeText`) → Crunching (progress, cancel) → People ("Who's this?" rename + leave out, recomputes with `excludedPeople`) → Home (Play / Export). "Try the demo" skips it all. Error screens map core errors to plain language (`lib/flow/errors.ts`). New commands `open_privacy_settings` (opens one of two fixed local URLs) and `relaunch` (`AppHandle::restart`), both granted explicitly. Also: custom app icon (`assets/icon.svg` → `pnpm tauri icon`), README (with `docs/demo.gif` from demo data), CONTRIBUTING, `docs/REAL_DATA_SMOKE_TEST.md`, CI (`.github/workflows/ci.yml`: verify, JS license check, dist URL grep, `cargo deny`), release workflow (`tauri-action`, universal DMG on `v*` tags, signing secrets documented in the file), `deny.toml`, `pnpm check:licenses`. Not verified by Claude: the real Full Disk Access / Contacts prompts and relaunch (need the user's Mac), the CI and release workflows (never run), `deny.toml`'s allow-list (cargo-deny isn't installed here), and the universal build.
Onboarding (Welcome, FDA with relaunch, Contacts, year picker, "Who's this?" rename screen, privacy toggles, exclude people), clear error screens, demo mode entry point, app icon, README (GIF made from demo data, install for non-programmers, a privacy explainer, a non-affiliation disclaimer), CONTRIBUTING, ADDING_A_SLIDE, GitHub Actions (CI on macOS; a release workflow with `tauri-action` producing a universal DMG on tags; documented signing/notarization secrets), and a manual real-data smoke test by the user.

### M6: Custom export (presets + pick slides)
**Result (2026-12-09):** all six scope items done. `exportSlides` / `exportableSlides` in `registry.ts` (tests in `slides/export.test.ts`), new Export screen (Video: three presets with lengths, custom checklist, total; Image: slide picker). Checked in headless WebKit on the production build under the app's CSP and a frozen `Object.prototype`: full show (1:36, rendered in 12 s), all 19 exportable slides (2:10, 16 s) and a 3-slide custom export (0:18); all H.264 1080×1920 + AAC, decode cleanly, audio and video lengths within 15 ms. All 19 image previews switch without errors. The demo data can't reach the 5-minute cap (everything is 2:10), so the over-cap message has only been reasoned about, not seen. Memory over repeated full-show exports peaks around 3 GB (summed WebKit RSS) and is then reclaimed. **Not verified by Claude:** playback in QuickTime, the native save dialog.

**Why:** the 60 s highlight is the right default, but people want to share the slide they love (Glow Up, Group MVP) or the whole show. The architecture already supports it: every slide has a `video` mode and a `videoDuration`, the exporter takes any list of slides, and the score builds a video ending for any length (tested 1–300 s). So this is mainly an Export-screen and selection change, not new engine work.
**Scope (Export screen):**
1. **Video presets:** *Highlight* (default; today's `highlightSlides`, ≤ 60 s), *Full show* (every available main-show slide), *Custom*.
2. **Custom:** a checklist of the exportable slides for these stats, in show order (main, then bonus), pre-checked with the highlight set. Each row shows its video length, plus a running total. No reordering (the order is the story and the music's arc). If Summary is picked, it always comes last, after any bonus slides.
3. **Exportable** = available (`availableSlides`) and not `who-said-it` (friends' words and an interactive game: never in a video, per §6). `signature` and `smash` are listed only when `meta.includeText` is on, are **unchecked by default**, and are labeled "Shows words from your messages".
4. **Length:** show the total. Over 60 s, a gentle note ("Some apps trim videos longer than a minute"). Hard cap at 300 s (`EXPORT_MAX_SECONDS`, the longest score ending tested); disable Export above it, with the reason.
5. **Image:** pick which slide's last frame to save as the PNG (default Summary; same exportable list).
6. Names mode and preview: unchanged and applied to everything. No choices are persisted (§6: nothing written but the user's exports).
**Out of scope (cost vs value):** other aspect ratios or resolutions (every layout is 9:16), reordering, per-slide lengths, custom music, a GIF export.
**Code:** `exportSlides(stats, selection)` in `registry.ts` (presets + custom; drop `Export.svelte`'s direct `highlightSlides` call); a `selection` type `{ preset: 'highlight' | 'full' | 'custom'; ids: string[] }`; keep `highlightSlides` as the default preset. Update `docs/ADDING_A_SLIDE.md` (new slides need a `video` mode and `videoDuration`, and say whether they're exportable) and the README's export section.
**Tests:** preset contents for demo stats and thin stats; `who-said-it` never exportable; text slides only with `includeText` and only when picked; Summary last; total and cap; the score's video ending for the exact chosen total. In headless WebKit: a full-show export (~3–5 min) finishes, stays within memory, and plays with audio in sync.
**Done when:** `pnpm verify` is green, the full-show and a custom export play in QuickTime with audio in sync, and the user approves the Export screen.

### M7: People count ("you texted N people")
**Result (2026-12-09):** built as scoped. `totals.people` is computed in `totals()` in `engine/mod.rs`. The synthetic DB gained Nico (texted only in a new "Climbing" group, where Drew lurks) and an unanswered two-stranger group; it plants 25 people texted out of 26 in the people table. The Year in Texts line is `peopleLine` (with 0 people it falls back to "You texted on N different days."), and the Summary card has the People tile third, so on demo data Longest streak no longer makes the six. Both slides checked at their last frame in headless WebKit with 25 and with 1,284. The user approved both slides, and `docs/demo.gif` was regenerated (seven freeze-frame screenshots at 270×480, 1.3 s each, joined with ffmpeg).

**Why:** the user asked for it after the smoke test. It's one number that makes the scale of the year feel personal, and it costs almost nothing: no new slide (the main show stays at 15).
**Definition** (`totals.people: u32`, always present): the number of distinct **people** (after merging, so one person with several numbers or emails counts once) with at least one *counted* message in the year, either direction:
- in a 1:1 chat, **or**
- in a group chat, counted only if they sent at least one counted message there *and* I did too that year. Silent group members and groups I never spoke in don't count.

The same filters as everything else apply: businesses, short codes and spam chats are out, and people the user leaves out are out (it must drop when someone is left out). Tapbacks and system events don't count. It's a count only, so there's nothing for `applyPrivacy` to hide.
**Engine:** compute it in the existing single pass (likely `engine/mod.rs` next to the other totals, or `ranking.rs` where per-person counts already live; pick whichever already has merged person ids for both chat kinds). Add the field to `Totals` in `stats.rs`, then run `pnpm gen:types` and `pnpm synth` (updates `demo-stats.json` and the insta snapshot).
**Planted fact:** extend `expected.json` with the exact count. The synthetic DB must make every rule matter: a merged multi-handle person counts once; a group member who only lurks doesn't count; a group where I never sent doesn't add anyone; the 2FA short code is excluded; a left-out person reduces the count by one (a test with `excludedPeople`).
**Slides:**
- **Year in Texts:** change the closing line to carry it, e.g. "With 87 people, on 312 different days." (and "every single day" stays when it applies). Keep one idea per slide: it's the same "how big was your year" beat, not a new reveal. If `people` is 1, use the singular.
- **Summary card:** add a **People** tile. Tile priority becomes Messages, Words typed, People, Your #1, Busiest day, Top emoji, Longest streak, Days texting (the first six that exist).
- Update both slides' `altText`. The highlight video and exports pick it up automatically.
**Tests:** Rust unit tests for each rule above with hand-built `NormMsg`s, the planted fact, a TS test for the tile order and the singular/plural line, and the existing determinism tests for both slides. Re-check both slides at their last frame in headless WebKit (`?slide=year-in-texts&t=…`, `?slide=summary&t=…`): the line and tile must fit at 1080×1920 with a large count (e.g. 1,284).
**Done when:** `pnpm verify` is green, the planted facts pass, and the user approves the two slides.

### M8: Project website (GitHub Pages, `https://readreceipts.reed920.xyz`)
**Result (2026-12-09):** built as scoped; `pnpm verify` green (343 TS tests). Lay page, `/demo/` (the real show: all 24 slides including bonus, end card) and `/tech/`; media from demo data (`site/scripts/make-assets.mjs`); `pages.yml`; release workflow changes plus the ad-hoc signing fix (verified locally: the app inside a locally built DMG passes `codesign --verify --deep --strict`, and the workflow's packaging and release-lookup scripts were run locally). Checked in headless WebKit and Chromium, desktop and phone: no CSP violations, no off-site requests, no axe (WCAG AA) violations, FAQ deep links, JS off, no-WebGL message, touch taps. **Not verified:** Firefox (Playwright's can't launch on this macOS), the two workflows on GitHub (never run), the live domain, and the first-launch warning wording on a real download.
**Goal:** the place people land from a shared video. A **lay audience** must be able to understand what it is, try it, download it, install it and get through the permissions **without ever seeing GitHub**. A separate technical page serves people who want the details.
**Decisions (user, 2026-12-09):** v0.1.0 is **unsigned** (the site explains "Open Anyway"; switching to signed later is one setting); a **playable demo** in the browser; the custom domain **`readreceipts.reed920.xyz`** (DNS on Cloudflare); built by Sonnet from this plan.

**Stack and layout:** `site/` in this repo. Vite multi-page, sharing the app's toolchain (no new framework):
- `site/index.html`: the lay page, as plain semantic HTML + CSS, so it reads fine with JS off and loads fast. Small TS sprinkles only: Mac detection, copy-link/share, FAQ anchors.
- `site/demo/index.html`: the playable demo, a Svelte entry that mounts the app's own `Show` with `demoStats()`, so the slides are the real ones.
- `site/tech/index.html`: the technical page (plain HTML).
- Scripts: `pnpm dev:site`, `pnpm build:site` (→ `site/dist`). Add `pnpm build:site` to `pnpm verify`. Add the commands to CLAUDE.md.

**Look:** the app's style, not a generic landing page. Generate CSS custom properties from `src/lib/look/tokens.ts` at build time (a tiny script or Vite plugin; no hand-copied hex values), and use the bundled Bricolage Grotesque + Inter from `src/assets/fonts/`. Huge type, bold per-section colours from the slide themes, chat-bubble motifs, a little motion (CSS only, off under `prefers-reduced-motion`). Phone-first and responsive: many visitors arrive on a phone from a shared video. WCAG AA contrast, keyboard friendly, real `<button>`s and links. An original identity: no Apple UI imitation and no Spotify-like branding; the non-affiliation line is in the footer.

**Lay page (`/`): sections in order** (plain words, short sentences, ~grade 7 reading level, the app's playful tone):
1. **Hero:** name, tagline ("Your year in texts, wrapped up."), one line on what it does, the demo video (autoplay muted, loop, `playsinline`, poster), **Download for Mac** and **Try the demo**.
2. **What you get:** 4–6 slide stills (from demo data) with one-line captions.
3. **Private by design:** "Nothing leaves your Mac." Three plain promises (no internet, no account, read-only) and "this website has no analytics or cookies either".
4. **Install in 3 steps** (the main event): numbered steps with simple drawn illustrations (SVG; simplified, not pixel copies of macOS). (1) Download and open the file, drag Read Receipts to Applications. (2) **First open (unsigned):** double-click, see the warning, click Done; then System Settings → Privacy & Security → scroll down → **Open Anyway** → confirm. Explain kindly why ("we haven't paid Apple to sign it yet; the app is open source"). (3) The app asks for **Full Disk Access** (why: that's where Messages keeps its history; it's read only) and, optionally, Contacts (for names; say no and it still works). The unsigned step lives in one block switched by one build constant (`SIGNED = false`), so going signed later removes it.
5. **Sharing:** video, image, hide names, words off by default.
6. **FAQ** (`<details>`, deep-linkable): Is it safe? Does it upload my messages? Why Full Disk Access? Why Contacts, and what if I say no? Will it change or delete anything? Why the "Apple could not verify" warning? Is it free? Does it work on my Mac (macOS 14 Sonoma or newer; Apple silicon and Intel)? I don't have a Mac / I'm on my phone. My iPhone texts aren't showing (turn on Messages in iCloud on the Mac and let it sync). Why are some slides missing? How do I hide names? How long does it take? Are the numbers exact (typing time is an estimate)? How do I uninstall and remove its permissions? Is it made by Apple or Spotify (no)? Who made it, and where do I report a problem?
7. **Footer:** version, links to the technical page, GitHub, license (GPL-3.0), non-affiliation notice.
**Download button:** a direct file link, `https://github.com/Reed08/read-receipts/releases/latest/download/Read-Receipts.dmg` (the browser just downloads; no GitHub page). Show "Version X · NN MB · macOS 14+" from build-time data (below). On non-Macs (UA/platform check, never blocking): "Read Receipts runs on Macs", with **Copy link** / **Share** (`navigator.share`) so phone visitors can send it to their Mac. Before the first release exists, the button reads "Coming soon" (build-time flag).

**Demo page (`/demo/`):** the real show on demo data, full-viewport 9:16 stage, with a short "Tap or use the arrow keys · hold to pause" hint, sound behind a tap (autoplay rules), and a clear "This is fake data, made up for the demo" label. The demo must not import anything Tauri-only: check that `Show` and its imports run without `@tauri-apps/api` (stub or split if needed). The video export is **out of scope** on the site (Firefox lacks an AAC encoder, and it's a download-the-app feature). End card: Download for Mac. Test it in Safari, Chrome and Firefox, desktop and phone sizes. A slow or old device gets a clear message instead of a blank canvas (WebGL check).

**Technical page (`/tech/`):** how it works (diagram: chat.db → Rust engine → one stats object → slides; Tauri, Svelte, PixiJS, WebCodecs + Mediabunny); the privacy guarantees and **how each is enforced** (read-only open, CSP with no remote hosts, no network plugins, no logs with content, text only when opted in, the dev-build real-data guard) and how to verify them yourself (build from source, watch with a network monitor); how the stats are defined (from §3: what counts as a message, conversations, reply time, double texts, people merging, the people count, time zones); bypassing Gatekeeper from the terminal (`xattr -dr com.apple.quarantine "/Applications/Read Receipts.app"`) and the SHA-256 checksum; build from source (link README); uninstall fully (delete the app; `tccutil reset SystemPolicyAllFiles xyz.reed920.readreceipts` and `tccutil reset AddressBook xyz.reed920.readreceipts`); contributing, license, credits (fonts OFL, imessage-database GPL); honest note that GitHub Pages (GitHub's servers) sees visitors' IP addresses like any web host, and that the site itself adds no tracking.

**Assets:** `site/public/demo.mp4` (the demo highlight, H.264 1080×1920, ≤ 8 MB, plus a poster JPG) and slide stills, generated from demo data with the existing headless-WebKit approach (scratchpad scripts, not a dependency); add a `pnpm site:assets` script or document the steps in `site/README.md` so they can be regenerated. An Open Graph image (1200×630) and favicon from `assets/icon.svg`. No real data ever.

**Site privacy rules:** no analytics, cookies, third-party scripts, fonts or embeds; no runtime network requests at all (the only off-site things are plain links and the download link). CI's URL grep runs on `site/dist` too, with GitHub links allowed. A CSP `<meta>` (`default-src 'self'`, `media-src 'self'`, `img-src 'self' data:`), checked against the demo (Pixi needs the `unsafe-eval` import the app uses; see the Decision log).

**Release workflow changes** (`.github/workflows/release.yml`):
- Also upload the DMG under a **fixed name** `Read-Receipts.dmg` (copy, then `gh release upload`) so the "latest" link never changes.
- Publish a `SHA256SUMS.txt`.
- **Ad-hoc sign the unsigned build** (found 2026-12-09, must fix before any release): set `APPLE_SIGNING_IDENTITY: '-'` on the unsigned build step. Without it the bundle's signature is invalid (`codesign --verify` on the local build fails with "code has no resources but signature indicates they must be present"), and a downloaded copy on Apple silicon would likely be called damaged, with no **Open Anyway**. Verify with `codesign --verify --deep --strict` locally and in the workflow.
- Tags with a suffix (any tag containing `-`, e.g. `-rc.1`) are marked **prerelease**: `/releases/latest` skips prereleases and drafts, so the site's button only points at real releases.

**Pages deploy** (`.github/workflows/pages.yml`): on pushes to `main` touching `site/**`, `src/**` or the lockfile, on `release: published`, and on `workflow_dispatch`. Steps: install → read the latest published release (version, DMG size) with `gh release view` (none → "Coming soon") → `pnpm build:site` → `actions/upload-pages-artifact` → `actions/deploy-pages`. Permissions `pages: write`, `id-token: write`. (Custom-workflow Pages ignores a `CNAME` file; the domain is set in repo settings.)

**User steps (Claude can't do these; list them in §10 when done):**
1. Repo → Settings → Pages → Source: **GitHub Actions**.
2. Cloudflare DNS for `reed920.xyz`: add `CNAME` `readreceipts` → `reed08.github.io`, **Proxy status: DNS only** (grey cloud), so GitHub can issue the HTTPS certificate.
3. GitHub → your profile Settings → Pages → **Add a verified domain** `reed920.xyz`, then add the TXT record it shows in Cloudflare (prevents domain takeover).
4. Repo → Settings → Pages → Custom domain `readreceipts.reed920.xyz` → wait for the check → tick **Enforce HTTPS**.
5. Repo → About → Website: `https://readreceipts.reed920.xyz`. README gets a link at the top (M8 does that).

**Steps:**
1. Scaffolding, scripts and the token-to-CSS generation.
2. The hero, "What you get" and the install section at phone and desktop sizes.
3. **Look checkpoint: stop and show the user** screenshots (phone + desktop).
4. The rest of the lay page and the FAQ.
5. The demo page.
6. The technical page.
7. Assets.
8. The release and Pages workflows.
9. Copy pass (plain words; check every claim against the code and §6).
10. `pnpm verify`.
**Tests/checks:** `pnpm build:site` in verify; a link check over `site/dist` (internal links and anchors resolve); the URL grep; the demo mounts without Tauri (a vitest or headless-WebKit smoke check); headless screenshots at 390×844 and 1440×900 in WebKit and Chromium; Lighthouse-style basics by hand (no layout shift from fonts: preload + `font-display: swap` with metric-matched fallback).
**Done when:** `pnpm verify` is green, the user approves the look, the site builds in CI, and (after the user's steps) `https://readreceipts.reed920.xyz` serves it over HTTPS with the button showing "Coming soon" until v0.1.0 is published.

### M9: Wrap an iPhone backup
**Result (2026-12-10):** all seven scope items built on `m9-iphone-backup`; `pnpm verify` green (356 TS tests; the planted facts pass through both fixture backups, giving stats identical to `synthetic.db` + `contacts.json`). No M9 decision had to change. Checked: the whole flow in headless WebKit on the production build under the app's CSP and a frozen `Object.prototype`, with `invoke` bridged to the real `backups.rs` and core (screenshots read by Claude); and the real IPC in `pnpm tauri dev` with a temporary script (both fixture backups and the Mac source give 14,735 sent, 25 people; wrong password and closed-backup errors arrive as codes). `cargo deny check licenses` passes and there's one `libsqlite3-sys`. **Not verified:** anything on a real iPhone backup, the native folder picker (needs a click), the Full Disk Access prompt for the backup folder.
**Spike results:**
- **WAL:** local backups don't include `-wal` files; the backup process commits them into the database ([DFRWS 2023](https://arxiv.org/abs/2404.12808), iPhone 8 / iOS 16, encrypted and unencrypted). So no WAL-applying code. The copy's header still says WAL mode, which an in-memory database can't be, so bytes 18–19 are set to 1 (SQLite's documented workaround). The real-data check covers "are the newest messages there".
- **`crabapple` 0.4.8:** `Backup::open` is unusable here: for an encrypted backup it writes the decrypted `Manifest.db` to `$TMPDIR/crabapple-Manifest.db`, and for an unencrypted one it opens `Manifest.db` read-write. We use only `ManifestData::from_plist` and `Manifest::from_manifest_data` (keybag parsing, password check) and do the rest in `backup/decrypt.rs`. **Don't "simplify" this back to `Backup::open`.** It can't wrap keys publicly, so `synth-db` writes the fixture keybag itself and tests round-trip it through crabapple's parser.
- **Address book:** `ABPerson(First, Last, Nickname)` joined to `ABMultiValue(record_id, property, value)`; property 3 = phone, 4 = email (public iOS-backup SQL; never from a real address book).
- **Messages in iCloud:** still unconfirmed for local backups; the copy says "a backup only has what's stored on the iPhone". The real-data check notes whether it's on.

**Why:** people with an iPhone but no Mac of their own (or whose Mac doesn't have their messages) can't use the app today. Planned 2026-12-10 at the user's request; Windows support is out of scope.
**What's possible (researched 2026-12-10):**
- **On the iPhone itself: impossible.** iOS gives no app (App Store or sideloaded) access to Messages history; only a jailbreak could, and we won't ask for that.
- **Reading a plugged-in iPhone directly: not possible.** Over USB, iOS only hands out the Messages database through its backup service, which backs up the whole phone, not one file.
- **A local Finder backup on any Mac: works.** The Mac doesn't have to be the phone owner's. Over a cable, a backup is much faster than syncing messages to another Apple Account through iCloud, but it's still the whole phone (roughly 10–60 min). The backup holds the iPhone's Messages database (`HomeDomain` `Library/SMS/sms.db`, stored as `3d/3d0d7e5fb2ce288813306e4d4636395e047a3d28`) and its contacts (`HomeDomain` `Library/AddressBook/AddressBook.sqlitedb`). It also has the phone's SMS/green-bubble history, which a Mac often lacks.

**What already exists:**
- `imessage-database` 5.0.1 understands backup layouts: `DEFAULT_PATH_IOS`, `default_backup_roots()` (`~/Library/Application Support/MobileSync/Backup`), and `path_hint` diagnostics such as `BackupWithoutMessages` and `LegacyBackupLayout` (pre-iOS 10; backups older than iOS 13 aren't supported). It **does not decrypt** encrypted backups.
- **`crabapple`** (same author as `imessage-database`, GPL-3.0-or-later, 0.4.8 from 2026-10-29) decrypts encrypted Finder backups (iOS 10.2+). Its pure-Rust crypto (`aes`, `aes-kw`, `cbc`, `pbkdf2`, `sha1`, `sha2`) has no OpenSSL. It depends on `rusqlite` **=0.41.1, bundled**, the same version `imessage-database` pins, so there's one SQLite in the build. The README shows `Backup::open(folder, &Authentication::Password(..))`, `entries()`, and `decrypt_entry` (to memory) / `decrypt_entry_stream`. **Check the real rustdoc before use**; the README is all that's been read.
- Our engine, slides and export don't change. A backup only adds a new **source** (a `Connection` to that `sms.db`) and a new **contacts provider**.

**Decisions:**
1. **Both unencrypted and encrypted backups** (Apple recommends encrypting, and many phones already have it on). The password lives only in memory for the unlock call: never stored, logged or sent back to the UI, and the field clears afterwards. Keep no derived key either (`decryption_key_hex` stays unused).
2. **Nothing is written to disk, as in §6.** `sms.db` and `AddressBook.sqlitedb` are read (or decrypted) **into memory**, then opened with rusqlite's `deserialize` (the `serialize` feature on our `rusqlite =0.41.1`; check the exact API). The connection is set `query_only`. The same path serves unencrypted backups, so both modes behave the same, and the backup folder is only ever opened for reading. Expect memory of roughly the size of `sms.db` (often 0.1–2 GB) for the length of the compute. Drop the buffer as soon as the stats exist.
3. **Only two files** are read from a backup: the Messages database and the address book. No attachments, photos or other app data (we don't need them; the engine counts attachment messages from the `message` table).
4. **Names come from the phone's contacts** in the backup, through the existing `ContactsProvider` trait (`BackupContacts`), not from the Mac's Contacts (that's the Mac owner's address book). No Contacts prompt in backup mode; the "Who's this?" screen still works.
5. **The app never deletes or changes the backup** (read-only, like `chat.db`). After the show, it tells people how to delete it themselves: Finder → the iPhone → Manage Backups → Delete. This matters most on a friend's Mac.
6. **Full Disk Access is still required:** the backup folder is under `~/Library`, which TCC protects. Reuse the existing Access screen. Add a check that works on a Mac where Messages was never set up: the backup root's listing either succeeds or fails with a permission error.
7. **Finding backups:** list what's in `default_backup_roots()`, newest first, with the device name, iOS version, backup date and a lock icon if encrypted. That metadata comes from `Info.plist` / `Manifest.plist`, which aren't encrypted. Device names are personal data, so never log them. Also allow **"Choose another folder…"** for a backup that was moved, using a Rust-side folder picker (the dialog plugin, Rust-only, as with `save_file`; no new front-end permissions).

**To settle in step 1 (spike), before building UI:**
- **WAL:** does a backup ever include a non-empty `sms.db-wal` next to `sms.db`? Check what's on record for backups (and what `imessage-exporter` does). If it can, recent messages would be missing from `sms.db` alone. In that case, apply the WAL's committed frames to the in-memory image: a small pure function, tested with a synthetic WAL-mode DB. **Do not** fall back to temp files without asking the user (it would put message data on disk).
- **Messages in iCloud:** sources agree that **iCloud** backups leave messages out when Messages in iCloud is on, but none confirm what a **local** backup does. Expected: the local backup has `sms.db`, but it holds only the messages kept on the phone (old ones may have been offloaded, and "Keep Messages: 30 days / 1 year" deletes them). Handle an empty or thin result with the existing `BackupWithoutMessages` hint and the `NotEnough` screen, plus a plain explanation. The user confirms this on real data at the end (below).
- `crabapple`'s real API: lookup by domain + relative path, the in-memory decrypt, errors for a wrong password vs a damaged backup, and whether it can **encrypt** (for the fixture). Pin it exactly (`=0.4.8`). Run `cargo deny` (license and duplicate-crate checks) and `cargo tree -d` (no second `libsqlite3-sys`).
- `AddressBook.sqlitedb` schema (`ABPerson` names, `ABMultiValue` phones/emails by `property`): take it from public documentation and `crabapple`/forensics sources, **never from a real address book**.

**Scope:**
1. **`receipts-core`:**
   - a `backup` module (`list_backups`, `open_backup(path, password?) -> BackupData { messages: Connection, contacts: BackupContacts }`) behind the source adapter
   - `source::load` / `available_years` take an opened `Db` instead of a path, so `chat.db` and a backup share all the code after opening
   - friendly errors: wrong password, not a backup, still backing up / incomplete, too old, no Messages in this backup
2. **Data-path guard:** debug builds refuse `~/Library/Application Support/MobileSync` (as given and with symlinks resolved) unless `IMW_ALLOW_REAL_DATA=1`, which Claude never sets. They default to the fixture backups instead.
3. **`synth-db`:** also writes `fixtures/backup/` (unencrypted: `Manifest.db`, `Manifest.plist`, `Info.plist`, `Status.plist`, the hashed `sms.db` = the existing synthetic DB, and a synthetic `AddressBook.sqlitedb` built from `contacts.json`). It also writes `fixtures/backup-encrypted/` (password `fixture`, with **tiny PBKDF2 iteration counts** in the keybag so tests are fast). Use `crabapple` to encrypt if it can; otherwise write a test-only encryptor in `synth-db` and prove it by round-tripping through `crabapple`. Gitignored, like the other fixtures.
4. **Tauri commands:**
   - `list_backups()`
   - `pick_backup_folder()` (Rust-side dialog)
   - `open_backup(id, password?)`, returning metadata only: years and whether it's encrypted, never device data the UI doesn't need
   - `compute_stats` gains a `source: 'mac' | { backup: id }`
   
   Grant each command explicitly in `capabilities/default.json` and `build.rs`, as now.
5. **Onboarding:** Welcome gets a secondary **"Wrap an iPhone instead"**. The flow is:
   - **Back up your iPhone:** a guide with simple drawn steps: plug in, tap Trust, open Finder, pick the iPhone, "Back up all of the data on your iPhone to this Mac", optionally "Encrypt local backup", then Back Up Now and wait. Say plainly that it's the whole phone and can take a while. On someone else's Mac, recommend encrypting and deleting the backup afterwards.
   - **Full Disk Access**, as now
   - **Pick a backup**
   - **Password**, if it's encrypted. "Unlocking…" can take several seconds (Apple's key derivation is deliberately slow). Show a wrong-password message, and a short note that Apple can't recover a forgotten backup password.
   - **Setup** (year, words)
   - **Crunching**
   - **People**
   - **Home**
   
   Home and the end of the show carry a quiet **"Delete the backup when you're done"** with the Finder steps. "Who's this?" and every privacy option work unchanged.
6. **Copy: website, README and docs:**
   - lay page FAQ: "I don't have a Mac" now says you can borrow one and back up your iPhone to it; "My iPhone texts aren't showing" mentions the backup option
   - an install-page note
   - a tech-page section: how backup mode works, that only two files are read, that decryption happens in memory and nothing is written, and that the password is never stored
   - README
   - `docs/REAL_DATA_SMOKE_TEST.md` gets an iPhone-backup section
   
   First person singular (see memory: copy uses "I").
7. **CLAUDE.md privacy rules** already list the backup folder (added with this plan).

**Tests:**
- **Planted facts through a backup:** the stats from `fixtures/backup/` and `fixtures/backup-encrypted/` must **equal** the stats from `synthetic.db` plus `contacts.json`. This is the key invariant.
- **Encrypted backups:** a wrong password fails cleanly.
- **Bad backups:** missing `sms.db`, a legacy layout, and a non-backup folder each give a friendly error.
- **Listing:** backups are parsed and sorted, and encrypted ones are flagged.
- **Contacts:** `BackupContacts` matches `FakeContacts` names.
- **Guard:** refuses MobileSync paths as given and via a symlink.
- **Nothing written, nothing changed:**
  - the fixture folder's files keep their hashes and mtimes
  - no new files appear in the temp dir or the app's data dirs during a compute
- **Nothing logged:** no device name, password or contact text in logs (the existing log checks pattern).
- **WAL:** if the spike says it's needed, WAL application tests with a synthetic WAL-mode DB (committed vs uncommitted frames, salt changes).
- **Headless WebKit:** the new screens at app size, and the whole backup flow end to end against the fixture backups (debug build).

**Done when:**
- `pnpm verify` is green and the planted facts pass through both fixture backups.
- The user approves the new onboarding screens.
- A `/security-review` has run on the branch before merging (it handles passwords and a second data source).
- **The user's own real-data check** (release build, counts only) passes. The user backs up their own iPhone, ideally once unencrypted and once encrypted. The app should find it, unlock it, and give counts in line with the Mac's for the same year: the backup may have more (SMS) or fewer (offloaded messages). Then the user deletes the backup.

Then release **v0.2.0**, with an `-rc` dry run first.

### M10: Replay other years (a smoother flow)
**Why (user feedback, 2026-12-11):** people want to go back and look at earlier years, and today that's awkward:
- **The only way back is Start over.** It returns to Welcome, so every step runs again: Access → Contacts → Setup → Crunching → People.
- **Granted permissions are asked about again.** The Full Disk Access and Contacts screens appear on every pass, even when macOS already allows both.
- **Some steps have no Back.** People has none. NotEnough's "Back" goes to Home, which has no way to pick another year.
- **A new year forgets everything.** Typed names, people left out and the words option all have to be redone.
- **iPhone backups have to be unlocked again.** The backup closes once the stats are in (an M9 decision), so another year means re-entering the password and decrypting again.

**Goal:** after the first wrap, another year is **one choice on Home**. Permission screens appear only when something actually needs the user. Every screen before the show has a way back that doesn't lose work.

**Decisions** (recommended in planning; the user can veto before the build):
1. **Skip what's already settled.** Permissions are checked when a path is chosen, before switching screens, so nothing flashes. All of these are read from macOS each time, so they work across launches with nothing saved (§6).
   - **This Mac:** "Wrap my year" goes straight to **Setup** when Full Disk Access works and Contacts is already decided (granted or denied).
   - **Access** shows only when Full Disk Access is missing, or when there's no Messages history (it explains that case).
   - **Contacts** shows only while it's `notDetermined`. When it's `denied`, Setup shows one line: "Names are off because Contacts access is off. **Turn on**", which opens the Contacts screen.
   - **iPhone:** "Wrap an iPhone instead" goes straight to **Pick a backup** when access works and at least one backup exists, with a "How do I make a backup?" link to the guide. With no access it's Guide → Access → Pick, as now. With access but no backups it's the Guide.
2. **Home is the hub.**
   - It keeps Play and Export, and gains a **year switcher**: every available year for the current source, with the current one selected.
   - Picking a year wraps it with the **same choices**: words on/off, names typed and people left out, all carried over. It goes Crunching → Home, with no Setup.
   - "Change options" opens Setup (words option, year) with the current choices filled in.
   - "Start over" becomes **"Wrap something else"**, which goes to Welcome. Show it more quietly than the year switcher.
3. **Choices carry over within a source, in memory only.**
   - Typed names and people left out are keyed by `Person.key`, which stays the same across years for one source.
   - A new year computes with the carried `excludedPeople` from the start, so there's no second compute.
   - The **People** screen shows again only when the new year's top list has someone unnamed who hasn't been on a People screen this session.
   - Home gets **"Edit people"** to open People for the current year at any time (rename, leave out, or bring someone back).
   - Everything is cleared when the source changes, on Wrap something else, on demo, and on quit.
4. **Years already wrapped this session reopen instantly.** Computed stats are cached in memory (they're small), keyed by source + year + words option + the sorted left-out list. Renames are applied on read, so a rename never needs a recompute. The cache clears with the choices (3). Nothing is written to disk.
5. **An iPhone backup stays open until you leave it** (changes M9's "close once the final stats are in").
   - It now stays open while Home is on screen, so switching years needs no password and no decrypting. It closes on Wrap something else, demo, choosing another backup, quitting, or an explicit **"Close the backup"** on Home.
   - The cost is memory roughly the size of the phone's `sms.db` (0.1–2 GB) while the app is open on that backup.
   - The password is still never kept. Reopening after a close asks for it again.
   - Home's "Delete the backup when you're done" note stays.
6. **Back is a history, not hard-wired targets.** A small pure module (`src/lib/flow/nav.ts`) keeps the stack of screens actually shown.
   - Skipped screens never enter it, so Back can't land on a screen that would skip itself forward again.
   - Crunching and Error replace the top entry instead of being pushed.
   - Back pops to the previous screen, so Setup's Back goes to Welcome or Home, whichever led there.
   - **People gets a Back** (to the screen before the compute, keeping that screen's choices).
   - **Cancel** while crunching returns to where it came from. From Home, that means the previous year's stats are still there.
   - **NotEnough** gets "Pick another year", which goes to Home with the year switcher focused.
   - **Esc** goes back on every onboarding screen (Show already uses Esc for Home).
7. **Busy rule:** a cancelled compute still finishes in Rust (it can't be stopped). The year switcher and Setup's start button wait for it, as Setup does today.

**Scope:**
1. **`src/lib/flow/nav.ts`** (pure, tested):
   - the history stack (`push`, `replace`, `back`, `reset`)
   - `entryFor(path, access)`, which gives the first screen for "this Mac" or "iPhone" from the access check, Contacts status and backup count
2. **`src/lib/flow/session.ts`** (pure, tested):
   - the per-source choices (names, excluded, include text) and the stats cache with its key
   - `needsPeopleStep(stats, seen)`
   - `clear()`
3. **`App.svelte`:** use both modules in place of the hand-wired `onBack` lambdas and `lastRun` / `lastPeople` bookkeeping. Keep "try again" exactly as it works today. Stop closing the backup in `peopleDone` (decision 5).
4. **Screens:**
   - **Home:** year switcher, Edit people, Change options, Close the backup (backup only), Wrap something else. The demo shows none of these, only Back.
   - **Setup:** prefilled choices, the Contacts note, history-driven Back.
   - **People:** Back, prefilled names and exclusions, and a way to bring back someone left out.
   - **NotEnough:** "Pick another year".
   - **PickBackup:** the "How do I make a backup?" link.
   - **Crunching:** Cancel returns to its origin.
5. **Rust:** expected to need no changes. `access_status`, `list_backups`, `available_years` and `close_backup` already cover it. If something does need Rust, say why in the PLAN.md result.
6. **Copy:** the README's "using it" section, plus a website FAQ entry ("Can I see other years?"). First person singular. Gate the site copy on the release with the M10 changes, as M9 did (`site/build/config.ts`).

**Tests:**
- **`nav.ts`:**
  - entry screens for every combination of Full Disk Access (yes/no), Messages history (yes/no), Contacts (granted/denied/notDetermined/unknown) and backups (0/1+)
  - Back never lands on a skipped screen; Back after an error or cancel returns to the right place
  - a randomized walk with no stuck screen (every screen before the show can reach Welcome by Back)
- **`session.ts`:**
  - cache keys: the words option and exclusions split entries, renames don't
  - choices carry over between years and clear when the source changes
  - `needsPeopleStep` shows People only for unnamed people not seen before
- **App-level, in headless WebKit on the production build:** with `invoke` bridged to the core and fixtures, as in M9's flow test, under the app's CSP and a frozen `Object.prototype`:
  1. Permissions already granted: Welcome → Setup directly.
  2. Wrap 2026, then switch to 2025 on Home, then back to 2026 instantly (no second `compute_stats` call).
  3. A name typed in 2026 shows in 2025.
  4. Someone left out stays out in 2025 with only one compute.
  5. Cancel from Home keeps the 2026 stats.
  6. The encrypted fixture backup: unlock once, switch years with no password, then Close the backup, and switching asks for the password.
- **The existing "try again" tests still pass.**

**Checkpoint:** after scope items 1–4 work in the browser, **stop and show the user** screenshots of Home (Mac, backup, demo), Setup with the Contacts note, and People with Back. The user approves before the copy and tests are finished.

**Done when:**
- `pnpm verify` is green.
- The user approves the screens.
- `/code-review high` has run, plus `/security-review` (the backup now stays in memory longer).
- The user replays a few years on their own Mac and from an iPhone backup (release build).

**Result (2026-12-11):** all six scope items done; the user approved the screens at the checkpoint. Item 5 needed no Rust changes. Item 6: README "Other years" and the site FAQ "Can I see other years?", both behind the existing `iphone` release gate (≥ 0.2.0), so they appear with M9's copy. `pnpm verify` green (387 TS tests); 53 app-level checks pass in headless WebKit on the production build.
- `src/lib/flow/nav.ts`: the history (`push` returns to a screen already in it instead of stacking a copy; `replace`), Crunching/Error as overlays that sit on the stack without changing it (so Cancel/Esc return to the origin), `entryFor` / `afterAccess` / `afterGuide`. 
- `src/lib/flow/session.ts`: `Session` (choices, `seen`, years, the stats cache keyed by source + year + words + sorted left-out list) and `needsPeopleStep`. The first People step in a session always shows (it's also where people are left out); later ones only for unnamed top people not asked about yet.
- `App.svelte` uses both; `lastRun` / `lastPeople` became one `retryAction`. A new year's stats wait in `pending` while People shows, so Back from People drops them and Home keeps the old year. A closed encrypted backup asks for its password again and then carries on with the year chosen (`afterUnlock`); an unencrypted one just reopens inside the crunch.
- Screens: Home (year buttons, Edit people, Change options, Close the backup, Wrap something else), Setup (prefill, Contacts note, `fromBackup`/`years` props), People (Back, prefill, a "Left out" list to bring people back), NotEnough ("Pick another year"), PickBackup ("How do I make a backup?"), ErrorScreen (Back), Welcome (disabled while the permission check runs).
- Tests: `nav.test.ts` and `session.test.ts` (386 TS tests in all). App-level checks (53) ran in headless WebKit on the production build under the app's CSP and a frozen `Object.prototype`, with `invoke` mocked from `fixtures/demo-stats.json` (not bridged to Rust, since this milestone changes no Rust). They cover the six scenarios in the plan plus Esc, People's Back, Change options, NotEnough → Pick another year, and error → Try again/Back. The script lives in the session scratchpad, not the repo.
- **Code review fixes (2026-12-11, 2 important, 4 nits):** turning Contacts on drops the cached years (`contactsDone`); the permission checks drop a late answer if the user moved meanwhile (`afterCheck`); the year/words choice of an abandoned People step no longer reaches Change options (`draft` vs the committed year); the Home focus request is used once (`onFocused`); `backup/blocked` has a plain explanation; `retryAction` is cleared when an error or the password prompt is backed out of. The WebKit checks now number 60 (new ones for Contacts, a slow check plus Esc, the focus request and the abandoned People step; the `retryAction` fix is covered by reasoning only).
- Decision (user, 2026-12-11): "Close the backup" also forgets every year computed from it (`Session.forgetStats`); the choices stay. The year on screen stays until another is picked, and any other year, even one wrapped before, asks for the password.

**Release:** v0.2.0 isn't out yet, so I recommend shipping M9 and M10 together as **v0.2.0**: one onboarding change for users, one `-rc` test and one round of site copy. If v0.2.0 goes out first, M10 becomes v0.3.0.

---

## 9. Decision log
| Date | Decision |
|---|---|
| 2026-12-08 | Plain Svelte 5 SPA (no SvelteKit): a single-window app doesn't need routing or SSR. |
| 2026-12-08 | Engine in a pure `receipts-core` crate; Tauri is a thin shell. Lets us test without a window. |
| 2026-12-08 | Engine works on our own `NormMsg`, not imessage-database types. Lets us use hand-built test vectors and keeps the crate dependency in one module. |
| 2026-12-08 | Types: Rust → TS via ts-rs; WrappedStats is the only front-end data input; sections are nullable (null = hide). |
| 2026-12-08 | Text-derived stats are computed only when `include_text` is set (default off). Name redaction happens in TS `applyPrivacy` over the `people` table. |
| 2026-12-08 | Contacts via CNContactStore (objc2-contacts) with a permission prompt, not by reading AddressBook files. Matches "fallback if denied". |
| 2026-12-08 | Audio: synthesized SFX, ~~CC0 music only~~ (superseded 2026-12-09: the music is synthesized, see below); mixed with OfflineAudioContext for export. |
| 2026-12-08 | Versions seen: tauri 2.13.0, svelte 5.60, vite 8.4, pixi.js 8.23, mediabunny 1.66 (MPL-2.0) + @mediabunny/aac-encoder, imessage-database 5.0.1 (GPL-3.0+), objc2-contacts 0.3.2, gsap 3.15 (proprietary no-charge), animejs 5.0 (MIT). |
| 2026-12-08 | Name: **Read Receipts**, bundle id `io.github.reed08.readreceipts` (see §0 D1). |
| 2026-12-08 | No animation library: in-house stateless timeline (§5). GSAP's license conflicts with GPL. anime.js would work, but its own clock and mutable state fight the pure-function-of-t rule, and v5 is new. |
| 2026-12-08 | **M2 smoke test (R2), macOS 27.2 WKWebView:** `VideoEncoder` yes, `AudioEncoder` yes, Mediabunny `canEncodeVideo('avc')` yes (also 1080×1920 @ 30 fps), `canEncodeAudio('aac')` yes. Tauri stays. Keep the `@mediabunny/aac-encoder` fallback for older macOS (minimum is 14). |
| 2026-12-08 | Source reads with `Capabilities::without_derived_features()`: imessage-database's reply-count subquery scans `message` once per row when `thread_originator_guid` has no index (O(n²): 76 s on the 36k-row fixture). We don't use reply counts, filter codes, or recently-deleted rows. |
| 2026-12-08 | `attributedBody` writer: a minimal typedstream encoder that reproduces crabstep's text-only sample byte for byte, varying only the string and lengths; round-tripped through `Message::stream_rows`. Edit history plists store `d` as a real (imessage-database reads it with `as_real`). |
| 2026-12-08 | Tests generate the synthetic DB fresh into `CARGO_TARGET_TMPDIR`, so `cargo test` never depends on `pnpm synth`. `fixtures/demo-stats.json` is checked against the engine's output (`UPDATE_DEMO=1` rewrites it; `pnpm synth` does both) and also kept as an insta snapshot. |
| 2026-12-08 | Debug builds default to `fixtures/synthetic.db` and `fixtures/contacts.json` (no env var needed), with region `US`. Release builds use `~/Library/Messages/chat.db`, `CNContactStore` and the system locale's region. |
| 2026-12-08 | App commands are explicit in `src-tauri/build.rs` (`AppManifest::commands`) and granted one by one in `capabilities/default.json`; no plugins. `log_smoke` only prints in debug builds. |
| 2026-12-08 | JS lint for now = `svelte-check --fail-on-warnings` + `tsc`; Rust lint = `cargo fmt --check` + `clippy -D warnings`. ESLint deferred (revisit in M5 if wanted). |
| 2026-12-08 | Versions used: tauri 2.13.0 / tauri-build 2.8.0 / CLI 2.13.0, svelte 5.60, vite **8.4.1** (8.4.2 was published today and pnpm's release-age policy blocks it), vitest 5.1, TypeScript ~6.0 (create-vite's template; TS 7 exists), mediabunny 1.66.5, imessage-database =5.0.1, ts-rs 12, objc2-contacts 0.3.2, phonenumber 0.3 (Apache-2.0), emojis 0.9, unicode-segmentation 1. |
| 2026-12-08 | `dist/` contains `https://svelte.dev/e/…` strings (Svelte's error-message links; never fetched). The M5 CI URL grep must allow them. |
| 2026-12-08 | M2 code review (10 findings) fixed: tapback changes, locale regions, Night Owl from my messages only, real available years, chats without participant rows, no DB copy fallback, release build uses the system zone and newest real year, links excluded from word counts, tied contrasts hidden, symlink-aware guard. The synthetic DB now plants changed tapbacks (no removal row) and a 1:1 chat with no `chat_handle_join` rows; a mutation check confirmed the planted-facts test fails without each fix. `pnpm synth` now also updates the insta snapshot. |
| 2026-12-08 | **M3 slide contract additions:** `SlideInstance.duration` is authoritative (Top 3 vs Top 5 and live vs video differ); `SlideDef.duration` is nominal. Interactive beats use a `gate` `{opensAt, loopStart, loopEnd, prompt, choices, isOpen}`: while open, the player loops t inside the seamless `[loopStart, loopEnd]` stretch (no SFX cues allowed there); an answer or skip jumps to `loopEnd`. The viewer's answer is the only non-t state a slide may read. Video mode has no gates. |
| 2026-12-08 | Timeline rule for slides: tweens and `after` hooks never write the same property of the same object; nest a container when both are needed. Objects whose first tween starts late show that tween's `from` value earlier, so use `tl.set(obj, {alpha: 0}, 0)` for things that must be hidden until then. Look helpers (`popIn`, `riseIn`, `swingIn`, `exitTo`) tween from the object's layout position at call time. |
| 2026-12-08 | Live and export render the same 1080×1920 WebGL canvas (`preference: ['webgl']`, resolution 1); the live canvas is scaled with CSS. The progress bars and paused label are HTML (live-only chrome, never in the video). The canvas is `aria-hidden`; an `aria-live` region reads the slide's alt text, and sr-only buttons mirror an open gate's choices (keys 1–9 work too). |
| 2026-12-08 | Taps: left third = back (restart the slide if > 1.5 s in), else forward. During an open gate a tap on a choice answers it, any other right-side tap or →/space skips the guess (never the reveal). Hold > 200 ms pauses; `p`/`k` toggles pause; Esc goes home. |
| 2026-12-08 | `applyPrivacy`: replaces `key` (a phone/email) with `person-<id>` in every mode; non-Contacts people become "Friend N" in every mode but `full`; hidden-mode numbers follow Top 5 rank first (#2 = "Friend 2"), then id; group names are kept in `full`/`first` and become "Group chat N" in `initials`/`hidden`. The live demo uses `full`; export will default to `first` (`DEFAULT_NAME_MODE`). |
| 2026-12-08 | Fonts: Bricolage Grotesque and Inter variable TTFs from google/fonts (OFL, `src/assets/fonts/` with their OFL texts), declared with `@font-face` and awaited via `document.fonts.load` before the first frame. Not subset, so non-Latin names still get per-glyph system fallback. |
| 2026-12-08 | Pixi's bundle contains `http://www.pixijs.com/` (its console banner string, never fetched); add it to the M5 URL-grep allowlist next to the `svelte.dev/e/` links. |
| 2026-12-08 | **Audio:** every sound is synthesized with WebAudio on a `BaseAudioContext`, so the live show (`AudioContext`, unlocked by the Play click for WebKit's autoplay rules) and the export (`OfflineAudioContext`) share one code path. Noise is seeded. The placeholder music is a 4-chord loop at 104 BPM (replaced in M5 by the synthesized score, not CC0 tracks; see 2026-12-09). The export mix has a compressor so stacked cues don't clip. Keys: `m` mutes. |
| 2026-12-08 | **Exporter:** an offscreen 1080×1920 WebGL canvas (`preserveDrawingBuffer`), Mediabunny `CanvasSource` (avc, 10 Mb/s, keyframe every 2 s) and `AudioBufferSource` (aac, 192 kb/s) into MP4 with in-memory fast start. Audio is fed in 1 s slices a second ahead of the video so the muxer interleaves. Cancel uses an `AbortSignal`. The PNG is the same stage's `toBlob` (Top 5's last frame until M4's Summary Card). |
| 2026-12-08 | **AAC fallback:** `@mediabunny/aac-encoder` 1.66.5 (MPL-2.0, FFmpeg's AAC encoder in WASM, LGPL; GPL-compatible), loaded lazily only when `canEncodeAudio('aac')` is false. Its worker is served from the app via a Vite alias (`aac-encoder-worker?url`), because the CSP allows no `blob:` workers. **CSP change:** `script-src 'self' 'wasm-unsafe-eval'` (allows WASM compilation only; still no network, no eval). |
| 2026-12-08 | **Pixi under the app's security settings:** (1) `import 'pixi.js/unsafe-eval'` in `stage.ts` is required; without it Pixi uses `new Function` and the CSP blocks rendering. (2) Pixi bundles xmldom for its unused web-worker adapter; xmldom throws at load under Tauri's `freezePrototype` (it assigns `constructor` through a frozen prototype), so `vite.config.ts` aliases `@xmldom/xmldom` to `src/lib/engine/xmldom-stub.ts`. Both failures only appear in the real app, not in `pnpm dev:web`: test new dependencies under the CSP and a frozen `Object.prototype` (M5: automate this as a WebKit smoke test in CI). |
| 2026-12-08 | **Saving:** one Rust command, `save_file`, takes the bytes as a raw IPC body plus an `x-file-name` header, validates the name (plain name, `.mp4` or `.png` only), shows the native save dialog (`tauri-plugin-dialog` 2.9, used from Rust only; no dialog or fs permissions are granted to the front end) and writes only to the picked path. In `pnpm dev:web` it falls back to a browser download. |
| 2026-12-08 | Export screen defaults names to "First names only" and shows a live preview of the image for the chosen mode. Video and image use `applyPrivacy` output only. |
| 2026-12-08 | **After the user's own run (2 fixes):** (1) While the guess waited, the backdrop snapped back every 1.6 s (it ran on `t`, which loops), and the third choice's pop-in restarted each loop (the loop began before it settled). Fixes: an **ambient clock** (`seek(t, ambient)`; the player keeps it running through gate loops, the export passes `t`) drives background motion, and the live loop starts after all choices settle (`guessIn + 1.3`; the video cut is unchanged). Measured on a recording: frame-to-frame jumps of 6–8× normal motion at each loop before, none after. (2) Bubbles faded unevenly because body and tail were two overlapping fills; `bubble()` is now one outline, and the highlighted guess swaps layers instead of stacking. New tests: the frame at `loopEnd` equals `loopStart`, the backdrop follows `ambient` only, and the player's ambient clock is monotonic through a gate; both bugs fail them when reintroduced. |
| 2026-12-08 | **M3 code review (10 findings) fixed:** Space/Enter on a focused screen-reader guess button now chooses instead of skipping; gestures and unmuting never resume sound while the show is paused or ended (`LiveAudio` keeps a `paused` flag); Escape and a Back button work when the show fails to start; the mute badge follows the shared `LiveAudio` across visits; exporting with no highlight slides gives a clear message and the buttons are disabled; right/middle clicks don't navigate; a failed AAC-fallback load isn't cached; each slide's SFX go through their own bus, faded out when the slide changes or restarts; a preview finishing after leaving Export is dropped; Show stops an in-flight start-up when unmounted. Key and pointer handling moved to `src/lib/engine/input.ts` (tested); new tests for `LiveAudio` (fake AudioContext), the player's slide-start hook and the empty export. |
| 2026-12-08 | **Re-review of the fixes (7 findings) fixed:** `LiveAudio` no longer trusts `ctx.state` (it lags behind pending suspend/resume): every change goes through one serialized `sync()` that drives the context toward the wanted state, re-checks after each await, then starts the music if it should be playing (so mute/unmute while paused no longer loses the music). It starts at once when idle, keeping `resume()` inside the user's gesture. Old slides' SFX buses are disconnected on the audio clock (a silent source's `onended`), not a wall-clock timer. `Presses` follows only the first pointer (a second finger can't end a hold or tap); the same pointer pressing again resets, so a missed release can't lock input. The "handles its own keys" selector covers ARIA widgets, `summary`, editable text and tab stops. Show silences and stops the player before releasing a hold on unmount and ignores state after it; a stale preview failure no longer overwrites Export's message. The audio tests use a fake context whose state changes only when suspend/resume finish; the race, music and fade tests fail on the previous code. Checked in WebKit: hold + Escape leaves the context suspended; a key while paused keeps it suspended. |
| 2026-12-08 | **Second re-review (8 findings):** fixed the three independent ones: a lost touch hold no longer locks input (a new *primary* pointer starts over; touches get new ids, so the same-id rule wasn't enough); the "control handles its own key" check uses `matches()` on the focused element (not `closest()`), has no generic `[tabindex]` rule, and lets links take Enter but not Space; a good preview clears an earlier preview error (kept apart from save errors). The five live-audio findings were **not patched**: that fix had failed twice, so per CLAUDE.md it's written up for escalation (§10). |
| 2026-12-08 | **Live-audio redesign (replaces the queue of suspend/resume syncs):** pausing never touches the AudioContext's state. `unlock()` is the only thing that calls `resume()`; it's called only inside taps, key presses and clicks (the Play click first), is fire-and-forget, and returns `void`; nothing calls `suspend()`. Pause, hold, ended, mute and leaving the show are synchronous graph changes: a show-level gain fades to 0 (`setTargetAtTime`, ≈ 50 ms), the music source stops and its loop offset is kept (resume restarts the loop there; a new visit starts from 0), and the current SFX bus is dropped (sounds scheduled past the pause are lost on purpose). The music loop renders once, in the background, when the context is created; nothing awaits it, and it starts only if the show is audible when it's ready. SFX buses fade out on the audio clock while the show is audible; when it's silent or the context isn't running they're disconnected at once, and `stop()` (Show's unmount) disconnects everything immediately. The show starts "paused" from LiveAudio's point of view, so the first sound waits for the show's first state. Tests: a fake context that starts suspended and whose `resume()` can hang forever, a music render the test controls, bus counting, and a source-level check that App/Show call `unlock()` only from gesture handlers and never resume/suspend/await audio. |
| 2026-12-08 | **Review of the redesign (6 findings) fixed:** (1, 4) a hidden window no longer pauses the player (a tap couldn't unpause it); instead Show silences the sound while `document.hidden`, checked on every state change too, so a show that starts while hidden is silent, and it plays on when visible again. (2) Resuming before the paused music source has stopped (≈ 60 ms) takes over from it in phase instead of starting a second copy. (5) Fading music sources are tracked with the SFX buses, so leaving cleans them up too. (6) Leaving fades out and disconnects on the audio clock (at once if the context isn't running). (3) A moment after leaving, the context idles with a fire-and-forget `suspend()`, cancelled if the show comes back first; `unlock()` remembers the suspend and resumes inside the next Play click. Pausing still never suspends. |
| 2026-12-08 | **Second review of the audio commits (Sonnet, no serious findings; 2 minor bugs, 2 test gaps) fixed:** (1) leaving fades the old music source's own gain too, so Play within the ≈ 60 ms exit fade can't bring the old loop back under the new one; (2) `Player.load` reports the new state before firing t = 0 cues, so the live audio (which follows that state) no longer drops a slide's opening sound on the first slide or after ← on an ended show (no slide has a t = 0 cue yet; M4 slides may); (3) a test where a second `stop()` throws, as older WebKit may, covers the hand-over fallback; (4) the gesture test now tracks real scopes (named functions vs arrows, anonymous functions, effects, top level; comments and strings ignored) and has its own tests. Each new test fails when its fix is reverted. |
| 2026-12-08 | Kept Tauri over Electron. Electron's Chromium would remove the WebCodecs/AAC risk (R2), but it adds ~150 MB and a Node runtime. The Mediabunny AAC fallback covers the gap. Revisit only if the M2 smoke test shows VideoEncoder is unusable in WKWebView. |

| 2026-12-09 | **M4 slide kit:** simple slides build on `slides/kit.ts` (`buildSlide` = backdrop + entrance transition + length + instance; `k.kicker`, `k.countUp`, `k.ticks`). Top 5 keeps its own timeline code but uses the shared `transition`. Slides without a gate keep their beats inline and scale by `const s = live ? 1 : 0.6`; `video` lengths are the highlight budget. |
| 2026-12-09 | **Transitions:** one shared entrance (`look/motion.ts` `transition`: 0.3 s fade + a 0.55 s settle from 105%, fade only with reduced motion), inside each slide's own timeline so the export gets it. There is no exit tween: the next slide's entrance is the cut, and it keeps `exportStill`'s last frame intact. |
| 2026-12-09 | **Show flow:** The `Player` finds the bonus break itself: the last slide whose next slide has a different `section`. Reaching it by the clock or by → stops on the last main slide with `bonusPrompt` set; taps and → do nothing then, and only the "Want more?" buttons (`enterBonus()`, or Done) go on. Progress bars show the current section only (`PlayerState.section`). A show with no bonus slides ends on a "That's a wrap" Done button. Fewer than 200 messages (`enoughToWrap`) shows `NotEnough.svelte` instead of the show. |
| 2026-12-09 | **Shared slide tests:** `slides.test.ts` runs the same checks over `allSlides` (shuffled-seek determinism in both modes, lengths and cues, last frame readable under every name mode and with reduced motion, alt text, availability, highlight ≤ 60 s). It caught a real bug (`popped-off`'s shake offset stayed set when seeking back before the chart began). |
| 2026-12-09 | Copy: "Ghost" is "Playing it cool" and the reply race is exaggerated for the joke (labelled by the real medians under it); the slide kicker is "Reply speed". Moon crescent is a two-arc outline (`cut()` made a broken shape in Pixi). |

| 2026-12-09 | **M4 (b):** shared `slides/parts.ts` (`personCard`: avatar, tag, name, line, optional crown) and `slides/alt.ts` (`nameOf`, `pct`). Personality copy lives in `personality/archetypes.ts` (name, tagline, evidence sentence per archetype, all kind). The Summary Card shows up to six tiles (messages, words, #1, busiest day, top emoji, streak, with "days texting" as the always-present fallback) plus the personality; everything is in by ≈ 3 s so the last frame is the image. Highlight video = 58.8 s (personality 7 s, summary 6 s). |
| 2026-12-09 | **Bonus round:** `race` interpolates month-end totals (rank slots interpolate between the integer-month ranks, so it stays a pure function of t); `who-said-it-1…3` are one gated slide per round (`needsText`, `interactive`, no highlight), built by `buildWhoSaidIt(round)`; the gate loops a static 0.6 s stretch and the video cut just plays the reveal. Text slides hide without `includeText`; `smash` also needs ≥ 2 smashes. Bars drawn with rounded ends are redrawn per frame instead of scaled (scaling stretched the corners; fixed in slides 2, 7 and 8 too). |
| 2026-12-09 | **Gate taps:** briefly changed so an open guess swallowed misses (M4 review), then reverted at the user's request: the M3 rule stands. A tap that misses every choice goes to navigation (left third back, otherwise forward, which skips the guess); →/Space skip too. |
| 2026-12-09 | `backOut(0)` is not exactly 0 in floating point: gate by `progress(...) > 0` before using it as an on/off value (the who-said-it seam test caught it). |
| 2026-12-09 | **M5 flow:** the people step runs *after* the first compute, from the stats' own `people` table (no extra command). Names are keyed by `Person.key` so a recompute with exclusions keeps them; typed names live only in memory, are applied by `renamePeople` (marks the person matched so name modes treat them like a contact) and are dropped for anyone left out. Excluding people costs a second compute. `Home` is now the post-onboarding "ready" screen. |
| 2026-12-09 | **CI URL grep allowlist** (strings never fetched): `svelte.dev/e/`, `www.pixijs.com/`, `www.w3.org/`, `aomediacodec.github.io/`, `rolldown.rs/`, `www.webmproject.org/`. |
| 2026-12-09 | **M5 review fixes:** CI builds only the synthetic DB (`pnpm synth` rewrites the golden files, so it must not run before the tests that check them). The release workflow has separate signed and unsigned build steps, chosen by whether `APPLE_CERTIFICATE` is set. `open_privacy_settings(pane)` replaces `open_fda_settings` (a fixed enum of two panes). "Try again" repeats only a request made in the current pass: the remembered run is cleared on demo, cancel, start-over, entering Setup and reaching Home. Music noise grain uses `MusicNote.place` (the note's time in the whole score), so chunking doesn't change it. |
| 2026-12-09 | ESLint stays deferred: `svelte-check --fail-on-warnings` + `tsc` + clippy are the lint. |
| 2026-12-09 | **Music is synthesized and final; no CC0 tracks, no `src/assets/audio/LICENSES.md`.** The user tried to find CC0 tracks, found it hard, and prefers the synthesized sound as closer to the brand. |
| 2026-12-09 | **Music design** (`engine/score.ts`, pure data, unit-tested): C major because the reveal chime is a C major triad, so every reveal agrees with the music. The chords and bass never play B (the one note a semitone under the chime's C): G is voiced as an open G add9, Em7 drops its fifth. No held melody note sits a semitone above a chord tone. Melody and chords stay below 1 kHz (lead ≤ A5 = 880 Hz) and are low-passed; hats/shaker/crash are high-passed above 6 kHz; the clap is band-limited around 1.15 kHz. So the SFX (chime ≥ 1 kHz, tick 2.2 kHz, drumroll 1.8–2.4 kHz) sit in a gap. The motif is the **typing dots**: three quick repeated notes, then a longer one ("sent"), and a softer second voice answers, like a text conversation. 112 BPM with a light 16th swing. Sections (8 bars each): verse IV–V–iii–vi (floats, never lands on C), lift ii–iii–IV–V (pads, shaker, climbing line, tom fill), chorus I–V–vi–IV / I–V–IV–V (the dots hook every bar, lands on C), breather vi–IV–I–V (no drums for 4 bars, then the groove and a tom fill back into the verse). Energy comes from density, not level: the sections differ by about 1.5 dB. |
| 2026-12-09 | **Live loop:** the four sections, 32 bars = 68.6 s (about 4 passes in a 5-minute show, vs 9 s for the placeholder). It's rendered once in the background, as before, but in up to 8 frame-aligned pieces in parallel offline contexts, summed in order (the mixing rig is linear, so it's the same mix), each creating its notes' nodes lazily at a `suspend()` once a second and disconnecting finished notes. WebKit processes every connected node for the whole render, so one context with all ~1,300 notes took ~7 s; now ~0.3 s, and the music starts ~0.5 s after Play (headless WebKit). `suspend()` rounds up to a 128-frame quantum, so stops sit 10 ms early (a note right after a stop was being made late). One pass plus 4 s of tail is rendered and the tail is **folded** onto the start (`foldLoop`), which is exactly what the start sounds like on every later pass: the loop point is seamless and pause/resume can start anywhere. |
| 2026-12-09 | **Video music:** `videoScore(duration)` works for any length and any slides. The video always ends the same way: the chorus's last two bars (F, G) and a final C chord that lands `min(2.2 s, ¼ of the video)` before the end, rings, and fades to silence by the last frame. Earlier bars are taken from the loop counting back from the chorus's end, so a short video is just the chorus and today's 58.8 s cut opens with the breather's last two bars, then verse, lift, chorus. The tempo bends a few BPM (100–124, whole bars from 20 s up; 110.25 BPM for 58.8 s) so the final chord lands on a downbeat. Nothing depends on slide ids, order or count; a configurable video only has to pass its length. |
| 2026-12-09 | **Ducking under SFX** (`duckFor`, shared by live and export): pops, chimes, whooshes and blips dip the music 2–4 dB briefly (scaled by the cue's gain); ticks don't (they come in runs and would make it pump); a drumroll sinks it to 0.3 (−10.5 dB) as the roll builds, and it comes back as the reveal lands. Export: one gain curve (`duckCurve`) on the music. Live: `setTargetAtTime` on the playing music source's own gain; a deeper, longer dip already running is left alone, and `cutSfx()` (a new slide) lifts a dip that was cut off. **Machinery changes, all small:** `renderLoop` now calls `renderMusicLoop(ctx)` (chunked + folded) instead of rendering inline; `MUSIC_LEVEL` is 1 (was 0.8) so live and export music are at the same level; `play()` and `cutSfx()` call the duck. Pause/mute/leave, the loop offset and the in-phase hand-over are untouched; a pause replaces the source and its gain, so a dip can't outlive a pause (tested). Shared WebAudio helpers moved from `audio.ts` to `engine/synth.ts`. |
| 2026-12-09 | **Music levels** (measured in WebKit by Debug → "Check music", `lib/debug/musicCheck.ts`): loop peak −13.6 dBFS, RMS −28.5 dBFS (placeholder: −12.3 / −31), so it stays under the master compressor's knee and the SFX stay on top. Music energy is 29 dB down at 1–1.8 kHz and 39 dB down at 1.8–2.6 kHz; under a drumroll's loudest stretch the music is 33 dB below the roll in the roll's band and 4.5 dB below it overall. Mix with every SFX peaks at −2.7 dBFS (same as SFX alone). The exported 58.8 s highlight: peak −2.4 dBFS, RMS −23.8 dBFS, last 50 ms below −60 dBFS. |
| 2026-12-09 | **WebKit render precision (why "identical" means "to −100 dB"):** rendering the same score twice differs only by float noise (≈ −107 dB, from the reverb/echo). WebKit evaluates automation with lower time precision at large context times (a frequency sweep 68 s in runs ≈ 1 ms late), so the same note rendered at a different absolute time differs in phase but not in sound. Chunked rendering keeps context times under ~13 s. Seam and steady-state checks therefore compare 50 ms loudness envelopes, not samples. |
| 2026-12-09 | **M6:** a slide says `exportable: false` to stay out of videos and images (only Who Said It; `interactive` couldn't be the test, since Top 5 is interactive and exportable). The Export screen shows lengths without building slides, from `videoDuration`, or `videoLength(stats)` where the data changes it (Top 3 vs Top 5); a test builds every slide and checks they agree. The custom list is shown in video order (Summary at the bottom). Image file names use the slide title (`Read Receipts 2026 Glow up.png`). |
| 2026-12-09 | **M6 review (5 findings) fixed:** the user's own words can spell out a name, so `applyPrivacy` drops a signature phrase or smash containing a contact-name word the mode hides (any part in initials/hidden; all but first names in first-name mode). It can't catch nicknames or people outside the `people` table, so the checklist also warns. Presets never include `exportable: false` or `needsText` slides; each export's status and errors sit by its button; narrow windows get a thumbnail beside the image picker; a failed preview clears the old image. |
| 2026-12-09 | **Real-data smoke test passed** (user, release build): nothing failed. |
| 2026-12-09 | M7 added: `totals.people` ("texted N people"), 1:1 plus group chats where both sides spoke; shown on Year in Texts and the Summary card, no new slide. |
| 2026-12-09 | **M7:** the new planted group is appended after all random draws, so the rest of the synthetic year is unchanged. |
| 2026-12-09 | **M7 review (3 findings) fixed:** texting yourself no longer adds a person; the Summary card drops the People tile at 0; the debug screen's other count is "People in table". |
| 2026-12-09 | **Self-chats are dropped at load** (the user asked): my own handles are removed from the handle→person map, so they're in no stat, ranking or total. Not yet checked on real data: in the release install test, confirm nobody is missing and no "you" appears. |
| 2026-12-09 | M6 added: custom export (Highlight / Full show / Custom pick, image slide choice) after the real-data smoke test and before v0.1.0. It's cheap because every slide already has a video mode and the score fits any length. No other aspect ratios or reordering. |
| 2026-12-09 | v0.1.0 ships **unsigned** (sign later). The website explains "Open Anyway"; one build constant removes that step once signed. |
| 2026-12-09 | **M8 (to checkpoint):** pages are plain HTML with a tiny build-time template (`site/build/html.ts`: `<!--@if released-->`, `{{version}}`); `SIGNED` and the URLs are in `site/build/config.ts`; release data comes from `SITE_VERSION` + `SITE_DMG_BYTES` (neither = "Coming soon"). Relative `base`, so the build also works under a subfolder. **No font preload** (planned, then dropped): WebKit and Chromium need opposite `crossorigin` settings for it, so one of them downloaded both fonts twice; `font-display: swap` with metric-matched Arial fallbacks covers the layout shift. The summary card replaced the personality slide among the stills (the personality frame is mostly empty). |
| 2026-12-09 | **Copy is first person singular** ("I", not "we"): the user is a solo developer. |
| 2026-12-09 | **M8:** the demo mounts the app's `Show` unchanged and resizes it with CSS to leave room for a top bar and a hint. `pnpm build:site` ends with `site/scripts/check-site.mjs` (links and anchors resolve; only plain GitHub links may point off-site; bundles hold no unexpected URL), so verify, CI and the Pages deploy all run it. A `release: published` run happens on the tag, which the `github-pages` environment normally refuses, so `pages.yml` just re-dispatches itself on `main`. A failed release lookup (other than 404) fails the deploy instead of showing "Coming soon". The release workflow copies the built DMG to `Read-Receipts.dmg`, writes `SHA256SUMS.txt` and checks the app's signature. |
| 2026-12-09 | **M8 review (7 findings) fixed:** the demo's end card focuses an enabled control (not the disabled "coming soon"); any tag containing `-` is a prerelease, matching what the site build accepts; the demo has a sound button (touch screens have no `m` key), via a new `Show.toggleMute()` / `onMuted`; a show that fails to start leads to "The demo couldn't start", not the end card (`Show`'s `onFail`); the HTML fallback card is removed only after the demo mounts; the site check no longer accepts look-alike addresses; `pages.yml` also watches `svelte.config.js` and the root tsconfigs. |
| 2026-12-09 | M8 website: `site/` (Vite multi-page; plain HTML for content pages, the app's real `Show` for the demo), GitHub Pages via Actions, custom domain `readreceipts.reed920.xyz` (Cloudflare DNS, DNS-only CNAME). Download via the fixed-name latest-release asset so lay users never see GitHub. No analytics or third-party requests on the site either. |
| 2026-12-09 | Bundle id changed to **`xyz.reed920.readreceipts`** (reverse of the domain the user owns), before v0.1.0 so no user has grants under the old one. README's install step points at the website. |
| 2026-12-10 | **Release dry run `v0.1.0-rc.1`:** Release (10 min), CI and Website runs all green. The draft is marked prerelease, with `Read.Receipts_0.1.0_universal.dmg`, `Read-Receipts.dmg` (identical, 15.4 MB), `SHA256SUMS.txt` (matches) and a `Read.Receipts_universal.app.tar.gz` (tauri-action's default; harmless). Inspected without launching: bundle id `xyz.reed920.readreceipts`, version 0.1.0, min macOS 14.0, universal (x86_64 + arm64), ad-hoc signed with hardened runtime, the Contacts entitlement and usage string present, Gatekeeper rejects it (expected: unsigned). The live site still says Coming soon, and the latest-download link 404s until v0.1.0 is published (expected). |
| 2026-12-10 | **M9 planned: wrap an iPhone backup.** There's no way to read Messages on the iPhone itself or from a plugged-in iPhone without a backup, so a local Finder backup on any Mac is the source. `crabapple` (GPL-3.0+, same `rusqlite =0.41.1` as `imessage-database`) decrypts encrypted backups. Both files are read into memory (rusqlite `deserialize`); nothing is written to disk, and the backup is never changed or deleted by the app. Names come from the backup's address book, not the Mac's Contacts. Windows is out of scope. |
| 2026-12-10 | **v0.1.0 published** (unsigned). Releases keep only `Read-Receipts.dmg` + `SHA256SUMS.txt`: the release step deletes every other asset (tauri-action's versioned DMG and `.app.tar.gz`). |
| 2026-12-10 | **M9, reading a backup:** both files are read into a `Vec` (decrypted in place, so there's one copy) and handed to `sqlite3_deserialize` read-only; `MemoryDb` in `source.rs` owns the bytes and the connection together, and holds the only `unsafe`. Every connection, the live `chat.db` too, sets `temp_store = MEMORY`: SQLite would otherwise spill a large sort of message rows to a temp file. |
| 2026-12-10 | **M9, how long a backup stays open:** from unlock until the final stats, because leaving someone out computes again and the password isn't kept. Added `close_backup` for that; it also runs on back, cancel-while-opening, start over and demo. Backup errors cross IPC as codes (`backup/wrong-password`) that `flow/errors.ts` explains. |
| 2026-12-10 | **Svelte 5 gotcha:** in `onDestroy`, reading `$state` gives the value from *before* the update that destroys the component. The password screen's "still unlocking?" check read true after success and closed the backup it had just opened; use a plain variable for that (caught by the browser flow test). |
| 2026-12-10 | **M9 website copy is gated:** the iPhone text on the site appears only when the latest release is ≥ 0.2.0 (`hasIphoneBackup` in `site/build/config.ts`), so merging before releasing can't advertise it. |
| 2026-12-10 | **M9 reviews:** the security review found nothing; the code review's 8 findings are fixed, each Rust one with a test. A damaged `Manifest.plist` is `Damaged` on open (listing still tolerates it); an unreadable subfolder is skipped, and only an unreadable *root* means "needs Full Disk Access"; an unreadable address book is never fatal; a file the index lists but the disk lacks is `Incomplete`; backup phone numbers use the phone's region; permission errors offer "Allow access"; a hand-picked folder shows "Opening…". The site no longer says derived keys are wiped: crabapple leaves its intermediate PBKDF2 output (and, on a wrong password, the main key) in freed memory. |
| 2026-12-11 | **M10 planned: replay other years.** Home becomes the hub with a year switcher. Choices (names, people left out, words) carry across years in memory per source, computed stats are cached in memory, and permission screens show only when something needs the user. Back follows the screens actually shown. **Changes M9:** an iPhone backup now stays open (in memory) until the user leaves it or quits, so switching years needs no password; the password is still never kept. Recommended: ship M9 + M10 together as v0.2.0. |
| 2026-12-11 | **Signing:** a Developer ID Application certificate (made in Keychain Access; it needed Apple's Developer ID intermediate certificates installed before it counted as valid) and notarization with an app-specific password (`APPLE_ID`/`APPLE_PASSWORD`/`APPLE_TEAM_ID`), all as GitHub secrets. Tauri imports the certificate into a temporary keychain, signs the app and the DMG, and notarizes and staples only the app (checked in the bundler source), so the release workflow notarizes and staples the DMG itself with `notarytool`, then checks both with `stapler validate` and `spctl`. |
| 2026-12-11 | **Signed copy follows the release:** `SIGNED` became `isSigned(release)` (from `SIGNED_SINCE = '0.2.0'`, like `hasIphoneBackup`), so merging the signed copy early can't drop the "Open Anyway" step while 0.1.0 is still the download. Signed pages show 2 install steps (with "click Open" on the internet-download prompt), an "Updating from 0.1.0?" note and `faq-update`; the tech page shows an `spctl` check instead of the `xattr` command. |
| 2026-12-11 | **Updating from the unsigned 0.1.0 loses Full Disk Access and Contacts:** TCC ties a grant to the code signature, so the signed app is a new app to macOS. In the user's `v0.2.0-rc.1` test the Full Disk Access switch showed **off** (just switch it on again) and Contacts prompted again. The copy says that, and keeps − then + as the fallback for a switch that looks on but doesn't work. Signed updates after this keep their grants. |
| 2026-12-11 | **`v0.2.0-rc.1`, the first signed build:** notarization of the app and of the DMG `Accepted` in minutes; `spctl` accepts both (`source=Notarized Developer ID`), also on the downloaded asset. The user installed it over 0.1.0 from a browser download: no "Open Anyway", only the internet-download prompt; re-granting worked; replaying years worked on the Mac and from an iPhone backup. |

## 10. Next steps
**State (2026-12-11):** **v0.1.0 is out.** M1–M8 merged and pushed; M9 and M10 merged (not yet pushed or released); signing set up on `signing-v0.2.0`. The website (`https://readreceipts.reed920.xyz`) shows "Download for Mac · Version 0.1.0 · 15 MB"; the download link, `SHA256SUMS.txt`, the demo's end card and the tech page's checksum link all point at the release. Releases now keep only `Read-Receipts.dmg` and `SHA256SUMS.txt` (`release.yml` removes tauri-action's extra files).

**Possibly still open (unconfirmed by the user):**
1. Open the demo in Firefox once, and check a link pasted into Messages shows the preview image.
2. GitHub → profile Settings → Pages → **Add a verified domain** `reed920.xyz` (TXT record in Cloudflare; prevents domain takeover). The repo's Website field is already set.
3. Repo → About → a one-line description (currently empty).

**Next: release v0.2.0** (M9 iPhone backups + M10 replay + the first signed build). Version is bumped to 0.2.0 on `signing-v0.2.0`.
1. Merge `signing-v0.2.0` and push `main`. The site redeploys, but the iPhone, replay and signed copy stays hidden until 0.2.0 is the latest release.
2. Push the tag `v0.2.0-rc.1`. Check the run: "Notarize the DMG" says `Accepted` (an account's first notarizations can take hours) and "Check Gatekeeper accepts it" passes. Download `Read-Receipts.dmg` from the prerelease and check: it opens with only the "downloaded from the internet" prompt, no "Open Anyway"; `spctl --assess --verbose=2` on the installed app says `Notarized Developer ID`.
3. The user installs the rc over 0.1.0: Full Disk Access has to be re-granted (− then +; the Access screen and the FAQ say so); check Contacts names still show. Replay a few years on the Mac and from an iPhone backup (M10's last open item, if not already done).
4. Delete the rc (`gh release delete v0.2.0-rc.1 --cleanup-tag`), push `v0.2.0`, put in the release notes, publish. Then check the live site: 2 install steps, the iPhone and other-years FAQ, `faq-update`.
If the DMG step fails, the app inside is still notarized; the fallback is to drop the DMG notarization step (users may then see a warning when opening the DMG) and escalate.

**Later (not planned yet; start an Opus planning thread for any of these):**
- Ideas and bug reports from users (GitHub issues).

**Making a release:** bump `version` in `src-tauri/tauri.conf.json`, `package.json` and the workspace `Cargo.toml`, merge to `main`, push the tag `vX.Y.Z`, wait ~10 min, edit the draft's notes, and publish. The site updates itself. For risky changes, do an `-rc.N` dry run first (prereleases are ignored by the site), then delete it with `gh release delete vX.Y.Z-rc.N --cleanup-tag`.

On a fresh clone or another machine: `pnpm install && pnpm synth` first (the fixtures are gitignored except `demo-stats.json`; tests generate their own copy, but `pnpm tauri dev` reads `fixtures/synthetic.db`).

### Code orientation (from M3–M5)
- Screens: `src/App.svelte` switches the onboarding flow, Home, Show, Export and Debug. The debug screen (counts table, WebCodecs panel, "Check music") is `src/screens/Debug.svelte`, reachable from a dev-only link on Home.
- `pnpm dev:web` opens Home. Freeze-frame and loop URLs are documented at the top of `src/App.svelte` (`?slide=<id>&t=…&mode=video&pick=…&names=…&rm=1`, `?screen=export`).
- The show plays `availableSlides(mainShow, stats)`; the video exports `exportSlides(stats, selection)` back to back. The PNG is the last frame of the slide picked on the Export screen (Summary by default).
- Per-slide colours live in `themes` in `src/lib/look/tokens.ts`. Music: `engine/score.ts` (note data, video arrangement for any length) and `engine/music.ts` (instruments, mix).
- Screenshots for look checks: Playwright WebKit from the scratchpad (not a dependency), opening `?slide=<id>&t=<sec>` at 540×960.
- Demo data uses a fixed `now`, so it shows the full year; Top 5 is Avery, Jordan, Taylor, Casey, Sam; busiest day 2026-07-04.
- The by-ear audio and music checklists used for M3–M5 are in git history (`git show 92c01e6:PLAN.md`, §10) if a regression needs re-checking.

---

## 11. How we work (for the maintainer and future threads)
**Per milestone:** a new thread, started with "Read CLAUDE.md and PLAN.md, then do milestone N." It works on that milestone's branch, commits at checkpoints, keeps PLAN.md current, runs `pnpm verify`, then stops with a summary and a recommended model and effort for the next milestone, **recorded in §0 Status and §10**. The user reviews, merges, and starts the next thread.
**One writer at a time:** only one thread changes files in this checkout at a time. Review or fix threads start after the milestone thread has stopped.

| Work | Model, effort |
|---|---|
| M3 (template: engine, export, first slide; taste matters most) | Opus, high |
| M4 (remaining slides from the template; may be split into 2 threads) | Sonnet, medium |
| M5 (onboarding, docs, CI, release) | Sonnet, medium |
| M6 (custom export) | Sonnet, medium |
| M7 (people count) | Sonnet, medium |
| M8 (website) | Sonnet, high (look checkpoint with the user) |
| M9 (iPhone backup: decryption, a second data source, new onboarding) | Sonnet, high (Opus, high if the spike breaks a decision) |
| M10 (replay other years: navigation, session state, backup lifetime) | Sonnet, high |
| Fixes from the smoke test | Sonnet, medium (Opus, high if stuck) |
| Stuck: the same fix failed twice | Opus, high: diagnose, update PLAN.md, hand back |
| Change of direction (cut slides, new look) | Opus, medium, in a planning thread, not mid-build |
| `/code-review`, `/security-review` | Sonnet |

**Reviews before merging:** in a new thread, after the milestone thread stops.
- M2/M3: `/code-review high <branch>`, plus `/security-review` for anything that touches data or files.
- M4: `/code-review medium`, or skip it. Then `/simplify` after the slides are done.
- M5: `/code-review high` + a security audit (done). `/security-review` only sees a branch's unmerged changes, so run it before merging. No `ultra` (decided on cost).
- M9: `/code-review high` + `/security-review` (passwords, a second data source).
- M10: `/code-review high` + `/security-review` (the backup stays in memory longer).
- M6 and fix branches: `/code-review medium`; add `/security-review` if the change touches files, saving, data or permissions.
- Fix the real findings in the milestone thread and add a test for each. Re-review only the fixes, and only if they were substantial. Stop when a pass returns only nitpicks.

**User-only steps:** M8 the Pages, DNS and repo settings (§10); M3 look approval and playing the MP4; M4 copy/tone read-through; M5 the by-ear music check (all done); M6 approving the Export screen; for the release: the Apple Developer ID + signing secrets, the `rc` install test, and the one real-data smoke test on the user's own Mac (release build). No Claude thread ever touches real data.
