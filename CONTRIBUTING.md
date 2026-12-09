# Contributing

Thanks for helping. Two rules come first, because this app handles people's private messages.

## Privacy rules (hard)

- **No network at runtime.** No fetch/XHR/WebSocket to remote hosts, analytics, telemetry, crash reporting, remote fonts or auto-updater.
- **Read-only.** Never write to the Messages or Contacts stores.
- **Never use your real data while developing.** Don't point the app, tests or scripts at `~/Library/Messages` or your address book, and never set `IMW_ALLOW_REAL_DATA`. Use the synthetic database (`pnpm synth`) and the fake contacts fixture. Debug builds refuse the real paths anyway.
- **Never log, print, panic with or snapshot message text, names, phone numbers or emails.** Log counts and timings only.
- Text derived from messages is off by default and only produced when `include_text` is on.

## Setup

```sh
pnpm install
pnpm synth
pnpm verify
```

`pnpm verify` is the bar for any change: svelte-check + tsc, vitest, rustfmt, clippy, `cargo test --workspace`, a front-end build and a Tauri build. After changing `crates/receipts-core/src/stats.rs`, run `pnpm gen:types`.

## Adding a slide

Follow [docs/ADDING_A_SLIDE.md](docs/ADDING_A_SLIDE.md). A slide's frame must be a pure function of time (no `Math.random`, clocks or rAF); copy Top 5's determinism test.

New front-end dependencies must work under the app's Content Security Policy and Tauri's frozen `Object.prototype`, which `pnpm dev:web` doesn't enforce, so test them in `pnpm tauri dev`. Dependencies must be GPL-3.0-compatible (`pnpm check:licenses`, `cargo deny check licenses`).

## Real-data smoke test

Before a release, the maintainer runs a manual check on their own Mac: [docs/REAL_DATA_SMOKE_TEST.md](docs/REAL_DATA_SMOKE_TEST.md). Contributors and AI assistants never do this.

## Pull requests

Keep them focused, with tests for new behavior, and make sure `pnpm verify` passes.
