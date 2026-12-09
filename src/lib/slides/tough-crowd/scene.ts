// Tough Crowd: who reacts to your messages the most, and who is hardest to
// impress. Rates, not counts, so a quiet texter isn't unfairly "tough".

import { popIn, riseIn } from '../../look/motion'
import { body, display, fmt } from '../../look/text'
import { CX, palette, themes } from '../../look/tokens'
import type { Reactions } from '../../stats/types'
import { pct } from '../alt'
import { buildSlide } from '../kit'
import { personCard } from '../parts'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 9, video: 6 }

export function buildToughCrowd(ctx: SlideContext): SlideInstance {
  const r = ctx.stats.reactions as Reactions
  return buildSlide(ctx, themes.toughCrowd, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.65
    k.kicker('Tough crowd')
    const head = display('Who reacts to your texts?', { size: 100, wrap: 880 })
    head.position.set(CX, 440)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const a = 1.4 * s
    const b = 2.8 * s
    personCard(k, {
      person: ctx.person(r.mostReactive.personId),
      tag: 'Biggest fan',
      tagColor: palette.lime,
      line: `Reacts to ${pct(r.mostReactive.rate)} of your messages.`,
      y: 820,
      at: a,
    })
    tl.cue(a, 'pop', { gain: 0.7 })
    personCard(k, {
      person: ctx.person(r.toughCrowd.personId),
      tag: 'Hardest to impress',
      tagColor: palette.sky,
      line: `Reacts to ${pct(r.toughCrowd.rate)}. A tapback from them is a win.`,
      y: 1140,
      at: b,
    })
    tl.cue(b, 'pop', { gain: 0.7 })

    const countAt = 4.4 * s
    const count = display('0', { size: 150, color: k.theme.accent })
    count.position.set(CX, 1490)
    k.add(count)
    riseIn(tl, count, { at: countAt })
    k.countUp(count, { at: countAt, dur: 1.4 * s, to: r.received, format: fmt })
    k.ticks(countAt, 1.4 * s, 8, 0.25)
    const label = body('tapbacks on your messages', { size: 42, color: k.theme.fg })
    label.position.set(CX, 1610)
    k.add(label)
    riseIn(tl, label, { at: countAt + 0.2 })
    const foot = body(`You gave ${fmt(r.given)} of your own.`, { size: 38, color: k.theme.muted })
    foot.position.set(CX, 1700)
    k.add(foot)
    popIn(tl, foot, { at: countAt + 1.6 * s, from: 0.8, dur: 0.5 })
  })
}
