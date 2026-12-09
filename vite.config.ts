import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

// The AAC fallback's worker, served from the app (the CSP allows no blob:
// workers). The package only exports its main module, hence the alias.
const aacWorker = fileURLToPath(
  new URL('./node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js', import.meta.url),
)

// Tauri expects a fixed dev port; the webview is WebKit (macOS 14+).
export default defineConfig({
  plugins: [svelte()],
  resolve: {
    // A regex so the `?url` query survives (string aliases don't match it).
    alias: [
      { find: /^aac-encoder-worker(\?url)?$/, replacement: `${aacWorker}$1` },
      // Pixi's web-worker adapter imports xmldom, which breaks under Tauri's
      // frozen Object.prototype; we never use that adapter.
      { find: /^@xmldom\/xmldom$/, replacement: fileURLToPath(new URL('./src/lib/engine/xmldom-stub.ts', import.meta.url)) },
    ],
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/target/**', '**/crates/**'] },
  },
  build: {
    target: 'safari17',
    sourcemap: false,
  },
  test: {
    include: ['src/**/*.test.ts', 'site/**/*.test.ts'],
    environment: 'node',
  },
})
