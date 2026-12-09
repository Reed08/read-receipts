// Longest Streak: one dot per day in a row, lighting up in order.

import { Graphics } from 'pixi.js'
import { popIn, riseIn } from '../../look/motion'
import { avatar } from '../../look/shapes'
import { body, display, fitWidth, fmt, fmtDate } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { Streak } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 10, video: 7 }

const GRID = { w: 880, h: 440, y: 1330 }

export function buildStreak(ctx: SlideContext): SlideInstance {
  const st = ctx.stats.streak as Streak
  const person = ctx.person(st.personId)
  return buildSlide(ctx, themes.streak, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.7
    k.kicker('Longest streak')
    const av = avatar(person, 90, palette.ink)
    av.position.set(CX, 470)
    k.add(av)
    popIn(tl, av, { at: 0.5 * s, dur: 0.7 })
    const name = display(`You and ${shortName(person)}`, { size: 90 })
    name.position.set(CX, 640)
    fitWidth(name, CONTENT_W)
    k.add(name)
    riseIn(tl, name, { at: 0.8 * s })

    const countAt = 1.5 * s
    const countDur = Math.min(3.2, 1 + st.days * 0.05) * s
    const big = display('0', { size: 230, color: k.theme.accent })
    big.position.set(CX, 850)
    k.add(big)
    riseIn(tl, big, { at: countAt - 0.2 })
    k.countUp(big, { at: countAt, dur: countDur, to: st.days, format: fmt, ease: 'quadOut' })
    k.ticks(countAt, countDur, 10, 0.22)
    const sub = body(`${st.days === 1 ? 'day' : 'days'} in a row, texting both ways`, { size: 42, color: k.theme.fg })
    sub.position.set(CX, 1000)
    k.add(sub)
    riseIn(tl, sub, { at: countAt + 0.2 })

    // One dot per day; the grid is sized to fit however long the streak is.
    const cols = Math.max(1, Math.ceil(Math.sqrt((st.days * GRID.w) / GRID.h)))
    const rows = Math.ceil(st.days / cols)
    const cell = Math.min(GRID.w / cols, GRID.h / rows)
    const dots: Graphics[] = []
    for (let i = 0; i < st.days; i++) {
      const d = new Graphics().circle(0, 0, cell * 0.36).fill({ color: i === st.days - 1 ? palette.sun : palette.cream })
      d.position.set(CX - (cols * cell) / 2 + (i % cols) * cell + cell / 2, GRID.y - GRID.h / 2 + Math.floor(i / cols) * cell + cell / 2 + (GRID.h - rows * cell) / 2)
      k.add(d)
      dots.push(d)
    }
    tl.set(dots, { alpha: 0 }, 0)
    tl.to(dots, { alpha: [0, 1], scale: [0.2, 1] }, { at: countAt, dur: 0.3, ease: 'backOut', stagger: countDur / Math.max(1, st.days) })

    const range = body(`${fmtDate(st.start)} to ${fmtDate(st.end)}`, { size: 40, weight: '600', color: k.theme.fg })
    range.position.set(CX, 1640)
    k.add(range)
    riseIn(tl, range, { at: countAt + countDur + 0.2 })
    const foot = body('Not a single day off.', { size: 36, color: k.theme.muted })
    foot.position.set(CX, 1720)
    k.add(foot)
    riseIn(tl, foot, { at: countAt + countDur + 0.6 })
    tl.cue(countAt + countDur, 'chime', { gain: 0.6 })
  })
}
