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
  return presetSlides(s).filter((d) => d.highlight)
}

/** What a preset may include: exportable main slides, never the user's words (those are ticked by hand). */
function presetSlides(s: WrappedStats): SlideDef[] {
  return exportableSlides(s).filter((d) => d.section === 'main' && !d.needsText)
}

// ── Export selection (PLAN.md §8, M6) ───────────────────────────────────────

/** Longer than this, some apps trim a shared video. */
export const EXPORT_LONG_SECONDS = 60
/** The longest video we export: the longest score ending that's tested. */
export const EXPORT_MAX_SECONDS = 300

export type ExportPreset = 'highlight' | 'full' | 'custom'

export interface ExportSelection {
  preset: ExportPreset
  /** The picked slide ids; only `custom` reads them. Their order doesn't matter. */
  ids: string[]
}

/** The summary card is the ending, so it goes after any bonus slides. */
function summaryLast(list: SlideDef[]): SlideDef[] {
  return [...list.filter((d) => d !== summary), ...list.filter((d) => d === summary)]
}

/** Every slide that may go in a video or image for these stats, in video order. */
export function exportableSlides(s: WrappedStats): SlideDef[] {
  return summaryLast(availableSlides(allSlides, s).filter((d) => d.exportable !== false))
}

/** The slides of the video for this choice, in the order they play. */
export function exportSlides(s: WrappedStats, selection: ExportSelection): SlideDef[] {
  switch (selection.preset) {
    case 'highlight':
      return highlightSlides(s)
    case 'full':
      return presetSlides(s)
    case 'custom': {
      const picked = new Set(selection.ids)
      return exportableSlides(s).filter((d) => picked.has(d.id))
    }
  }
}

/** One slide's length in the video, in seconds. */
export function videoSeconds(d: SlideDef, s: WrappedStats): number {
  return d.videoLength?.(s) ?? d.videoDuration ?? d.duration
}

/** The length of a video of these slides, in seconds. */
export function totalSeconds(list: SlideDef[], s: WrappedStats): number {
  return list.reduce((sum, d) => sum + videoSeconds(d, s), 0)
}

/** `75.4` → `1:15`. */
export function clock(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
