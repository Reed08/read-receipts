// Reusable entrances and exits. Each helper tweens from or to the object's
// current (layout) position, so lay the object out first, then call these.

import type { Container } from 'pixi.js'
import type { EaseName } from '../engine/easing'
import type { Timeline } from '../engine/timeline'
import { H, W } from './tokens'

export interface MotionOptions {
  at: number
  dur?: number
  ease?: EaseName
}

/** Scale up from 0 with a springy overshoot and fade in. */
export function popIn(tl: Timeline, obj: Container, o: MotionOptions & { from?: number }): Timeline {
  const s = obj.scale.x
  return tl
    .to(obj, { scale: [(o.from ?? 0) * s, s] }, { at: o.at, dur: o.dur ?? 0.6, ease: o.ease ?? 'spring' })
    .to(obj, { alpha: [0, 1] }, { at: o.at, dur: 0.15, ease: 'linear' })
}

/** Rise a short distance while fading in. */
export function riseIn(tl: Timeline, obj: Container, o: MotionOptions & { by?: number }): Timeline {
  const y = obj.y
  return tl
    .to(obj, { y: [y + (o.by ?? 60), y] }, { at: o.at, dur: o.dur ?? 0.6, ease: o.ease ?? 'quartOut' })
    .to(obj, { alpha: [0, 1] }, { at: o.at, dur: (o.dur ?? 0.6) * 0.6, ease: 'linear' })
}

/** Slide in from off-screen left or right with a slight swing. */
export function swingIn(tl: Timeline, obj: Container, o: MotionOptions & { from: 'left' | 'right' }): Timeline {
  const x = obj.x
  const s = o.from === 'left' ? -1 : 1
  const dur = o.dur ?? 0.7
  return tl
    .to(obj, { x: [x + s * W, x] }, { at: o.at, dur, ease: o.ease ?? 'spring' })
    .to(obj, { rotation: [s * 0.12, 0] }, { at: o.at, dur, ease: 'spring' })
    .to(obj, { alpha: [0, 1] }, { at: o.at, dur: 0.1, ease: 'linear' })
}

/** Leave towards a side (or fade out with `to: 'fade'`). */
export function exitTo(
  tl: Timeline,
  obj: Container,
  o: MotionOptions & { to: 'left' | 'right' | 'up' | 'down' | 'fade' },
): Timeline {
  const dur = o.dur ?? 0.45
  const ease = o.ease ?? 'cubicIn'
  if (o.to === 'left' || o.to === 'right') {
    const s = o.to === 'left' ? -1 : 1
    tl.to(obj, { x: [obj.x, obj.x + s * W] }, { at: o.at, dur, ease })
  } else if (o.to === 'up' || o.to === 'down') {
    const s = o.to === 'up' ? -1 : 1
    tl.to(obj, { y: [obj.y, obj.y + s * 400] }, { at: o.at, dur, ease })
  }
  return tl.to(obj, { alpha: [1, 0] }, { at: o.at, dur, ease: 'quadIn' })
}

/**
 * A closed-form shake: a sum of incommensurate sines, so it looks random but
 * is a pure function of t. Returns an offset in [−amp, amp].
 */
export function shake(t: number, amp: number, seed = 0): number {
  return (
    amp *
    (0.5 * Math.sin(t * 61 + seed) + 0.3 * Math.sin(t * 97 + seed * 2.1) + 0.2 * Math.sin(t * 143 + seed * 3.7))
  )
}

/**
 * The transition into a slide, shared by all of them: it fades up while
 * settling from slightly larger (reduced motion: the fade only). It sits on
 * the slide's own timeline, so the export gets it too. There's no exit: the
 * next slide's entrance is the cut.
 */
export function transition(tl: Timeline, root: Container, reducedMotion: boolean): Timeline {
  tl.to(root, { alpha: [0, 1] }, { at: 0, dur: 0.3, ease: 'linear' })
  if (reducedMotion) return tl
  root.pivot.set(W / 2, H / 2)
  root.position.set(W / 2, H / 2)
  return tl.to(root, { scale: [1.05, 1] }, { at: 0, dur: 0.55, ease: 'quartOut' })
}
