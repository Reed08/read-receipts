// Carrying the Convo: how many conversations you start, who you chase, who
// chases you, and your double texts. Playful in both directions.

import { Graphics } from 'pixi.js'
import { easings } from '../../engine/easing'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { body, display, plural } from '../../look/text'
import { CX, palette, themes } from '../../look/tokens'
import type { Carrying } from '../../stats/types'
import { buildSlide } from '../kit'
import { personCard } from '../parts'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 8.5, video: 6 }

const BAR = { w: 880, h: 40 }

/** The one-liner under the big number. */
export function verdict(startedPct: number): string {
  if (startedPct >= 58) return "You're usually the one who breaks the silence."
  if (startedPct <= 42) return 'You let other people go first, and they do.'
  return 'A beautifully even split.'
}

export function buildCarrying(ctx: SlideContext): SlideInstance {
  const c = ctx.stats.carrying as Carrying
  const shown = Math.round(c.startedPct)
  return buildSlide(ctx, themes.carrying, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.62
    k.kicker('Carrying the convo')
    const head = display('Who starts the conversation?', { size: 92, wrap: 880 })
    head.position.set(CX, 440)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const countAt = 1.3 * s
    const countDur = 1.4 * s
    const big = display('0%', { size: 230, color: k.theme.accent })
    big.position.set(CX, 700)
    k.add(big)
    riseIn(tl, big, { at: countAt - 0.2 })
    k.countUp(big, { at: countAt, dur: countDur, to: shown, format: (n) => `${n}%` })
    k.ticks(countAt, countDur, 8, 0.25)
    const sub = body('of your conversations start with you', { size: 42, color: k.theme.fg })
    sub.position.set(CX, 856)
    k.add(sub)
    riseIn(tl, sub, { at: countAt + 0.2 })

    // A bar, redrawn at its width each frame so the round ends never stretch.
    const bar = new Graphics()
    bar.position.set(CX - BAR.w / 2, 950)
    k.add(bar)
    tl.after((t) => {
      const e = easings.quartOut(progress(t, countAt, countDur))
      bar.clear()
      bar.roundRect(0, -BAR.h / 2, BAR.w, BAR.h, BAR.h / 2).fill({ color: palette.cream, alpha: 0.2 })
      const w = BAR.w * (c.startedPct / 100) * e
      if (w >= 1) bar.roundRect(0, -BAR.h / 2, w, BAR.h, Math.min(BAR.h / 2, w / 2)).fill({ color: k.theme.accent })
    })

    const line = body(verdict(c.startedPct), { size: 44, weight: '600', color: k.theme.fg, wrap: 860 })
    line.position.set(CX, 1050)
    k.add(line)
    riseIn(tl, line, { at: countAt + countDur })

    let at = countAt + countDur + 0.7 * s
    let y = 1290
    if (c.chaseYou !== null) {
      personCard(k, {
        person: ctx.person(c.chaseYou),
        tag: 'Texts you first',
        tagColor: palette.lime,
        line: 'Starts most of your conversations.',
        y,
        at,
        h: 240,
      })
      tl.cue(at, 'pop', { gain: 0.6 })
      at += 0.8 * s
      y += 270
    }
    if (c.youChase !== null) {
      personCard(k, {
        person: ctx.person(c.youChase),
        tag: 'You go first',
        tagColor: palette.sun,
        line: 'You start most of your conversations.',
        y,
        at,
        h: 240,
      })
      tl.cue(at, 'pop', { gain: 0.6 })
      at += 0.8 * s
    }
    const dbl = body(`${plural(c.doubleTexts, 'double text')}. Good things come in twos.`, { size: 40, color: k.theme.muted, wrap: 860 })
    dbl.position.set(CX, 1800)
    k.add(dbl)
    popIn(tl, dbl, { at, from: 0.85, dur: 0.5 })
  })
}
