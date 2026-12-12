// The workflows can only really run on GitHub, so these check the rules the
// website depends on by reading the files.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { releaseFrom } from './config'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

describe('release.yml', () => {
  it('marks every tag with a suffix as a prerelease, so the site never picks one up', () => {
    // The site build refuses these, so none of them may become "latest".
    for (const tag of ['v0.1.0-rc.1', 'v0.2.0-beta.1', 'v1.0.0-alpha']) {
      expect(() => releaseFrom({ SITE_VERSION: tag, SITE_DMG_BYTES: '1' }), tag).toThrow()
    }
    const rules = [...read('.github/workflows/release.yml').matchAll(/^\s*prerelease: (.+)$/gm)].map((m) => m[1])
    // One for the signed build, one for the unsigned.
    expect(rules).toEqual(Array(2).fill("${{ contains(github.ref_name, '-') }}"))
  })

  it('notarizes and checks the DMG before uploading it as Read-Receipts.dmg', () => {
    const steps = [...read('.github/workflows/release.yml').matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1])
    const at = (name: string) => steps.indexOf(name)
    expect(at('Notarize the DMG')).toBeGreaterThan(at('Build, sign and notarize'))
    expect(at('Check Gatekeeper accepts it')).toBeGreaterThan(at('Notarize the DMG'))
    expect(at('Keep only Read-Receipts.dmg and checksums')).toBeGreaterThan(at('Check Gatekeeper accepts it'))
  })
})

describe('pages.yml', () => {
  const watched = [...read('.github/workflows/pages.yml').matchAll(/^ {6}- '([^']+)'$/gm)].map((m) => m[1])
  const redeploys = (file: string) =>
    watched.some((p) => (p.endsWith('/**') ? file.startsWith(p.slice(0, -2)) : file === p))

  it('redeploys when a file the site’s Vite config points at changes', () => {
    const used = [...read('site/vite.config.ts').matchAll(/path\('\.\.\/([^']+)'\)/g)].map((m) => m[1])
    expect(used).toContain('svelte.config.js')
    expect(used.filter((f) => !redeploys(f))).toEqual([])
  })

  it('redeploys when the TypeScript settings for the app’s sources change', () => {
    expect(['tsconfig.json', 'tsconfig.app.json'].filter((f) => !redeploys(f))).toEqual([])
  })
})
