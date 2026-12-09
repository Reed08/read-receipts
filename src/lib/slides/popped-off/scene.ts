// The Day It Popped Off: the year's daily message counts draw themselves as a
// line, the busiest day erupts, then its date and count.

import { Container, Graphics } from 'pixi.js'
import { progress } from '../../engine/timeline'
import { popIn, riseIn, shake } from '../../look/motion'
import { redrawOnChange } from '../../look/shapes'
import { body, display, fitWidth, fmt, fmtDate, MONTH_LETTERS, plural, setText } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { BusiestDay } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 11, video: 6 }

const CHART = { x0: 90, x1: 990, baseY: 1260, h: 620 }

/** How many times a normal day the busiest day was, rounded (at least 2). */
export function ratio(b: BusiestDay): number {
  return Math.max(2, Math.round(b.count / Math.max(1, b.medianDay)))
}

export function buildPoppedOff(ctx: SlideContext): SlideInstance {
  const b = ctx.stats.busiestDay as BusiestDay
  const daily = b.daily
  const n = daily.length
  const max = Math.max(...daily, 1)
  const peak = daily.indexOf(Math.max(...daily))
  const px = (i: number) => CHART.x0 + ((CHART.x1 - CHART.x0) * i) / (n - 1)
  const py = (v: number) => CHART.baseY - (CHART.h * v) / max

  return buildSlide(ctx, themes.poppedOff, LENGTH, (k) => {
    const { tl, rm, s } = k
    k.kicker('The day it popped off')

    const head = display('One day stood way above the rest.', { size: 90, wrap: 880 })
    head.position.set(CX, 440)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    // Chart frame: the baseline and month initials.
    const frame = new Graphics()
    frame.moveTo(CHART.x0, CHART.baseY).lineTo(CHART.x1, CHART.baseY).stroke({ width: 4, color: k.theme.fg, alpha: 0.35 })
    const starts: number[] = []
    for (let m = 0; m < 12; m++) {
      starts.push(Math.round((Date.UTC(ctx.stats.meta.year, m, 1) - Date.UTC(ctx.stats.meta.year, 0, 1)) / 86_400_000))
    }
    MONTH_LETTERS.split('').forEach((ch, m) => {
      const mid = ((starts[m] + (starts[m + 1] ?? n)) / 2) * ((n - 1) / n)
      const l = body(ch, { size: 30, color: k.theme.muted })
      l.position.set(px(Math.min(mid, n - 1)), CHART.baseY + 48)
      k.add(l)
    })
    tl.set(frame, { alpha: 0 }, 0)
    tl.to(frame, { alpha: [0, 1] }, { at: 0.6 * s, dur: 0.4, ease: 'linear' })

    // The chart, drawn up to the current progress each frame. It lives in a
    // box so the eruption can shake it.
    const box = new Container()
    const line = new Graphics()
    box.addChild(line)
    k.add(box)
    const drawAt = 1.1 * s
    const drawDur = 3.2 * s
    const tPeak = drawAt + (drawDur * peak) / (n - 1)
    tl.after((t) => {
      const since = t - tPeak
      const amp = rm || since < 0 || since > 0.6 ? 0 : 16 * (1 - since / 0.6)
      box.x = shake(t, amp)
      box.y = shake(t, amp, 2.3)
      const p = progress(t, drawAt, drawDur) * (n - 1)
      // Once the line is fully drawn, `p` stops changing and so does the shape.
      redrawOnChange(line, p, () => {
        if (p <= 0) return
        const last = Math.floor(p)
        const pts: [number, number][] = []
        for (let i = 0; i <= last; i++) pts.push([px(i), py(daily[i])])
        if (last < n - 1) {
          const f = p - last
          pts.push([px(last) + (px(last + 1) - px(last)) * f, py(daily[last] + (daily[last + 1] - daily[last]) * f)])
        }
        line.moveTo(pts[0][0], CHART.baseY)
        for (const [x, y] of pts) line.lineTo(x, y)
        line.lineTo(pts[pts.length - 1][0], CHART.baseY).closePath().fill({ color: k.theme.accent, alpha: 0.18 })
        line.moveTo(pts[0][0], pts[0][1])
        for (const [x, y] of pts) line.lineTo(x, y)
        line.stroke({ width: 4, color: palette.cream, join: 'round', cap: 'round' })
      })
    })
    k.ticks(drawAt, drawDur, 12, 0.18)

    // The eruption.
    const dot = new Graphics().circle(0, 0, 22).fill({ color: palette.sun }).circle(0, 0, 22).stroke({ width: 7, color: palette.cream })
    dot.position.set(px(peak), py(b.count))
    k.add(dot)
    popIn(tl, dot, { at: tPeak, dur: 0.5 })
    const ring = new Graphics().circle(0, 0, 90).stroke({ width: 10, color: palette.sun })
    ring.position.copyFrom(dot.position)
    k.add(ring)
    tl.set(ring, { alpha: 0 }, 0)
    tl.to(ring, { scale: [0.2, 2.4], alpha: [1, 0] }, { at: tPeak, dur: 0.7, ease: 'quartOut' })
    k.burst({
      name: 'sparks',
      at: tPeak,
      x: dot.x,
      y: dot.y,
      count: [90, 20],
      colors: [palette.sun, palette.coral, palette.pink, palette.tangerine, palette.cream],
      speed: [500, 1500],
      life: [1.2, 2.4],
      size: [16, 34],
    })
    tl.cue(tPeak - 0.08, 'pop').cue(tPeak, 'chime', { gain: 0.8 })

    // The date and count.
    const who = b.topPersonId === null ? null : ctx.person(b.topPersonId)
    const after = tPeak + 0.5
    const date = display(fmtDate(b.date), { size: 170 })
    date.position.set(CX, 1480)
    fitWidth(date, CONTENT_W)
    const count = display('0', { size: 84, color: k.theme.accent })
    count.position.set(CX, 1625)
    const detail = body(
      `That's ${ratio(b)}× a normal day${who ? `, mostly with ${shortName(who)}` : ''}.`,
      { size: 42, color: k.theme.fg, wrap: 880 },
    )
    detail.position.set(CX, 1735)
    k.add(date)
    k.add(count)
    k.add(detail)
    popIn(tl, date, { at: after, from: 0.6, dur: 0.7 })
    riseIn(tl, count, { at: after + 0.2 })
    riseIn(tl, detail, { at: after + 0.5 })
    tl.after((t) => setText(count, plural(Math.round(b.count * progress(t, after + 0.2, 0.9)), 'message')))
  })
}
