// Pure helpers for the "Who's this?" and "Leave people out" steps. Names typed
// here live in memory only and are never sent anywhere.

import type { Person, WrappedStats } from '../stats/types'

/** People in rank order: the Top 5 first, then the rest by id. */
export function rankedPeople(stats: WrappedStats): Person[] {
  const byId = new Map(stats.people.map((p) => [p.id, p]))
  const out: Person[] = []
  const seen = new Set<number>()
  for (const r of stats.topPeople?.ranked ?? []) {
    const p = byId.get(r.personId)
    if (p && !seen.has(p.id)) (seen.add(p.id), out.push(p))
  }
  for (const p of stats.people) if (!seen.has(p.id)) (seen.add(p.id), out.push(p))
  return out
}

/** Top people with no Contacts match, i.e. shown as a number or email. */
export function unnamedTop(stats: WrappedStats, limit = 5): Person[] {
  return rankedPeople(stats)
    .filter((p) => !p.matchedContact)
    .slice(0, limit)
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts.slice(0, 1)
  return letters.map((w) => Array.from(w)[0]?.toUpperCase() ?? '').join('') || '#'
}

/**
 * Apply names the user typed, keyed by `Person.key` (ids can change when the
 * stats are recomputed; keys don't). Blank names are ignored. A named person
 * counts as matched, so the name modes treat them like a contact.
 */
export function renamePeople(stats: WrappedStats, names: Record<string, string>): WrappedStats {
  const people = stats.people.map((p): Person => {
    const name = names[p.key]?.trim().slice(0, 40)
    if (!name) return p
    return {
      ...p,
      displayName: name,
      firstName: name.split(/\s+/)[0],
      initials: initialsOf(name),
      matchedContact: true,
    }
  })
  return { ...stats, people }
}
