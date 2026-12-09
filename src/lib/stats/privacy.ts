// Name privacy for the show and exports (PLAN.md §6). Pure: returns a new
// WrappedStats with the `people` and `groups` tables rewritten; everything
// else refers to people by id, so it follows automatically. The exception is
// the user's own words (signature phrase, smashes), which can spell a name
// out: those are dropped when they contain one the mode hides.

import type { GroupChat, Person, WrappedStats } from './types'

export type NameMode = 'full' | 'first' | 'initials' | 'hidden'

export const NAME_MODES: { id: NameMode; label: string }[] = [
  { id: 'full', label: 'As in Contacts' },
  { id: 'first', label: 'First names only' },
  { id: 'initials', label: 'Initials' },
  { id: 'hidden', label: 'Hidden ("Friend 1")' },
]

/** The default before export. */
export const DEFAULT_NAME_MODE: NameMode = 'first'

export interface PrivacyOptions {
  names: NameMode
}

/**
 * "Friend N" numbers: the Top 5 first, in rank order (so #2 is "Friend 2"),
 * then everyone else by id. Stable for the whole show.
 */
function friendNumbers(stats: WrappedStats): Map<number, number> {
  const order = [...(stats.topPeople?.ranked.map((r) => r.personId) ?? []), ...stats.people.map((p) => p.id)]
  const numbers = new Map<number, number>()
  for (const id of order) if (!numbers.has(id)) numbers.set(id, numbers.size + 1)
  return numbers
}

/**
 * Without a Contacts match the display name is a formatted phone number or
 * email, so every mode but `full` replaces it with "Friend N".
 */
function personName(p: Person, mode: NameMode, friend: string): string {
  if (mode === 'full') return p.displayName
  if (mode === 'hidden' || !p.matchedContact) return friend
  if (mode === 'initials') return p.initials === '#' ? friend : p.initials
  return p.firstName?.trim() || p.displayName.split(/\s+/)[0] || friend
}

function groupName(g: GroupChat, mode: NameMode): string | null {
  if (g.name === null) return null
  // A chat title may contain people's names ("Avery's birthday"), so only the
  // two name-showing modes keep it.
  return mode === 'full' || mode === 'first' ? g.name : `Group chat ${g.id + 1}`
}

/** Lowercase words without accents, so "zoe's" matches "Zoë". */
function words(text: string): string[] {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/**
 * The words of contact names that `mode` doesn't show: every part of every
 * name, except that `first` mode shows first names. Nicknames and people who
 * aren't in the table can't be recognised, so the Export screen also warns.
 */
function hiddenNameWords(people: Person[], mode: NameMode): Set<string> {
  if (mode === 'full') return new Set()
  const contacts = people.filter((p) => p.matchedContact)
  const parts = contacts.flatMap((p) => words(`${p.displayName} ${p.firstName ?? ''}`))
  // Single letters (a middle initial) would match ordinary words.
  const hidden = new Set(parts.filter((w) => w.length > 1))
  if (mode === 'first') {
    for (const p of contacts) for (const w of words(personName(p, mode, ''))) hidden.delete(w)
  }
  return hidden
}

export function applyPrivacy(stats: WrappedStats, opts: PrivacyOptions): WrappedStats {
  const mode = opts.names
  const numbers = friendNumbers(stats)
  const people = stats.people.map((p): Person => {
    const n = numbers.get(p.id) ?? p.id + 1
    const name = personName(p, mode, `Friend ${n}`)
    return {
      ...p,
      // The key is a phone number or email: the show never needs it.
      key: `person-${p.id}`,
      displayName: name,
      firstName: mode === 'full' ? p.firstName : mode === 'first' ? name : null,
      initials: mode === 'hidden' || !p.matchedContact ? `F${n}` : p.initials,
    }
  })
  const groups = stats.groups.map((g): GroupChat => ({ ...g, name: groupName(g, mode) }))
  const hidden = hiddenNameWords(stats.people, mode)
  const safe = (text: string) => !words(text).some((w) => hidden.has(w))
  const signaturePhrase = stats.signaturePhrase && safe(stats.signaturePhrase.phrase) ? stats.signaturePhrase : null
  const smashes = stats.smashes?.filter((s) => safe(s.text)) ?? null
  return { ...stats, people, groups, signaturePhrase, smashes: smashes?.length ? smashes : null }
}

/** The short name slides show for a person (first name where we have one). */
export function shortName(p: Person): string {
  return p.firstName ?? p.displayName
}
