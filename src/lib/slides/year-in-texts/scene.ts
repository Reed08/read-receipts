// Your Year in Texts: the total rolls up, then a bar splits it into sent and
// received, then "that's N a day".

import { Container, Graphics } from 'pixi.js'
import { easings } from '../../engine/easing'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { redrawOnChange, roundBar } from '../../look/shapes'
import { body, daysInRange, display, fitWidth, fmt } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 9, video: 6 }

export function perDayLine(perDay: number): string {
  return perDay >= 1.5 ? `That's about ${fmt(perDay)} a day.` : `That's about ${fmt(perDay * 7)} a week.`
}

/** The closing line: how many people the year was with, and on how many days. */
export function peopleLine(people: number, activeDays: number, days: number): string {
  const everyDay = activeDays >= days
  const when = everyDay ? 'every single day' : `on ${fmt(activeDays)} different days`
  // Nobody to count: a year of messages into group chats that never answered.
  if (people === 0) return `You texted ${when}.`
  return `With ${fmt(people)} ${people === 1 ? 'person' : 'people'}, ${when}.`
}

export function buildYearInTexts(ctx: SlideContext): SlideInstance {
  const { totals, meta } = ctx.stats
  const total = totals.sent + totals.received
  const days = daysInRange(meta.rangeStart, meta.rangeEnd)
  return buildSlide(ctx, themes.yearInTexts, LENGTH, (k) => {
    const { tl, s } = k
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
    // The count's width changes as it grows; `fit` keeps it inside the margins.
    k.countUp(big, { at: countAt, dur: countDur, to: total, format: (n) => fmt(n), fit: CONTENT_W })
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
    const grow = (g: Graphics, full: number, from: number, color: number) =>
      tl.after((t) => {
        const w = full * easings.quartOut(progress(t, from, 0.7))
        redrawOnChange(g, w, () => roundBar(g, 0, -barH / 2, w, barH, color))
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
    const active = body(peopleLine(totals.people, totals.activeDays, days), { size: 38, color: k.theme.muted, wrap: 860 })
    active.position.set(CX, 1660)
    k.add(active)
    riseIn(tl, active, { at: barAt + 1.6 * s })
  })
}
