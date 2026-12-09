// Laugh Report: a bar battle between lol, lmao, haha, 😂, 💀 and "Haha"
// reactions. The bars grow together; the winner gets the crown.

import { Container, Graphics } from 'pixi.js'
import { easings } from '../../engine/easing'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { burst } from '../../look/particles'
import { crown } from '../../look/shapes'
import { body, display, fitWidth, fmt, setText } from '../../look/text'
import { CX, palette, themes } from '../../look/tokens'
import type { LaughKind, Laughs } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 10, video: 7 }

export const LAUGH_LABELS: Record<LaughKind, string> = {
  lol: 'lol',
  lmao: 'lmao',
  haha: 'haha',
  crying: '😂',
  skull: '💀',
  hahaTapbacks: '“Haha” reactions',
}

/** The bars, biggest first, without empty ones. */
export function laughRows(l: Laughs): { kind: LaughKind; count: number }[] {
  const kinds: LaughKind[] = ['lol', 'lmao', 'haha', 'crying', 'skull', 'hahaTapbacks']
  return kinds
    .map((kind) => ({ kind, count: l[kind] }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
}

export function textLaughs(l: Laughs): number {
  return l.lol + l.lmao + l.haha + l.crying + l.skull
}

/** Who wins, as a sentence subject. */
const WINNER_NAME: Record<LaughKind, string> = {
  ...LAUGH_LABELS,
  hahaTapbacks: 'The “Haha” reaction',
}

const ROW = { y0: 600, pitch: 160, barX: 360, barW: 500, barH: 70 }

export function buildLaughReport(ctx: SlideContext): SlideInstance {
  const l = ctx.stats.laughs as Laughs
  const rows = laughRows(l)
  const max = Math.max(...rows.map((r) => r.count), 1)
  return buildSlide(ctx, themes.laughReport, LENGTH, (k) => {
    const { tl, live, rm } = k
    const s = live ? 1 : 0.65
    k.kicker('The laugh report')
    const head = display('How do you laugh?', { size: 96, wrap: 880 })
    head.position.set(CX, 400)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const growAt = 1.3 * s
    const growDur = 1.8 * s
    const barDone = growAt + growDur + (rows.length - 1) * 0.1 * s
    rows.forEach((r, i) => {
      const y = ROW.y0 + i * ROW.pitch
      const winner = r.kind === l.winner
      const row = new Container()
      row.position.set(0, y)
      const label = display(LAUGH_LABELS[r.kind], { size: 64, color: k.theme.fg, anchor: { x: 0, y: 0.5 } })
      label.position.set(70, 0)
      fitWidth(label, ROW.barX - 70 - 30)
      const bar = new Graphics()
      bar.x = ROW.barX
      const frac = r.count / max
      const num = display('0', { size: 52, color: k.theme.fg, anchor: { x: 0, y: 0.5 } })
      row.addChild(label, bar, num)
      k.add(row)
      const at = growAt + i * 0.1 * s
      riseIn(tl, row, { at: 0.8 * s + i * 0.08, dur: 0.5, by: 30 })
      tl.after((t) => {
        const p = progress(t, at, growDur)
        const e = easings.quartOut(p)
        // Redrawn at its width each frame, so the round ends never stretch.
        bar.clear()
        const w = ROW.barW * frac * e
        if (w >= 1) bar.roundRect(0, -ROW.barH / 2, w, ROW.barH, Math.min(ROW.barH / 2, w / 2)).fill({ color: winner ? k.theme.accent : palette.cream })
        setText(num, fmt(Math.round(r.count * e)))
        num.x = ROW.barX + ROW.barW * frac * e + 24
      })
    })
    k.ticks(growAt, growDur, 9, 0.22)

    // The crown lands on the winner's bar.
    const wi = rows.findIndex((r) => r.kind === l.winner)
    const wy = ROW.y0 + wi * ROW.pitch
    const crownAt = barDone + 0.5 * s
    const c = crown(110, k.theme.accent)
    c.position.set(ROW.barX + ROW.barW * (rows[wi].count / max) - 10, wy - 78)
    k.add(c)
    tl.to(c, { y: [wy - 400, wy - 78], rotation: [-0.5, 0.2] }, { at: crownAt, dur: 0.7, ease: 'bounceOut' })
    tl.to(c, { alpha: [0, 1] }, { at: crownAt, dur: 0.1, ease: 'linear' })
    const confetti = burst(ctx.rng('confetti'), {
      at: crownAt + 0.35,
      x: c.x,
      y: wy,
      count: rm ? 20 : 80,
      colors: [palette.sun, palette.pink, palette.mint, palette.sky, palette.cream],
      speed: [500, 1400],
      angle: [-Math.PI, 0],
      life: [1.4, 2.6],
    })
    k.add(confetti.view)
    tl.after(confetti.update)
    tl.cue(crownAt + 0.35, 'pop').cue(crownAt + 0.4, 'chime', { gain: 0.8 })

    const win = display(`${WINNER_NAME[l.winner]} takes the crown.`, { size: 84, wrap: 900 })
    win.position.set(CX, 1570)
    k.add(win)
    popIn(tl, win, { at: crownAt + 0.5, from: 0.7, dur: 0.6 })
    const parts = [`${fmt(textLaughs(l))} laughs in text`]
    if (l.hahaTapbacks > 0) parts.push(`${fmt(l.hahaTapbacks)} “Haha” reactions`)
    const tot = body(`${parts.join(', plus ')}.`, { size: 38, color: k.theme.muted, wrap: 880 })
    tot.position.set(CX, 1700)
    k.add(tot)
    riseIn(tl, tot, { at: crownAt + 0.9 })
  })
}
