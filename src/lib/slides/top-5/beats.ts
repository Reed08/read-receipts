// Top 5 timing, in seconds. One place for every beat so the live show and
// the video cut stay readable side by side.

import type { SlideMode } from '../types'

export interface Beats {
  titleIn: number
  /** The title shrinks into a header. */
  titleUp: number
  /** First countdown row (the lowest rank) swings in. */
  rowsAt: number
  /** Gap between rows. */
  rowGap: number
  /** The "#1 is typing…" placeholder and the footer appear. */
  rowsDone: number
  rowsOut: number
  guessIn: number
  /** Choices are on screen and settled: input is accepted from here. */
  loopStart: number
  /** Live: the gate loops [loopStart, loopEnd]. Video: the auto-guess hops here. */
  loopEnd: number
  choicesOut: number
  drum: number
  reveal: number
  end: number
}

/** `rows` = countdown rows before #1 (4 for a Top 5, 2 for a Top 3). */
export function beats(mode: SlideMode, rows: number): Beats {
  const video = mode === 'video'
  const titleIn = 0.15
  const titleUp = video ? 1.0 : 1.3
  const rowsAt = titleUp + 0.3
  const rowGap = video ? 0.85 : 1.1
  const rowsDone = rowsAt + (rows - 1) * rowGap + 0.7
  const rowsOut = rowsDone + (video ? 0.5 : 0.9)
  const guessIn = rowsOut + 0.45
  // Live: the gate loop must start after the last choice's pop-in settles
  // (0.35 + 2 × 0.15 stagger + 0.6 pop), or each loop restarts it.
  const loopStart = guessIn + (video ? 0.8 : 1.3)
  const loopEnd = loopStart + 1.6
  const choicesOut = loopEnd + (video ? 0 : 0.7)
  const drum = choicesOut + 0.45
  const reveal = drum + (video ? 1.8 : 2.2)
  const end = reveal + (video ? 3.6 : 4.4)
  return {
    titleIn,
    titleUp,
    rowsAt,
    rowGap,
    rowsDone,
    rowsOut,
    guessIn,
    loopStart,
    loopEnd,
    choicesOut,
    drum,
    reveal,
    end,
  }
}
