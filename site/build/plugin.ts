import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { DOWNLOAD_URL, hasIphoneBackup, isSigned, releaseFrom, REPO_URL, SITE_URL } from './config.ts'
import { megabytes, renderHtml } from './html.ts'
import { tokensCss } from './tokens-css.ts'

/** No remote anything: pages may only load their own files. Build only (dev needs inline styles). */
const CSP = "default-src 'self'; img-src 'self' data:; media-src 'self'"

const generated = fileURLToPath(new URL('../src/generated/', import.meta.url))

export function sitePlugin(): Plugin {
  const release = releaseFrom(process.env)
  const flags = { released: release !== null, signed: isSigned(release), iphone: hasIphoneBackup(release) }
  const values = {
    siteUrl: SITE_URL,
    repoUrl: REPO_URL,
    downloadUrl: DOWNLOAD_URL,
    version: release?.version ?? '',
    size: release ? megabytes(release.bytes) : '',
    steps: flags.signed ? '2' : '3',
  }
  return {
    name: 'read-receipts-site',
    buildStart() {
      mkdirSync(generated, { recursive: true })
      writeFileSync(`${generated}tokens.css`, tokensCss())
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const page = renderHtml(html, flags, values)
        if (ctx.server) return page
        return {
          html: page,
          tags: [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
        }
      },
    },
  }
}
