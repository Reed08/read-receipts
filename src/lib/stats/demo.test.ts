import { describe, expect, it } from 'vitest'
import { demoStats } from './demo'
import type { ArchetypeId, LaughKind } from './types'

const ARCHETYPES: ArchetypeId[] = [
  'nightOwl',
  'earlyBird',
  'instantReplier',
  'paragraphWriter',
  'rapidFire',
  'emojiArtist',
  'conversationStarter',
  'groupChatHero',
  'hypeReactor',
  'steadyTexter',
]
const LAUGHS: LaughKind[] = ['lol', 'lmao', 'haha', 'crying', 'skull', 'hahaTapbacks']

describe('demo stats', () => {
  const s = demoStats()

  it('is synthetic demo data', () => {
    expect(s.meta.demo).toBe(true)
    expect(s.meta.year).toBe(2026)
    // Fake numbers only: every phone key is a 555-01xx number.
    for (const p of s.people) {
      if (p.key.startsWith('+')) expect(p.key).toMatch(/^\+1201555\d{4}$/)
    }
  })

  it('uses only known enum values', () => {
    expect(ARCHETYPES).toContain(s.personality.primary)
    for (const t of s.personality.traits) expect(ARCHETYPES).toContain(t)
    if (s.laughs) expect(LAUGHS).toContain(s.laughs.winner)
  })

  it('refers only to people and groups that exist', () => {
    const ids = new Set(s.people.map((p) => p.id))
    s.people.forEach((p, i) => expect(p.id).toBe(i))
    for (const r of s.topPeople?.ranked ?? []) expect(ids.has(r.personId)).toBe(true)
    for (const g of s.groups) for (const m of g.memberIds) expect(ids.has(m)).toBe(true)
    if (s.groupMvp) expect(s.groups[s.groupMvp.groupId]).toBeDefined()
    if (s.busiestDay) expect(s.busiestDay.daily).toHaveLength(365)
  })

  it('returns a fresh copy each time', () => {
    const a = demoStats()
    a.totals.sent = -1
    expect(demoStats().totals.sent).not.toBe(-1)
  })
})
