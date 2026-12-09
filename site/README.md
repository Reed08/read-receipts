# The website (`readreceipts.reed920.xyz`)

Static pages built with Vite from this folder. The plan is in [PLAN.md](../PLAN.md) §8, M8.

```sh
pnpm dev:site      # work on it at http://localhost:1430
pnpm build:site    # → site/dist
```

- **Rules:** no analytics, cookies, third-party scripts, fonts or embeds, and no network requests at runtime. The production build adds a Content Security Policy that only allows the site's own files.
- **Colours** are generated from `src/lib/look/tokens.ts` at build time (`build/tokens-css.ts`), and the fonts are the app's own files.
- **Switches** are in `build/config.ts`. `SIGNED = false` shows the "Open Anyway" install step; set it to `true` once releases are signed.
- **Download button:** reads "Coming soon" unless the build gets `SITE_VERSION` (like `v0.1.0`) and `SITE_DMG_BYTES`.

## Media (`public/`)

The video, poster and slide stills are made from the demo data only (made-up people). To regenerate them, run `pnpm dev` in one terminal, then follow the steps at the top of [`scripts/make-assets.mjs`](scripts/make-assets.mjs).
