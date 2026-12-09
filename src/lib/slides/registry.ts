// The ordered slide lists (PLAN.md §4).

import type { WrappedStats } from '../stats/types'
import { coldOpen } from './cold-open'
import { yearInTexts } from './year-in-texts'
import { thumbMarathon } from './thumb-marathon'
import { poppedOff } from './popped-off'
import { lateNight } from './3am-club'
import { speedDemon } from './speed-demon'
import { laughReport } from './laugh-report'
import { emojiPodium } from './emoji-podium'
import { toughCrowd } from './tough-crowd'
import { carrying } from './carrying'
import { groupMvp } from './group-mvp'
import { glowUp } from './glow-up'
import { top5 } from './top-5'
import { personality } from './personality'
import { summary } from './summary'
import { race } from './race'
import { streak } from './streak'
import { signature } from './signature'
import { smash } from './smash'
import { whoSaidIt } from './who-said-it'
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
  toughCrowd,
  carrying,
  groupMvp,
  glowUp,
  top5,
  personality,
  summary,
]

/** After the finale ("Want more?"). */
export const bonusRound: SlideDef[] = [race, streak, signature, smash, ...whoSaidIt]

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
