// Texting Personality: a drumroll bubble, then the archetype with confetti,
// its evidence, and up to two runner-up traits.

import { Container, Graphics } from 'pixi.js'
import { burst } from '../../look/particles'
import { exitTo, popIn, riseIn, shake } from '../../look/motion'
import { bubble } from '../../look/shapes'
import { body, display, fitWidth } from '../../look/text'
import { CONTENT_W, CX, H, palette, themes, W } from '../../look/tokens'
import { progress } from '../../engine/timeline'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'
import { archetypes } from './archetypes'

export const LENGTH = { live: 11, video: 7 }

const FOCUS_Y = 1010

export function buildPersonality(ctx: SlideContext): SlideInstance {
  const p = ctx.stats.personality
  const main = archetypes[p.primary]
  return buildSlide(ctx, themes.personality, LENGTH, (k) => {
    const { tl, live, rm } = k
    const s = live ? 1 : 0.6
    k.kicker('Your texting personality')
    const head = display('You are…', { size: 110 })
    head.position.set(CX, 520)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    // The drumroll: a big typing bubble that shakes harder, then bursts.
    const drumAt = 1.0 * s
    const reveal = 3.0 * s
    const drumOuter = new Container()
    drumOuter.position.set(CX, FOCUS_Y)
    const drumInner = new Container()
    drumInner.addChild(bubble({ w: 500, h: 240, color: k.theme.fg, tail: 'left', radius: 120 }))
    const dots = [-1, 0, 1].map((i) => {
      const d = new Graphics().circle(0, 0, 28).fill({ color: k.theme.bg[1] })
      d.x = i * 94
      drumInner.addChild(d)
      return d
    })
    drumOuter.addChild(drumInner)
    k.add(drumOuter)
    popIn(tl, drumOuter, { at: drumAt })
    tl.to(drumOuter, { scale: [1, 1.8], alpha: [1, 0] }, { at: reveal, dur: 0.18, ease: 'quadOut' })
    tl.cue(drumAt, 'drumroll', { dur: reveal - drumAt })
    tl.after((t) => {
      const ramp = progress(t, drumAt, reveal - drumAt)
      const phase = 2 * Math.PI * (2 * Math.max(0, t - drumAt) + 2 * ramp * Math.max(0, t - drumAt))
      dots.forEach((d, i) => (d.y = -26 * Math.max(0, Math.sin(phase - i * 0.9))))
      const amp = rm ? 0 : 16 * ramp * ramp
      drumInner.x = shake(t, amp)
      drumInner.y = shake(t, amp, 1.7)
    })
    exitTo(tl, head, { to: 'fade', at: reveal, dur: 0.2 })

    // The reveal.
    const name = display(main.name, { size: 150, color: main.color })
    name.position.set(CX, FOCUS_Y)
    fitWidth(name, CONTENT_W)
    k.add(name)
    popIn(tl, name, { at: reveal, from: 0.5, dur: 0.8 })
    const tag = body(main.tagline, { size: 48, weight: '600', color: k.theme.fg, wrap: 860 })
    tag.position.set(CX, FOCUS_Y + 190)
    k.add(tag)
    riseIn(tl, tag, { at: reveal + 0.4 })
    const evidence = body(main.evidence(p.evidence, ctx.stats), { size: 40, color: k.theme.muted, wrap: 840 })
    evidence.position.set(CX, FOCUS_Y + 330)
    k.add(evidence)
    riseIn(tl, evidence, { at: reveal + 0.7 })

    const confetti = burst(ctx.rng('confetti'), {
      at: reveal,
      x: CX,
      y: FOCUS_Y,
      count: rm ? 30 : 150,
      colors: [main.color, palette.sun, palette.pink, palette.mint, palette.sky, palette.cream],
      shapes: ['confetti', 'confetti', 'dot', 'bubble'],
      speed: [700, 2100],
      life: [1.8, 3.2],
      size: [22, 42],
    })
    k.add(confetti.view)
    tl.after(confetti.update)
    tl.cue(reveal, 'pop').cue(reveal + 0.05, 'chime')
    if (!rm) {
      const flash = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff })
      k.add(flash)
      tl.set(flash, { alpha: 0 }, 0)
      tl.to(flash, { alpha: [0.7, 0] }, { at: reveal, dur: 0.4, ease: 'quadOut' })
    }

    // Runner-up traits.
    let y = 1540
    let at = reveal + 1.3 * s
    if (p.traits.length === 0) {
      const none = body('Personalities are for fun, and yours is a good one.', { size: 38, color: k.theme.muted, wrap: 820 })
      none.position.set(CX, y + 60)
      k.add(none)
      riseIn(tl, none, { at })
      return
    }
    const also = body('ALSO', { size: 28, weight: '700', letterSpacing: 8, color: k.theme.accent })
    also.position.set(CX, y - 40)
    k.add(also)
    riseIn(tl, also, { at: at - 0.2 })
    for (const id of p.traits) {
      const a = archetypes[id]
      const n = display(a.name, { size: 64, color: a.color })
      n.position.set(CX, y + 20)
      fitWidth(n, CONTENT_W)
      const e = body(a.evidence(p.evidence, ctx.stats), { size: 34, color: k.theme.muted, wrap: 840 })
      e.position.set(CX, y + 86)
      k.add(n)
      k.add(e)
      popIn(tl, n, { at, from: 0.8, dur: 0.5 })
      riseIn(tl, e, { at: at + 0.15 })
      tl.cue(at, 'blip', { gain: 0.5 })
      y += 150
      at += 0.6 * s
    }
  })
}
