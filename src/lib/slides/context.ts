import { Container } from 'pixi.js'
import { rng } from '../engine/rng'
import type { WrappedStats } from '../stats/types'
import type { SlideContext, SlideDef, SlideMode } from './types'

export interface ContextOptions {
  mode: SlideMode
  reducedMotion: boolean
}

/** Build the context a slide's `build` receives. */
export function slideContext(def: SlideDef, stats: WrappedStats, o: ContextOptions): SlideContext {
  const byId = new Map(stats.people.map((p) => [p.id, p]))
  return {
    stats,
    root: new Container({ label: def.id }),
    mode: o.mode,
    reducedMotion: o.reducedMotion,
    rng: (seed = 0) => rng(`${def.id}:${seed}`),
    person: (id) => {
      const p = byId.get(id)
      if (!p) throw new Error(`${def.id}: unknown person ${id}`)
      return p
    },
  }
}
