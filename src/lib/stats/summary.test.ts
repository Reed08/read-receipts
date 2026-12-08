import { describe, expect, it } from 'vitest'
import { demoStats } from './demo'
import { countsSummary } from './summary'

describe('countsSummary', () => {
  it('shows counts but never names, keys or text', () => {
    const s = demoStats()
    const out = JSON.stringify(countsSummary(s))
    for (const p of s.people) {
      expect(out).not.toContain(p.displayName)
      expect(out).not.toContain(p.key)
    }
    for (const g of s.groups) if (g.name) expect(out).not.toContain(g.name)
    if (s.signaturePhrase) expect(out).not.toContain(s.signaturePhrase.phrase)
    expect(out).toContain(s.totals.sent.toLocaleString('en-US'))
  })

  it('marks hidden sections', () => {
    const s = demoStats()
    s.streak = null
    const row = countsSummary(s).find((r) => r.label === 'Streak')
    expect(row?.value).toBe('hidden')
  })
})
