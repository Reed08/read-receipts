# The website (`readreceipts.reed920.xyz`)

Static pages built with Vite from this folder. The plan is in [PLAN.md](../PLAN.md) §8, M8.

```sh
pnpm dev:site      # work on it at http://localhost:1430
pnpm build:site    # → site/dist, then checks links and that nothing loads from other sites
```

| Page | Source |
|---|---|
| `/` (for everyone) | `index.html`, plain HTML; `src/main.ts` adds small extras |
| `/demo/` | `demo/index.html` + `src/demo/Demo.svelte`, which plays the app's real slides on its demo data |
| `/tech/` | `tech/index.html`, plain HTML |

- **Rules:** no analytics, cookies, third-party scripts, fonts or embeds, and no network requests at runtime. The production build adds a Content Security Policy that only allows the site's own files.
- **Colours** are generated from `src/lib/look/tokens.ts` at build time (`build/tokens-css.ts`), and the fonts are the app's own files.
- **Switches** are in `build/config.ts`, and they follow the latest published release, so copy for a new version can be merged before it ships. `hasIphoneBackup` shows the iPhone copy from 0.2.0 (`IPHONE_SINCE`). `isSigned` drops the "Open Anyway" install step from 0.2.0, the first release signed and notarized by Apple (`SIGNED_SINCE`).
- **Download button:** reads "Coming soon" unless the build gets `SITE_VERSION` (like `v0.1.0`) and `SITE_DMG_BYTES`.

## Publishing

`.github/workflows/pages.yml` deploys on pushes to `main` that touch the site (or the slides it plays), when a release is published, and on demand. It reads the latest published release to fill in the download button.

## Media (`public/`)

The video, poster, slide stills and link-preview image are made from the demo data only (made-up people). To regenerate them, run `pnpm dev` in one terminal, then follow the steps at the top of [`scripts/make-assets.mjs`](scripts/make-assets.mjs).
