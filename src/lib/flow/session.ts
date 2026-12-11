// What the app remembers while it's open, for one source (this Mac, or one
// iPhone backup): the choices that carry from year to year, and the stats
// already computed. In memory only; nothing here is ever written anywhere
// (PLAN.md §6). It's cleared when the source changes, on "Wrap something else",
// on the demo, and when the app quits.

import type { WrappedStats } from '../stats/types'
import { unnamedTop } from './people'

/** What the People step hands back. All keyed by `Person.key`, which is stable across years. */
export interface PeopleChoices {
  names: Record<string, string>
  excluded: string[]
  /** A name to show for each left-out person, who isn't in the stats to look up. */
  labels: Record<string, string>
}

export class Session {
  /** `'mac'` or a backup's id. `null` until a path is chosen. */
  source: string | null = null
  includeText = false
  names: Record<string, string> = {}
  excluded: string[] = []
  labels: Record<string, string> = {}
  /** People who've been on a People screen. `null` until the first one. */
  seen: Set<string> | null = null
  /** The years for this source, once known. */
  years: number[] | null = null
  /** Raw (not renamed) stats, by `key()`. Renames are applied on read. */
  private cache = new Map<string, WrappedStats>()

  /** Start on a source. A different one from before clears everything; returns whether it did. */
  use(source: string): boolean {
    if (this.source === source) return false
    this.clear()
    this.source = source
    return true
  }

  clear() {
    this.source = null
    this.includeText = false
    this.names = {}
    this.excluded = []
    this.labels = {}
    this.seen = null
    this.years = null
    this.cache.clear()
  }

  /** Drop the computed stats but keep the choices (a closed backup's years are forgotten with it). */
  forgetStats() {
    this.cache.clear()
  }

  /**
   * The cache key. The words option and who's left out change what's computed,
   * so they split entries; names don't, since they're applied afterwards.
   */
  key(year: number, includeText: boolean, excluded: readonly string[]): string {
    return JSON.stringify([this.source, year, includeText, [...excluded].sort()])
  }

  cached(key: string): WrappedStats | undefined {
    return this.cache.get(key)
  }

  store(key: string, stats: WrappedStats) {
    this.cache.set(key, stats)
  }

  /** Remember the People step's answer, and that it showed `shown` (the unnamed people on it). */
  commitPeople(choices: PeopleChoices, shown: readonly string[]) {
    this.names = { ...choices.names }
    this.excluded = [...choices.excluded]
    this.labels = Object.fromEntries(choices.excluded.map((k) => [k, choices.labels[k] ?? '']))
    this.seen = new Set([...(this.seen ?? []), ...shown])
  }
}

/** Keys of the people the People step asks about for these stats. */
export function askedAbout(stats: WrappedStats): string[] {
  return unnamedTop(stats).map((p) => p.key)
}

/**
 * Should People show after computing these stats? The first time in a session,
 * always (it's also where people are left out). Later, only when the top list
 * has someone unnamed the user hasn't been asked about yet.
 */
export function needsPeopleStep(stats: WrappedStats, seen: ReadonlySet<string> | null): boolean {
  if (seen === null) return true
  return askedAbout(stats).some((k) => !seen.has(k))
}
