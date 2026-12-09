import { describe, expect, it } from 'vitest'
import { demoStats } from './demo'
import { applyPrivacy, shortName, type NameMode } from './privacy'
import type { Person, WrappedStats } from './types'

function withPeople(people: Person[]): WrappedStats {
  const s = demoStats()
  return {
    ...s,
    people,
    topPeople: null, // numbering by rank has its own test
    groups: [
      { id: 0, name: "Avery's birthday", memberIds: [0, 1] },
      { id: 1, name: null, memberIds: [0, 2] },
    ],
  }
}

const avery: Person = {
  id: 0,
  key: '+12015550100',
  displayName: 'Avery Quinn',
  firstName: 'Avery',
  initials: 'AQ',
  matchedContact: true,
  colorIndex: 0,
}
const maryAnn: Person = {
  id: 1,
  key: 'mary@example.com',
  displayName: 'Mary Ann de la Cruz',
  firstName: 'Mary Ann',
  initials: 'MC',
  matchedContact: true,
  colorIndex: 1,
}
const unknown: Person = {
  id: 2,
  key: '+12015550142',
  displayName: '+1 (201) 555-0142',
  firstName: null,
  initials: '#',
  matchedContact: false,
  colorIndex: 2,
}
const noFirst: Person = { ...avery, id: 3, firstName: null, displayName: 'Prince' }

const stats = withPeople([avery, maryAnn, unknown, noFirst])
const names = (mode: NameMode) => applyPrivacy(stats, { names: mode }).people.map((p) => p.displayName)
const shorts = (mode: NameMode) => applyPrivacy(stats, { names: mode }).people.map(shortName)

describe('applyPrivacy', () => {
  it('keeps contact names in full mode, but still drops handles', () => {
    expect(names('full')).toEqual(['Avery Quinn', 'Mary Ann de la Cruz', '+1 (201) 555-0142', 'Prince'])
    expect(shorts('full')).toEqual(['Avery', 'Mary Ann', '+1 (201) 555-0142', 'Prince'])
  })

  it('shows first names, and never a phone number, in first-name mode', () => {
    expect(names('first')).toEqual(['Avery', 'Mary Ann', 'Friend 3', 'Prince'])
    expect(shorts('first')).toEqual(['Avery', 'Mary Ann', 'Friend 3', 'Prince'])
  })

  it('shows initials', () => {
    expect(names('initials')).toEqual(['AQ', 'MC', 'Friend 3', 'AQ'])
    const people = applyPrivacy(stats, { names: 'initials' }).people
    expect(people.every((p) => p.firstName === null)).toBe(true)
  })

  it('hides every name', () => {
    expect(names('hidden')).toEqual(['Friend 1', 'Friend 2', 'Friend 3', 'Friend 4'])
    const people = applyPrivacy(stats, { names: 'hidden' }).people
    expect(people.map((p) => p.initials)).toEqual(['F1', 'F2', 'F3', 'F4'])
  })

  it('numbers hidden friends by Top 5 rank first', () => {
    const s = demoStats()
    const out = applyPrivacy(s, { names: 'hidden' })
    const rankedNames = s.topPeople!.ranked.map((r) => out.people[r.personId].displayName)
    expect(rankedNames).toEqual(['Friend 1', 'Friend 2', 'Friend 3', 'Friend 4', 'Friend 5'])
    const all = out.people.map((p) => p.displayName)
    expect(new Set(all).size).toBe(all.length)
  })

  it('never passes on phone numbers or emails as keys', () => {
    for (const mode of ['full', 'first', 'initials', 'hidden'] as const) {
      const out = applyPrivacy(stats, { names: mode })
      const json = JSON.stringify(out.people)
      expect(json).not.toContain('+1201')
      expect(json).not.toContain('@example.com')
      expect(out.people.map((p) => p.key)).toEqual(['person-0', 'person-1', 'person-2', 'person-3'])
    }
  })

  it('treats group names like names', () => {
    const groups = (mode: NameMode) => applyPrivacy(stats, { names: mode }).groups.map((g) => g.name)
    expect(groups('full')).toEqual(["Avery's birthday", null])
    expect(groups('first')).toEqual(["Avery's birthday", null])
    expect(groups('initials')).toEqual(['Group chat 1', null])
    expect(groups('hidden')).toEqual(['Group chat 1', null])
  })

  it('is pure: the input is unchanged and other sections are shared', () => {
    const before = structuredClone(stats)
    const out = applyPrivacy(stats, { names: 'hidden' })
    expect(stats).toEqual(before)
    expect(out.topPeople).toBe(stats.topPeople)
    expect(out.people).not.toBe(stats.people)
  })

  it('works on the demo stats', () => {
    const out = applyPrivacy(demoStats(), { names: 'first' })
    expect(out.people[0].displayName).toBe('Avery')
    expect(out.people).toHaveLength(demoStats().people.length)
  })
})

describe('applyPrivacy and the user’s own words', () => {
  const phrased = (phrase: string, mode: NameMode) =>
    applyPrivacy({ ...stats, signaturePhrase: { phrase, count: 9, vsOthers: 5 } }, { names: mode }).signaturePhrase
      ?.phrase ?? null

  it('drops a phrase with a name the mode hides', () => {
    for (const mode of ['initials', 'hidden'] as const) {
      expect(phrased('love you avery', mode)).toBeNull()
      expect(phrased("Avery's the best", mode)).toBeNull()
      expect(phrased('ok quinn', mode)).toBeNull()
      expect(phrased('mary ann says', mode)).toBeNull()
    }
  })

  it('allows first names, but not last names, in first-name mode', () => {
    expect(phrased('love you avery', 'first')).toBe('love you avery')
    expect(phrased('classic quinn', 'first')).toBeNull()
    expect(phrased('hey cruz', 'first')).toBeNull()
  })

  it('keeps everything in full mode, and phrases without names in every mode', () => {
    expect(phrased('classic quinn', 'full')).toBe('classic quinn')
    for (const mode of ['full', 'first', 'initials', 'hidden'] as const) {
      // Whole words only: "annoying" doesn't contain Ann.
      expect(phrased('so annoying', mode)).toBe('so annoying')
    }
  })

  it('ignores accents', () => {
    const zoe = { ...avery, displayName: 'Zoë', firstName: 'Zoë' }
    const s = { ...withPeople([zoe]), signaturePhrase: { phrase: 'miss you zoe', count: 9, vsOthers: 5 } }
    expect(applyPrivacy(s, { names: 'hidden' }).signaturePhrase).toBeNull()
  })

  it('drops only the smashes that contain a name, and the section if none are left', () => {
    const smash = (text: string) => ({ text, length: text.length })
    const with2 = { ...stats, smashes: [smash('avery'), smash('sdkjfhsdkf')] }
    expect(applyPrivacy(with2, { names: 'hidden' }).smashes).toEqual([smash('sdkjfhsdkf')])
    expect(applyPrivacy({ ...stats, smashes: [smash('avery')] }, { names: 'hidden' }).smashes).toBeNull()
  })
})
