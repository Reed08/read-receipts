// The ordered slide lists (PLAN.md §4). M4 fills in the rest.

import type { WrappedStats } from '../stats/types'
import { coldOpen } from './cold-open'
import { yearInTexts } from './year-in-texts'
import { thumbMarathon } from './thumb-marathon'
import { poppedOff } from './popped-off'
import { lateNight } from './3am-club'
import { speedDemon } from './speed-demon'
import { laughReport } from './laugh-report'
import { emojiPodium } from './emoji-podium'
import { top5 } from './top-5'
import type { SlideDef } from './types'

/** The main show, in order. */
export const mainShow: SlideDef[] = [
  coldOpen,
  yearInTexts,
  thumbMarathon,
  poppedOff,
  lateNight,
  speedDemon,
  laughReport,
  emojiPodium,
  // 9–12 (tough-crowd, carrying, group-mvp, glow-up) come before Top 5 in the second M4 thread.
  top5,
  // 14–15 (personality, summary) follow it.
]

/** After the finale ("Want more?"). */
export const bonusRound: SlideDef[] = []

export const allSlides: SlideDef[] = [...mainShow, ...bonusRound]

export function slideById(id: string): SlideDef | undefined {
  return allSlides.find((s) => s.id === id)
}

/** The "not enough to wrap" gate (PLAN.md §4, slide 2). */
export const MIN_MESSAGES = 200

export function enoughToWrap(s: WrappedStats): boolean {
  return s.totals.sent + s.totals.received >= MIN_MESSAGES
}

/** The slides to show for these stats: available, and text slides only with text on. */
export function availableSlides(list: SlideDef[], s: WrappedStats): SlideDef[] {
  return list.filter((d) => d.isAvailable(s) && (!d.needsText || s.meta.includeText))
}

/** The highlight video sequence. */
export function highlightSlides(s: WrappedStats): SlideDef[] {
  return availableSlides(mainShow, s).filter((d) => d.highlight)
}
