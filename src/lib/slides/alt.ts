// Small helpers the slides' alt-text functions share.

import { shortName } from '../stats/privacy'
import type { WrappedStats } from '../stats/types'

/** A person's short name for alt text, or "Someone" if the id is unknown. */
export function nameOf(s: WrappedStats, id: number): string {
  const p = s.people.find((x) => x.id === id)
  return p ? shortName(p) : 'Someone'
}

/** `0.42` → `42%`; anything that would round to 0 reads "under 1%". */
export function pct(rate: number): string {
  const v = Math.round(rate * 100)
  return v < 1 ? 'under 1%' : `${v}%`
}
