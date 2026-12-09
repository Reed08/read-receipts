import type { WrappedStats } from '../../stats/types'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildWhoSaidIt, LENGTH } from './scene'

/** Rounds per show: one slide each. */
export const ROUNDS = 3

function round(n: number): SlideDef {
  return {
    id: `who-said-it-${n + 1}`,
    title: `Who said it? Round ${n + 1}`,
    section: 'bonus',
    needsText: true,
    interactive: true,
    // Friends' words, and a game: never in a video or image (PLAN.md §6).
    exportable: false,
    isAvailable: (s) => (s.whoSaidIt?.length ?? 0) > n,
    duration: LENGTH.live,
    videoDuration: LENGTH.video,
    altText: (s: WrappedStats) => {
      const q = s.whoSaidIt?.[n]
      if (!q) return ''
      return `Who said it? “${q.phrase}”. Choose from ${q.choices.map((id) => nameOf(s, id)).join(', ')}.`
    },
    build: buildWhoSaidIt(n),
  }
}

export const whoSaidIt: SlideDef[] = Array.from({ length: ROUNDS }, (_, n) => round(n))
