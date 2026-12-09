// 3 AM Club: a moon over a field of twinkling stars, the late-night count,
// who you're up with, and your latest night. Cozy, not judgy.

import { Container, Graphics } from 'pixi.js'
import { glow } from '../../look/backdrop'
import { popIn, riseIn } from '../../look/motion'
import { avatar } from '../../look/shapes'
import { body, display, fitWidth, fmt, fmtClock } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { LateNight } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 9, video: 5 }

export function pctText(pct: number): string {
  return pct < 1 ? 'under 1%' : `${fmt(pct)}%`
}

/**
 * A crescent: the part of a disc (radius `R`, centred on the origin) outside
 * a second disc (radius `r`, centred `d` to the right). One outline, drawn
 * from the two circles' intersection points.
 */
export function crescent(R: number, r: number, d: number): Graphics {
  const x = (d * d + R * R - r * r) / (2 * d)
  const y = Math.sqrt(R * R - x * x)
  const g = new Graphics()
  g.moveTo(x, -y)
    .arc(0, 0, R, Math.atan2(-y, x), Math.atan2(y, x) - 2 * Math.PI, true)
    .arc(d, 0, r, Math.atan2(y, x - d), Math.atan2(-y, x - d) + 2 * Math.PI, false)
    .closePath()
    .fill({ color: palette.cream })
  return g
}

export function buildLateNight(ctx: SlideContext): SlideInstance {
  const ln = ctx.stats.lateNight as LateNight
  return buildSlide(ctx, themes.lateNight, LENGTH, (k) => {
    const { tl, live, rm } = k
    const s = live ? 1 : 0.55
    const rng = ctx.rng('stars')
    k.kicker('The 3 AM Club')

    // Stars: fixed spots, each twinkling on its own sine of t.
    const stars = Array.from({ length: rm ? 12 : 30 }, () => {
      const g = new Graphics().circle(0, 0, rng.range(3, 7)).fill({ color: palette.cream })
      g.position.set(rng.range(60, 1020), rng.range(300, 1250))
      k.add(g)
      return { g, phase: rng.range(0, 6.28), rate: rng.range(0.8, 2.2) }
    })
    tl.after((t) => {
      for (const st of stars) st.g.alpha = rm ? 0.6 : 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * st.rate + st.phase))
    })

    // The moon: a glow and a crescent (a disc with a bite taken out).
    const moon = new Container()
    moon.position.set(CX, 590)
    const halo = glow(palette.sun, 420, 0.4)
    const body_ = crescent(170, 150, 75)
    body_.rotation = -0.35
    const bob = new Container()
    bob.addChild(halo, body_)
    moon.addChild(bob)
    k.add(moon)
    popIn(tl, moon, { at: 0.4 * s, dur: 0.9 })
    tl.after((t) => {
      bob.y = rm ? 0 : 14 * Math.sin(t * 1.2)
    })
    tl.cue(0.4 * s, 'whoosh', { gain: 0.4 })

    const count = display('0', { size: 230 })
    count.position.set(CX, 960)
    k.add(count)
    const cap = body('messages between midnight and 5 AM', { size: 46, color: k.theme.muted, wrap: 800 })
    cap.position.set(CX, 1130)
    k.add(cap)
    riseIn(tl, count, { at: 1.0 * s })
    riseIn(tl, cap, { at: 1.3 * s })
    const countAt = 1.1 * s
    const countDur = 1.6 * s
    k.countUp(count, { at: countAt, dur: countDur, to: ln.count, format: fmt })
    tl.after(() => fitWidth(count, CONTENT_W))
    k.ticks(countAt, countDur, 8, 0.25)

    const pct = body(`That's ${pctText(ln.pct)} of everything.`, { size: 50, weight: '600', color: k.theme.fg })
    pct.position.set(CX, 1230)
    k.add(pct)
    riseIn(tl, pct, { at: countAt + countDur + 0.1 * s })

    let y = 1390
    const rowAt = countAt + countDur + 0.5 * s
    if (ln.topPersonId !== null) {
      const who = ctx.person(ln.topPersonId)
      const row = new Container()
      row.position.set(CX, y)
      const av = avatar(who, 62, palette.ink)
      const label = body(`Most of them with ${shortName(who)}.`, {
        size: 46,
        color: k.theme.fg,
        anchor: { x: 0, y: 0.5 },
      })
      label.x = 100
      fitWidth(label, CONTENT_W - 162)
      row.addChild(av, label)
      // Centre the pair.
      row.x = CX - (label.width + 38) / 2 // the row spans -62 (avatar edge) to 100 + label.width
      k.add(row)
      popIn(tl, row, { at: rowAt, from: 0.6, dur: 0.6 })
      y += 140
    }
    if (ln.latestLocalTime) {
      const late = body(`Your latest night: ${fmtClock(ln.latestLocalTime)}.`, { size: 46, color: k.theme.fg })
      late.position.set(CX, y)
      k.add(late)
      riseIn(tl, late, { at: rowAt + 0.35 * s })
      y += 120
    }
    const cozy = body('Some conversations just belong to the night.', { size: 38, color: k.theme.muted, wrap: 800 })
    cozy.position.set(CX, Math.max(y + 30, 1700))
    k.add(cozy)
    riseIn(tl, cozy, { at: rowAt + 0.8 * s })
    tl.cue(rowAt, 'blip', { gain: 0.5 })
  })
}
