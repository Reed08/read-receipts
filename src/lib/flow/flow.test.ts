import { describe, expect, it } from 'vitest'
import { demoStats } from '../stats/demo'
import { friendlyError } from './errors'
import { backupDetail, defaultYear } from './flow'
import { rankedPeople, renamePeople, unnamedTop } from './people'

describe('people helpers', () => {
  const stats = demoStats()

  it('ranks the Top 5 first, then everyone else once', () => {
    const ranked = rankedPeople(stats)
    expect(ranked.slice(0, 5).map((p) => p.id)).toEqual(stats.topPeople!.ranked.map((r) => r.personId))
    expect(new Set(ranked.map((p) => p.id)).size).toBe(stats.people.length)
  })

  it('renames in memory, ignoring blanks, and marks the person as matched', () => {
    const p = unnamedTop({ ...stats, people: stats.people.map((x) => ({ ...x, matchedContact: false })) })[0]
    const out = renamePeople(
      { ...stats, people: stats.people.map((x) => ({ ...x, matchedContact: false })) },
      { [p.key]: '  Mo Salah ', nope: 'x' },
    )
    const q = out.people.find((x) => x.id === p.id)!
    expect([q.displayName, q.firstName, q.initials, q.matchedContact]).toEqual(['Mo Salah', 'Mo', 'MS', true])
    expect(renamePeople(stats, { [p.key]: '   ' })).toEqual(stats)
  })
})

describe('defaultYear', () => {
  it('prefers the current year, else the newest', () => {
    expect(defaultYear([2026, 2025], 2026)).toBe(2026)
    expect(defaultYear([2025, 2023], 2026)).toBe(2025)
    expect(defaultYear([], 2026)).toBeNull()
  })
})

describe('friendlyError', () => {
  it('classifies the core errors', () => {
    expect(friendlyError('no permission to read the Messages database (Full Disk Access)').kind).toBe('permission')
    expect(friendlyError('the Messages database was not found').kind).toBe('missing')
    expect(friendlyError('the Messages database is busy right now; try again in a moment').kind).toBe('busy')
    expect(friendlyError("this Messages database format isn't supported yet: x").kind).toBe('unsupported')
    expect(friendlyError(new Error('boom')).kind).toBe('other')
  })
})

describe('backup errors', () => {
  it('explains every code the app can send', () => {
    const codes = [
      'not-a-backup',
      'incomplete',
      'too-old',
      'no-messages',
      'password-required',
      'wrong-password',
      'damaged',
      'unsupported',
      'closed',
      'blocked',
    ]
    const titles = codes.map((c) => {
      const e = friendlyError(`backup/${c}`)
      expect(e.kind, c).toBe('backup')
      expect(e.body).not.toContain('backup/')
      return e.title
    })
    expect(new Set(titles).size).toBe(codes.length)
  })

  it('sends a permission problem to the Full Disk Access buttons', () => {
    expect(friendlyError('backup/no-access').kind).toBe('permission')
  })

  it('does not treat unknown or built-in names as codes', () => {
    expect(friendlyError('backup/nonsense').kind).toBe('other')
    expect(friendlyError('constructor').kind).toBe('other')
  })
})

describe('backupDetail', () => {
  it('shows what the backup says about itself, and nothing else', () => {
    expect(backupDetail({ iosVersion: '18.1', lastBackup: '2026-12-05T12:00:00Z' })).toBe(
      'iOS 18.1 · backed up Dec 5, 2026',
    )
    expect(backupDetail({ iosVersion: '18.1', lastBackup: null })).toBe('iOS 18.1')
    expect(backupDetail({ iosVersion: null, lastBackup: 'not a date' })).toBe('')
  })
})
