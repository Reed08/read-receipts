# CLAUDE.md: Read Receipts

macOS app that turns a year of iMessages into an animated recap. Bundle id `xyz.reed920.readreceipts`.

**Read `PLAN.md` first.** It has the decisions, current milestone, progress and next steps. Update it as you work.

## Privacy rules (hard, never break)
- No network at runtime: no fetch/XHR/WebSocket to remote hosts, no analytics, telemetry, crash reporting, remote fonts or auto-updater.
- Open `chat.db` read-only. Never write to the Messages or Contacts stores.
- **Never read the developer's real data.** Don't open, copy, `ls`, `sqlite3` or grep `~/Library/Messages`, `~/Library/Application Support/AddressBook`, `~/Library/Application Support/MobileSync` (iPhone backups), or call Contacts APIs during development. Use only the synthetic DB (`fixtures/`) and the fake contacts fixture. Never set `IMW_ALLOW_REAL_DATA`.
- Never log, print, panic with, or snapshot message text, names, phone numbers or emails. Log counts and timings only.
- iPhone backups (M9): read only, decrypt into memory only, never write message data to disk. Never store, log or return a backup password.
- Message-derived text (phrases, smashes, quotes) is off by default and is only emitted when `include_text` is on. Names can be hidden before export.

## Stack
Tauri 2 · Svelte 5 + TypeScript + Vite (no SvelteKit) · Rust (`imessage-database`) · PixiJS 8 · in-house timeline (no GSAP: license) · WebCodecs + Mediabunny (MP4). pnpm. GPL-3.0-or-later.

## Slides
Follow `docs/ADDING_A_SLIDE.md`. A slide's frame is a pure function of `t` (no `Math.random`, clocks or rAF); copy Top 5's determinism test. New front-end dependencies must work under the app's CSP and Tauri's frozen `Object.prototype` (see PLAN.md decision log), which `pnpm dev:web` doesn't enforce.

## Commands
- `pnpm verify`: everything that has to pass before you call anything done (types, lint, tests, build)
- `pnpm test` (vitest) · `pnpm check` (svelte-check + tsc) · `cargo test --workspace`
- `pnpm synth`: regenerate the synthetic DB, expected facts, fake contacts, fake iPhone backups (password `fixture`) and demo stats in `fixtures/` (run once after a fresh clone; also updates the insta snapshot)
- `pnpm gen:types`: regenerate `src/lib/stats/types.ts` after changing `crates/receipts-core/src/stats.rs`
- `pnpm dev:web`: slides in a browser with demo stats · `pnpm tauri dev`: app with the synthetic DB
- `pnpm dev:site` / `pnpm build:site`: the website in `site/` (see `site/README.md`)

## Workflow
- No subagents unless the user asks.
- Check current docs before using an API from memory.
- Run `pnpm verify` before saying anything is done, and report failures honestly.
- If the same fix fails twice, stop and write up the problem for escalation.
- Git: work on one branch per milestone (e.g. `m3-slide-export`), never directly on `main`. Commit at each checkpoint where the relevant tests pass. At the end of a milestone, `pnpm verify` must pass before the final commit. Merge to `main`, push or open PRs only when the user says so.
- Never commit `fixtures/` files other than `demo-stats.json`, build output, secrets, or anything derived from real data.
- At the end of each milestone: give a short summary, update PLAN.md, recommend a model and effort for the next milestone (record it in PLAN.md §0 and §10), then stop and wait. PLAN.md §11 describes the overall process.
