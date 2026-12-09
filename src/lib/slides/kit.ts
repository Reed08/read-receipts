// The scaffolding every simple slide shares: backdrop, entrance transition,
// a kicker line, count-ups and tick sounds. A slide's `compose` function only
// lays out its own content. Everything here is a pure function of t.

import type { Container, Text } from 'pixi.js'
import { easings, type EaseName } from '../engine/easing'
import { progress, timeline, type Timeline } from '../engine/timeline'
import { backdrop, type Backdrop } from '../look/backdrop'
import { riseIn, transition } from '../look/motion'
import { body, fitWidth } from '../look/text'
import { burst, type BurstOptions } from '../look/particles'
import { CX, palette, type Theme } from '../look/tokens'
import type { SlideContext, SlideInstance } from './types'

/** `burst` options, with the particle count as `[normal, reduced motion]` and party colors by default. */
export interface KitBurst extends Omit<BurstOptions, 'count' | 'colors'> {
  count: [number, number]
  colors?: number[]
  /** Names the seeded rng; bursts in one slide need distinct names unless they should match. Default `confetti`. */
  name?: string
}

const PARTY = [palette.sun, palette.pink, palette.mint, palette.sky, palette.cream]

export interface Kit {
  tl: Timeline
  bd: Backdrop
  theme: Theme
  live: boolean
  /** Reduced motion. */
  rm: boolean
  /**
   * Beat scale: 1 live, `video / live` in the export cut. Multiply the live-length
   * beat times by it so the whole timeline compresses to fit the slide's video length.
   */
  s: number
  /** Add to the slide's root and return it. */
  add<T extends Container>(c: T): T
  /** A burst of particles at `o.at`: adds it to the slide and keeps it moving. */
  burst(o: KitBurst): void
  /** The small accent line above a slide's headline. */
  kicker(text: string): Text
  /**
   * Roll `text` from 0 up to `to`. Don't tween the same text's own `text` elsewhere.
   * `fit` shrinks it to that width, re-measured only when the text changes (it sets the
   * text's scale, so don't tween that).
   */
  countUp(
    text: Text,
    o: { at: number; dur: number; to: number; format: (n: number) => string; ease?: EaseName; fit?: number },
  ): void
  /** `n` quiet ticks across [at, at + dur], for a rolling number. */
  ticks(at: number, dur: number, n?: number, gain?: number): void
}

export interface SlideLength {
  live: number
  video: number
}

/** Build a slide from its layout. `compose` adds objects, tweens and cues through the kit. */
export function buildSlide(
  ctx: SlideContext,
  theme: Theme,
  length: SlideLength,
  compose: (k: Kit) => void,
): SlideInstance {
  const { root } = ctx
  const live = ctx.mode === 'live'
  const rm = ctx.reducedMotion
  const duration = live ? length.live : length.video
  const tl = timeline()
  const bd = backdrop(theme, ctx.rng('backdrop'), { bubbles: rm ? 4 : 9 })
  root.addChild(bd.view)
  // The ambient clock, so the background drifts instead of rewinding if a gate ever loops t.
  tl.after((_, ambient) => bd.update(ambient))
  transition(tl, root, rm)

  const kit: Kit = {
    tl,
    bd,
    theme,
    live,
    rm,
    s: duration / length.live,
    add: (c) => root.addChild(c),
    burst({ count, colors = PARTY, name = 'confetti', ...o }) {
      const b = burst(ctx.rng(name), { ...o, count: rm ? count[1] : count[0], colors })
      root.addChild(b.view)
      tl.after(b.update)
    },
    kicker(text) {
      const k = body(text.toUpperCase(), { size: 38, weight: '700', color: theme.accent, letterSpacing: 7 })
      k.position.set(CX, 230)
      root.addChild(k)
      riseIn(tl, k, { at: 0.35, dur: 0.6, by: 30 })
      return k
    },
    countUp(text, o) {
      const ease = easings[o.ease ?? 'quartOut']
      tl.after((t) => {
        const next = o.format(Math.round(o.to * ease(progress(t, o.at, o.dur))))
        if (text.text === next) return
        text.text = next
        if (o.fit !== undefined) fitWidth(text, o.fit)
      })
    },
    ticks(at, dur, n = 8, gain = 0.35) {
      for (let i = 0; i < n; i++) tl.cue(at + (dur * i) / n, 'tick', { gain })
    },
  }
  compose(kit)
  tl.extend(duration)
  return {
    duration,
    seek: (t, ambient) => tl.seek(t, ambient),
    sfx: tl.cues,
    destroy: () => root.destroy({ children: true }),
  }
}
