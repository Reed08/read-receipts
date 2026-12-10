// The project website (PLAN.md §8, M8): static pages built from `site/`.
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'
import { sitePlugin } from './build/plugin.ts'

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  root: path('.'),
  // Relative URLs, so the build works at the domain root or under a subfolder.
  base: './',
  plugins: [sitePlugin(), svelte({ configFile: path('../svelte.config.js') })],
  resolve: {
    // As in the app: Pixi's web-worker adapter drags in an XML parser nothing uses.
    alias: [{ find: /^@xmldom\/xmldom$/, replacement: path('../src/lib/engine/xmldom-stub.ts') }],
  },
  server: { port: 1430 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    // The CSP has no `data:` for fonts, and the polyfill would call fetch().
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: { main: path('index.html'), demo: path('demo/index.html'), tech: path('tech/index.html') },
    },
  },
})
