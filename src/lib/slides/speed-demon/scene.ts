// Speed Demon vs. Playing It Cool: two avatars race along their lanes. The
// quickest replier arrives at once; the slowest takes their time. (The race
// is exaggerated for the joke, but the numbers underneath are real medians.)

import { Container, Graphics } from 'pixi.js'
import { popIn, riseIn } from '../../look/motion'
import { avatar } from '../../look/shapes'
import { body, display, fitWidth, fmtDuration } from '../../look/text'
import { CX, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { PersonReply, ReplySpeed } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 11, video: 7 }

const LANE = { x0: 150, x1: 930 }

export function buildSpeedDemon(ctx: SlideContext): SlideInstance {
  const rs = ctx.stats.replySpeed as ReplySpeed
  return buildSlide(ctx, themes.speedDemon, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.65
    k.kicker('Reply speed')
    const head = display('Who answers you fastest?', { size: 92, wrap: 880 })
    head.position.set(CX, 420)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const goAt = 1.7 * s
    tl.cue(goAt, 'whoosh', { gain: 0.6 })
    const lane = (r: PersonReply, tag: string, y: number, tagColor: number, arrive: number, ease: 'cubicOut' | 'quadInOut') => {
      const person = ctx.person(r.personId)
      const holder = new Container()
      holder.position.set(0, y)
      const track = new Graphics()
        .roundRect(LANE.x0, -8, LANE.x1 - LANE.x0, 16, 8)
        .fill({ color: k.theme.fg, alpha: 0.18 })
      const flag = new Graphics().rect(LANE.x1 + 30, -52, 8, 104).fill({ color: k.theme.fg, alpha: 0.5 })
      const chip = body(tag.toUpperCase(), { size: 34, weight: '700', letterSpacing: 5, color: tagColor, anchor: { x: 0, y: 0.5 } })
      chip.position.set(LANE.x0 - 60, -112)
      const av = avatar(person, 70, palette.ink)
      holder.addChild(track, flag, chip, av)
      k.add(holder)
      riseIn(tl, holder, { at: 1.0 * s, dur: 0.5 })
      tl.to(av, { x: [LANE.x0, LANE.x1] }, { at: goAt, dur: arrive, ease })
      const name = display(shortName(person), { size: 64, color: k.theme.fg, anchor: { x: 0.5, y: 0.5 } })
      fitWidth(name, 700)
      name.position.set(CX, y + 130)
      const time = body(`replies in about ${fmtDuration(r.medianSec)}`, { size: 42, color: tagColor })
      time.position.set(CX, y + 205)
      k.add(name)
      k.add(time)
      const doneAt = goAt + arrive
      riseIn(tl, name, { at: doneAt, dur: 0.5 })
      riseIn(tl, time, { at: doneAt + 0.15, dur: 0.5 })
      return doneAt
    }
    const fastDone = lane(rs.fastest, 'Speed demon', 710, palette.lime, 0.9 * s, 'cubicOut')
    const slowDone = lane(rs.slowest, 'Playing it cool', 1110, palette.sky, 3.6 * s, 'quadInOut')
    tl.cue(fastDone, 'pop', { gain: 0.8 })
    tl.cue(slowDone, 'blip', { gain: 0.6 })

    if (rs.myMedianSec !== null) {
      const mine = body(`Your own typical reply: ${fmtDuration(rs.myMedianSec)}.`, { size: 48, weight: '600', color: k.theme.fg, wrap: 880 })
      mine.position.set(CX, 1590)
      k.add(mine)
      popIn(tl, mine, { at: slowDone + 0.5 * s, from: 0.7, dur: 0.6 })
    }
    const foot = body("Medians, so one slow Tuesday doesn't count.", { size: 34, color: k.theme.muted, wrap: 860 })
    foot.position.set(CX, 1720)
    k.add(foot)
    riseIn(tl, foot, { at: slowDone + 0.9 * s })
  })
}
