// Your Year in Texts: the total rolls up, then a bar splits it into sent and
// received, then "that's N a day".

import { Container, Graphics } from 'pixi.js'
import { easings } from '../../engine/easing'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { body, display, fitWidth, fmt } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 9, video: 6 }

export function daysInRange(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)
  return Math.max(1, Math.round(ms / 86_400_000) + 1)
}

export function perDayLine(perDay: number): string {
  return perDay >= 1.5 ? `That's about ${fmt(perDay)} a day.` : `That's about ${fmt(perDay * 7)} a week.`
}

export function buildYearInTexts(ctx: SlideContext): SlideInstance {
  const { totals, meta } = ctx.stats
  const total = totals.sent + totals.received
  const days = daysInRange(meta.rangeStart, meta.rangeEnd)
  return buildSlide(ctx, themes.yearInTexts, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.65
    k.kicker('Your year in texts')

    const big = display('0', { size: 300 })
    big.position.set(CX, 700)
    k.add(big)
    const cap = body(meta.isPartialYear ? 'messages so far' : 'messages', { size: 58, color: k.theme.muted })
    cap.position.set(CX, 880)
    k.add(cap)
    const countAt = 0.6 * s
    const countDur = 2.0 * s
    riseIn(tl, big, { at: 0.5 * s })
    riseIn(tl, cap, { at: 0.8 * s })
    k.countUp(big, { at: countAt, dur: countDur, to: total, format: (n) => fmt(n) })
    // The count's width changes as it grows; keep it inside the margins.
    tl.after(() => fitWidth(big, CONTENT_W))
    k.ticks(countAt, countDur, 10, 0.3)
    tl.cue(countAt + countDur, 'pop')

    // Sent vs received, as one bar split in two (the pieces never overlap).
    const barW = 880
    const barH = 64
    const y = 1130
    const sentW = barW * (totals.sent / total)
    const bar = new Container()
    bar.position.set(CX - barW / 2, y)
    const sent = new Graphics()
    const recv = new Graphics()
    recv.x = sentW + 8
    bar.addChild(sent, recv)
    k.add(bar)
    const barAt = countAt + countDur + 0.2 * s
    tl.set(bar, { alpha: 0 }, 0)
    tl.to(bar, { alpha: [0, 1] }, { at: barAt, dur: 0.1, ease: 'linear' })
    // Redrawn at their width each frame, so the round ends never stretch.
    const grow = (g: Graphics, full: number, from: number, color: number) =>
      tl.after((t) => {
        const w = full * easings.quartOut(progress(t, from, 0.7))
        g.clear()
        if (w >= 1) g.roundRect(0, -barH / 2, w, barH, Math.min(barH / 2, w / 2)).fill({ color })
      })
    grow(sent, sentW, barAt, k.theme.accent)
    grow(recv, barW - sentW - 8, barAt + 0.2, palette.cream)
    tl.cue(barAt, 'whoosh', { gain: 0.4 })

    const col = (label: string, n: number, x: number, color: number, at: number) => {
      const num = display(fmt(n), { size: 92, color })
      num.position.set(x, 1270)
      fitWidth(num, 440)
      const l = body(label, { size: 38, color: k.theme.muted })
      l.position.set(x, 1355)
      k.add(num)
      k.add(l)
      riseIn(tl, num, { at, dur: 0.5 })
      riseIn(tl, l, { at: at + 0.1, dur: 0.5 })
    }
    col('you sent', totals.sent, CX - 245, k.theme.accent, barAt + 0.3 * s)
    col('you received', totals.received, CX + 245, palette.cream, barAt + 0.45 * s)

    const perDay = body(perDayLine(total / days), { size: 60, weight: '600', color: k.theme.fg, wrap: 860 })
    perDay.position.set(CX, 1560)
    k.add(perDay)
    popIn(tl, perDay, { at: barAt + 1.2 * s, from: 0.7, dur: 0.6 })
    const active = body(
      totals.activeDays >= days ? 'You texted every single day.' : `You texted on ${fmt(totals.activeDays)} different days.`,
      { size: 38, color: k.theme.muted, wrap: 860 },
    )
    active.position.set(CX, 1660)
    k.add(active)
    riseIn(tl, active, { at: barAt + 1.6 * s })
  })
}
