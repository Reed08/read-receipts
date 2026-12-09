// Cold Open: bubbles fly in from every edge, settle into a ring around the
// year, then the year pops. A pure function of t: positions are tweens, the
// bob is a sine of t.

import { Container } from 'pixi.js'
import { popIn, riseIn } from '../../look/motion'
import { bubble } from '../../look/shapes'
import { body, display, fitWidth } from '../../look/text'
import { CONTENT_W, CX, H, W, palette, themes } from '../../look/tokens'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 7, video: 3 }

const COLORS = [palette.sun, palette.pink, palette.mint, palette.sky, palette.tangerine, palette.lime, palette.violet, palette.coral]

export function buildColdOpen(ctx: SlideContext): SlideInstance {
  return buildSlide(ctx, themes.coldOpen, LENGTH, (k) => {
    const { tl, live, rm } = k
    const stats = ctx.stats
    const rng = ctx.rng('bubbles')
    const n = rm ? 16 : 34
    // Everything has landed by `landed`; the year pops right after.
    const first = 0.15
    const landed = live ? 2.0 : 1.1
    const yearAt = landed + 0.1
    const stagger = (landed - 0.9 - first) / n

    const bobs: { inner: Container; phase: number; amp: number }[] = []
    for (let i = 0; i < n; i++) {
      // A resting place outside the band the year and line occupy.
      let x = rng.range(70, W - 70)
      let y = rng.range(120, H - 120)
      if (y > 650 && y < 1250) y = y < H / 2 ? rng.range(120, 650) : rng.range(1250, H - 120)
      const w = rng.range(120, 260)
      const angle = Math.atan2(y - H / 2, x - W / 2) + rng.range(-0.3, 0.3)
      const far = 1500
      const from = { x: W / 2 + Math.cos(angle) * far, y: H / 2 + Math.sin(angle) * far }
      const holder = k.add(new Container())
      holder.position.set(x, y)
      const inner = new Container()
      inner.addChild(bubble({ w, h: w * 0.62, color: rng.pick(COLORS), tail: rng.pick(['left', 'right'] as const) }))
      inner.rotation = rng.range(-0.25, 0.25)
      holder.addChild(inner)
      const at = first + i * stagger
      tl.to(holder, { x: [from.x, x], y: [from.y, y] }, { at, dur: 0.9, ease: rm ? 'quartOut' : 'backOut' })
      tl.to(holder, { alpha: [0, 1] }, { at, dur: 0.12, ease: 'linear' })
      bobs.push({ inner, phase: rng.range(0, Math.PI * 2), amp: rng.range(6, 16) })
      if (live && i % 4 === 0) tl.cue(at + 0.55, 'pop', { gain: 0.35 })
    }
    // The video packs the bubbles into ~0.2 s, so one pop per few bubbles would
    // stack into a buzz. Space a few pops at the live show's rhythm instead.
    if (!live) for (let c = 0; c < 4; c++) tl.cue(first + 0.55 + c * 0.11, 'pop', { gain: 0.35 })
    tl.after((t) => {
      for (const b of bobs) b.inner.y = rm ? 0 : b.amp * Math.sin(t * 1.3 + b.phase)
    })

    const tag = body((stats.meta.isPartialYear ? 'So far this year' : 'Your year in texts').toUpperCase(), {
      size: 40,
      weight: '700',
      letterSpacing: 7,
      color: k.theme.accent,
    })
    tag.position.set(CX, 760)
    k.add(tag)
    riseIn(tl, tag, { at: yearAt, dur: 0.5, by: 24 })

    const year = display(String(stats.meta.year), { size: 330 })
    year.position.set(CX, 930)
    fitWidth(year, CONTENT_W)
    k.add(year)
    popIn(tl, year, { at: yearAt, from: 0.5, dur: 0.8 })
    tl.to(k.bd.glows, { scale: [1, 1.25] }, { at: yearAt, dur: 0.9, ease: 'cubicOut' })

    const line = display('You had a lot to say.', { size: 92, wrap: 860, color: k.theme.accent })
    line.position.set(CX, 1130)
    k.add(line)
    riseIn(tl, line, { at: yearAt + 0.6 })

    tl.cue(0.15, 'whoosh', { gain: 0.5 })
    tl.cue(yearAt, 'pop').cue(yearAt + 0.05, 'chime', { gain: 0.8 })
  })
}
