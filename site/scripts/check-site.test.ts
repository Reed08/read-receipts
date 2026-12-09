import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error: a plain Node script without types
import { checkSite } from './check-site.mjs'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

function problems(files: Record<string, string>): string[] {
  const root = mkdtempSync(join(tmpdir(), 'rr-check-'))
  dirs.push(root)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return checkSite(root)
}

describe('checkSite', () => {
  it('accepts working links, anchors, GitHub links and the site’s own preview address', () => {
    expect(
      problems({
        'index.html':
          '<meta property="og:image" content="https://readreceipts.reed920.xyz/og.jpg"><a href="./demo/">d</a><a href="#top" id="top">t</a><a href="./tech/#privacy">p</a><a href="https://github.com/Reed08/read-receipts">g</a>',
        'demo/index.html': '<a href="../">home</a><a href="../#top">top</a>',
        'tech/index.html': '<h2 id="privacy">x</h2><code>http://ipc.localhost</code>',
        'og.jpg': '',
        'assets/a.js': '"https://svelte.dev/e/some_error"',
      }),
    ).toEqual([])
  })

  it('reports broken files and missing anchors', () => {
    const found = problems({ 'index.html': '<img src="./nope.jpg"><a href="#gone">x</a><a href="./demo/">d</a>' })
    expect(found).toHaveLength(3)
  })

  it('is not fooled by addresses that only start like the allowed ones', () => {
    for (const url of [
      'https://readreceipts.reed920.xyz.example.com/t',
      'https://readreceipts.reed920.xyz@example.com/t',
      'https://github.com/Reed08/read-receipts-other',
    ]) {
      expect(problems({ 'a.js': `fetch("${url}")` }), url).toHaveLength(1)
    }
    for (const url of [
      'https://readreceipts.reed920.xyz',
      'https://readreceipts.reed920.xyz/og.jpg',
      'https://github.com/Reed08/read-receipts',
      'https://github.com/Reed08/read-receipts/releases',
      'https://github.com/Reed08/read-receipts#build-from-source',
    ]) {
      expect(problems({ 'a.js': `"${url}"` }), url).toEqual([])
    }
  })

  it('refuses anything loaded from another site', () => {
    for (const html of [
      '<script src="https://example.com/a.js"></script>',
      '<img src="https://github.com/x.png">',
      '<link rel="stylesheet" href="//fonts.example.com/a.css">',
      '<a href="https://example.com">x</a>',
    ]) {
      expect(problems({ 'index.html': html }), html).toHaveLength(1)
    }
    expect(problems({ 'a.js': 'fetch("https://example.com/track")' })).toHaveLength(1)
    expect(problems({ 'a.css': '@font-face{src:url(//example.com/f.woff)}' })).toHaveLength(1)
  })
})
