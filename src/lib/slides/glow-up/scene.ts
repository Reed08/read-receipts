// Glow Up: someone who went from a rare text to a constant one. A bar chart
// of the months shows the climb.

import { Graphics } from 'pixi.js'
import { easings } from '../../engine/easing'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { avatar } from '../../look/shapes'
import { body, display, fitWidth, fmt } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { GlowUp, WrappedStats } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 8, video: 5.5 }

const CHART = { x0: 90, w: 900, baseY: 1570, h: 540 }

/** "less than 1 a month", "12 a month". */
export function perMonth(n: number): string {
  return n < 1 ? 'under 1 a month' : `${fmt(n)} a month`
}

/** The chart's month letters, starting at the range's first month. */
export function monthLetters(s: WrappedStats, n: number): string[] {
  const m0 = Number(s.meta.rangeStart.slice(5, 7)) - 1
  return Array.from({ length: n }, (_, i) => 'JFMAMJJASOND'[(m0 + i) % 12])
}

export function buildGlowUp(ctx: SlideContext): SlideInstance {
  const g = ctx.stats.glowUp as GlowUp
  const person = ctx.person(g.personId)
  const n = g.monthly.length
  const max = Math.max(...g.monthly, 1)
  const slot = CHART.w / n
  return buildSlide(ctx, themes.glowUp, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.65
    k.kicker('Glow up')
    const head = display('A new favorite appeared.', { size: 96, wrap: 880 })
    head.position.set(CX, 420)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const av = avatar(person, 105, palette.ink)
    av.position.set(CX, 690)
    k.add(av)
    popIn(tl, av, { at: 1.1 * s, dur: 0.7 })
    const name = display(shortName(person), { size: 110, color: k.theme.accent })
    name.position.set(CX, 870)
    fitWidth(name, CONTENT_W)
    k.add(name)
    riseIn(tl, name, { at: 1.4 * s })
    tl.cue(1.1 * s, 'pop', { gain: 0.7 })

    // Bars, redrawn at their height each frame so the rounded tops never stretch.
    const bars = new Graphics()
    k.add(bars)
    const growAt = 2.3 * s
    const step = 0.12 * s
    const recentFrom = n - 3
    tl.after((t) => {
      bars.clear()
      g.monthly.forEach((v, i) => {
        const e = easings.quartOut(progress(t, growAt + i * step, 0.5 * s))
        const h = e * Math.max(10, (CHART.h * v) / max)
        if (h < 1) return
        const w = slot * 0.62
        bars
          .roundRect(CHART.x0 + i * slot + (slot - w) / 2, CHART.baseY - h, w, h, Math.min(w / 2, h / 2))
          .fill({ color: i >= recentFrom ? k.theme.accent : palette.cream, alpha: i >= recentFrom ? 1 : 0.55 })
      })
    })
    monthLetters(ctx.stats, n).forEach((ch, i) => {
      const l = body(ch, { size: 30, color: k.theme.muted })
      l.position.set(CHART.x0 + i * slot + slot / 2, CHART.baseY + 44)
      k.add(l)
    })
    k.ticks(growAt, n * step, Math.min(n, 12), 0.2)
    tl.cue(growAt + (n - 3) * step, 'whoosh', { gain: 0.4 })

    const after = growAt + n * step + 0.5 * s
    const line = display(`From ${perMonth(g.before)} to ${perMonth(g.after)}.`, { size: 48, color: k.theme.fg, wrap: 900 })
    line.position.set(CX, 1700)
    k.add(line)
    popIn(tl, line, { at: after, from: 0.8, dur: 0.6 })
    tl.cue(after, 'chime', { gain: 0.6 })
    const foot = body('Some people just walk in and take over.', { size: 36, color: k.theme.muted })
    foot.position.set(CX, 1800)
    k.add(foot)
    riseIn(tl, foot, { at: after + 0.4 })
  })
}
