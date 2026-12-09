// Keyboard Smash Hall of Fame (text only): your longest smashes, typed out
// one by one in chat bubbles, counting down so the longest comes last.

import { Container } from 'pixi.js'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { bubble } from '../../look/shapes'
import { body, display, fitWidth, setText } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import type { Smash } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 11, video: 8 }

const MAX_ROWS = 5

export function buildSmash(ctx: SlideContext): SlideInstance {
  const smashes = (ctx.stats.smashes as Smash[]).slice(0, MAX_ROWS)
  return buildSlide(ctx, themes.smash, LENGTH, (k) => {
    const { tl, s } = k
    k.kicker('Keyboard smash hall of fame')
    const head = display('Your finest mashing.', { size: 96, wrap: 880 })
    head.position.set(CX, 440)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const step = 1.3 * s
    smashes.forEach((sm, i) => {
      const first = i === 0
      const y = 720 + i * 235
      const row = new Container()
      row.position.set(CX, y)
      const w = 860
      row.addChild(bubble({ w, h: 150, color: first ? k.theme.accent : k.theme.fg, tail: i % 2 === 0 ? 'left' : 'right' }))
      // The longest one sits in a gold bubble; the others in cream.
      const typed = display('', { size: 66, color: palette.ink })
      row.addChild(typed)
      const chip = body(`${sm.length} letters${first ? ' · longest' : ''}`, { size: 30, weight: '700', color: k.theme.muted })
      chip.position.set(0, 112)
      row.addChild(chip)
      k.add(row)
      // Last place first: the longest lands at the end.
      const at = 1.3 * s + (smashes.length - 1 - i) * step
      popIn(tl, row, { at, from: 0.7, dur: 0.5 })
      tl.cue(at, first ? 'chime' : 'pop', { gain: first ? 0.7 : 0.5 })
      const typeDur = 0.7 * s
      tl.after((t) => {
        const n = Math.round(sm.text.length * progress(t, at + 0.2, typeDur))
        setText(typed, sm.text.slice(0, n))
        fitWidth(typed, w - 120)
      })
      k.ticks(at + 0.2, typeDur, Math.min(6, sm.text.length), 0.15)
    })
    const foot = body('No notes. Pure feeling.', { size: 36, color: k.theme.muted, wrap: CONTENT_W })
    foot.position.set(CX, 1860)
    k.add(foot)
    riseIn(tl, foot, { at: 1.3 * s + smashes.length * step })
  })
}
