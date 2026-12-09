// Race to the Top: a bar race of your most-texted people, month by month.
// Positions and lengths interpolate between month-end totals, so every frame
// is a pure function of t.

import { Container, Graphics } from 'pixi.js'
import { easings } from '../../engine/easing'
import { lerp, progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { avatar, crown } from '../../look/shapes'
import { body, display, fitWidth, fmt, plural, setText } from '../../look/text'
import { CX, palette, personColor, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { MonthlyRace } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 17, video: 12 }

const ROWS = 6
const ROW_H = 168
const Y0 = 830
const BAR = { x: 210, maxW: 600, h: 54 }
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** The racers (the last month's top few) and their totals at each month end, starting from 0. */
export function raceSeries(race: MonthlyRace) {
  const n = race.months.length
  const last = [...race.months[n - 1]].sort((a, b) => b.cumulative - a.cumulative).slice(0, ROWS)
  const ids = last.map((e) => e.personId)
  const series = ids.map((id) => [0, ...race.months.map((m) => m.find((e) => e.personId === id)?.cumulative ?? 0)])
  // ranks[j][i]: racer i's place at month-end j (0 = leading; ties keep the final order).
  const ranks = series[0].map((_, j) => {
    const order = ids.map((_, i) => i).sort((a, b) => series[b][j] - series[a][j] || a - b)
    const r = new Array<number>(ids.length)
    order.forEach((i, place) => (r[i] = place))
    return r
  })
  return { ids, series, ranks, n }
}

export function buildRace(ctx: SlideContext): SlideInstance {
  const race = ctx.stats.monthlyRace as MonthlyRace
  const { ids, series, ranks, n } = raceSeries(race)
  const maxV = Math.max(...series.map((s) => s[n]), 1)
  const m0 = Number(ctx.stats.meta.rangeStart.slice(5, 7)) - 1
  return buildSlide(ctx, themes.race, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.7
    k.kicker('Race to the top')
    const head = display('Your year, month by month', { size: 84, wrap: 880 })
    head.position.set(CX, 380)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })
    const month = display(MONTHS[m0 % 12], { size: 130, color: k.theme.accent })
    month.position.set(CX, 590)
    k.add(month)
    riseIn(tl, month, { at: 0.8 * s })

    const raceAt = 1.8 * s
    const raceDur = 10 * s
    const rows = ids.map((id, i) => {
      const person = ctx.person(id)
      const row = new Container()
      const av = avatar(person, 52, palette.ink)
      av.x = 120
      const name = body(shortName(person), { size: 34, weight: '600', color: k.theme.fg, anchor: { x: 0, y: 0.5 } })
      name.position.set(BAR.x, -50)
      fitWidth(name, 560)
      const bar = new Graphics()
      bar.position.set(BAR.x, 12)
      const num = display('0', { size: 46, color: k.theme.fg, anchor: { x: 0, y: 0.5 } })
      row.addChild(av, name, bar, num)
      row.y = Y0 + i * ROW_H
      k.add(row)
      tl.set(row, { alpha: 0 }, 0)
      tl.to(row, { alpha: [0, 1] }, { at: (1.2 + i * 0.1) * s, dur: 0.4, ease: 'linear' })
      return { row, bar, num, color: personColor(person.colorIndex) }
    })

    const trophy = crown(70, palette.sun)
    k.add(trophy)
    trophy.position.set(120 + 40, Y0 - 64)
    trophy.rotation = 0.28
    popIn(tl, trophy, { at: raceAt + raceDur + 0.1, dur: 0.6 })
    tl.cue(raceAt + raceDur + 0.1, 'chime', { gain: 0.7 })

    tl.after((t) => {
      const p = progress(t, raceAt, raceDur) * n
      const j0 = Math.min(Math.floor(p), n - 1)
      const f = p - j0
      const slot = easings.cubicInOut(f)
      setText(month, MONTHS[(m0 + Math.min(n - 1, Math.max(0, Math.ceil(p) - 1))) % 12])
      rows.forEach((r, i) => {
        const v = lerp(series[i][j0], series[i][j0 + 1], f)
        r.row.y = Y0 + ROW_H * lerp(ranks[j0][i], ranks[j0 + 1][i], slot)
        const w = (BAR.maxW * v) / maxV
        r.bar.clear()
        if (w >= 1) r.bar.roundRect(0, -BAR.h / 2, w, BAR.h, Math.min(BAR.h / 2, w / 2)).fill({ color: r.color })
        setText(r.num, fmt(v))
        r.num.x = BAR.x + w + 18
      })
    })
    for (let m = 0; m < n; m++) tl.cue(raceAt + (raceDur * m) / n, 'tick', { gain: 0.22 })

    const champ = ctx.person(ids[0])
    const total = series[0][n]
    const line = body(`${shortName(champ)} finished first, with ${plural(total, 'message')}.`, {
      size: 40,
      weight: '600',
      color: k.theme.fg,
      wrap: 860,
    })
    line.position.set(CX, 1840)
    k.add(line)
    riseIn(tl, line, { at: raceAt + raceDur + 0.5 })
  })
}
