// The ordered slide lists (PLAN.md §4). M4 fills in the rest.

import type { WrappedStats } from '../stats/types'
import { top5 } from './top-5'
import type { SlideDef } from './types'

/** The main show, in order. */
export const mainShow: SlideDef[] = [top5]

/** After the finale ("Want more?"). */
export const bonusRound: SlideDef[] = []

export const allSlides: SlideDef[] = [...mainShow, ...bonusRound]

export function slideById(id: string): SlideDef | undefined {
  return allSlides.find((s) => s.id === id)
}

/** The slides to show for these stats: available, and text slides only with text on. */
export function availableSlides(list: SlideDef[], s: WrappedStats): SlideDef[] {
  return list.filter((d) => d.isAvailable(s) && (!d.needsText || s.meta.includeText))
}

/** The highlight video sequence. */
export function highlightSlides(s: WrappedStats): SlideDef[] {
  return availableSlides(mainShow, s).filter((d) => d.highlight)
}
