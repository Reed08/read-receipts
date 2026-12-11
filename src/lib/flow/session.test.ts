import { describe, expect, it } from 'vitest'
import { demoStats } from '../stats/demo'
import type { WrappedStats } from '../stats/types'
import { askedAbout, needsPeopleStep, Session } from './session'

/** Demo stats where nobody is in Contacts, so every top person is unnamed. */
function unnamedStats(): WrappedStats {
  const s = demoStats()
  return { ...s, people: s.people.map((p) => ({ ...p, matchedContact: false })) }
}

describe('Session cache keys', () => {
  it('the words option and who’s left out split entries', () => {
    const s = new Session()
    s.use('mac')
    const base = s.key(2026, false, [])
    expect(s.key(2026, true, [])).not.toBe(base)
    expect(s.key(2026, false, ['a'])).not.toBe(base)
    expect(s.key(2025, false, [])).not.toBe(base)
  })

  it('the order of the left-out list doesn’t matter', () => {
    const s = new Session()
    s.use('mac')
    expect(s.key(2026, false, ['b', 'a'])).toBe(s.key(2026, false, ['a', 'b']))
  })

  it('renames never change a key (they’re applied on read, not recomputed)', () => {
    const s = new Session()
    s.use('mac')
    const before = s.key(2026, false, [])
    s.commitPeople({ names: { x: 'Mo' }, excluded: [], labels: {} }, [])
    expect(s.key(2026, false, [])).toBe(before)
  })

  it('keys differ between sources', () => {
    const a = new Session()
    a.use('mac')
    const b = new Session()
    b.use('backup-1')
    expect(a.key(2026, false, [])).not.toBe(b.key(2026, false, []))
  })

  it('hands back what was stored', () => {
    const s = new Session()
    s.use('mac')
    const stats = demoStats()
    s.store(s.key(2026, false, []), stats)
    expect(s.cached(s.key(2026, false, []))).toBe(stats)
    expect(s.cached(s.key(2025, false, []))).toBeUndefined()
  })
})

describe('Session choices', () => {
  it('carry over between years in the same source', () => {
    const s = new Session()
    s.use('mac')
    s.includeText = true
    s.commitPeople({ names: { k1: 'Mo' }, excluded: ['k2'], labels: { k2: 'Sam' } }, ['k1'])
    expect(s.use('mac')).toBe(false)
    expect(s.names).toEqual({ k1: 'Mo' })
    expect(s.excluded).toEqual(['k2'])
    expect(s.labels).toEqual({ k2: 'Sam' })
    expect(s.includeText).toBe(true)
  })

  it('clear when the source changes, and on clear()', () => {
    const s = new Session()
    s.use('mac')
    s.includeText = true
    s.years = [2026]
    s.commitPeople({ names: { k: 'Mo' }, excluded: ['z'], labels: { z: 'Z' } }, ['k'])
    s.store(s.key(2026, true, ['z']), demoStats())

    expect(s.use('backup-1')).toBe(true)
    expect([s.names, s.excluded, s.labels, s.includeText, s.years, s.seen]).toEqual([{}, [], {}, false, null, null])
    expect(s.cached(s.key(2026, true, ['z']))).toBeUndefined()

    s.commitPeople({ names: { a: 'A' }, excluded: [], labels: {} }, ['a'])
    s.clear()
    expect([s.source, s.names, s.seen]).toEqual([null, {}, null])
  })

  it('forgetStats drops the cache but keeps the choices', () => {
    const s = new Session()
    s.use('backup-1')
    s.commitPeople({ names: { k: 'Mo' }, excluded: ['z'], labels: { z: 'Z' } }, ['k'])
    s.store(s.key(2026, false, ['z']), demoStats())
    s.forgetStats()
    expect(s.cached(s.key(2026, false, ['z']))).toBeUndefined()
    expect([s.names, s.excluded]).toEqual([{ k: 'Mo' }, ['z']])
  })

  it('remembers a label only for people who are still left out', () => {
    const s = new Session()
    s.use('mac')
    s.commitPeople({ names: {}, excluded: ['a'], labels: { a: 'Avery', b: 'Bo' } }, [])
    expect(s.labels).toEqual({ a: 'Avery' })
  })
})

describe('needsPeopleStep', () => {
  it('always the first time in a session', () => {
    expect(needsPeopleStep(demoStats(), null)).toBe(true)
    expect(needsPeopleStep(unnamedStats(), null)).toBe(true)
  })

  it('later, only for unnamed people not asked about yet', () => {
    const stats = unnamedStats()
    const asked = askedAbout(stats)
    expect(asked.length).toBeGreaterThan(0)
    expect(needsPeopleStep(stats, new Set(asked))).toBe(false)
    expect(needsPeopleStep(stats, new Set(asked.slice(1)))).toBe(true)
  })

  it('never for people who are in Contacts', () => {
    const named = { ...demoStats(), people: demoStats().people.map((p) => ({ ...p, matchedContact: true })) }
    expect(askedAbout(named)).toEqual([])
    expect(needsPeopleStep(named, new Set())).toBe(false)
  })

  it('a person who is new this year brings the step back', () => {
    const stats = unnamedStats()
    const seen = new Set(askedAbout(stats))
    const ranked = stats.topPeople!.ranked
    // Someone who wasn't on the earlier People screen moves into the top list.
    const next = { ...stats, people: stats.people.map((p) => (p.id === ranked[0].personId ? { ...p, key: 'new-person' } : p)) }
    expect(needsPeopleStep(next, seen)).toBe(true)
  })
})
