// Signature Phrase (text only): the phrase you say more than anyone, in a
// big chat bubble.

import { burst } from '../../look/particles'
import { Container } from 'pixi.js'
import { popIn, riseIn } from '../../look/motion'
import { bubble } from '../../look/shapes'
import { body, display, fmt, plural } from '../../look/text'
import { CX, palette, themes } from '../../look/tokens'
import type { SignaturePhrase } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 9, video: 6.5 }

/** "48× more than anyone else", never below 2×. */
export function timesMore(sp: SignaturePhrase): string {
  return `${fmt(Math.max(2, Math.round(sp.vsOthers)))}× more than anyone else`
}

export function buildSignature(ctx: SlideContext): SlideInstance {
  const sp = ctx.stats.signaturePhrase as SignaturePhrase
  return buildSlide(ctx, themes.signature, LENGTH, (k) => {
    const { tl, live, rm } = k
    const s = live ? 1 : 0.7
    k.kicker('Signature phrase')
    const head = display('You have a thing you say.', { size: 90, wrap: 880 })
    head.position.set(CX, 440)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    const text = display(`“${sp.phrase}”`, { size: 88, color: palette.ink, wrap: 740 })
    const w = Math.min(920, Math.max(420, text.width + 130))
    const h = text.height + 120
    const view = bubble({ w, h, color: k.theme.fg, tail: 'right', radius: 80 })
    const holder = new Container()
    holder.addChild(view, text)
    holder.position.set(CX, 960)
    k.add(holder)
    const at = 1.6 * s
    popIn(tl, holder, { at, from: 0.4, dur: 0.8 })
    tl.cue(at, 'pop').cue(at + 0.05, 'chime', { gain: 0.6 })
    const confetti = burst(ctx.rng('confetti'), {
      at,
      x: CX,
      y: 960,
      count: rm ? 20 : 90,
      colors: [palette.sun, palette.pink, palette.mint, palette.sky, palette.cream],
      speed: [600, 1700],
      life: [1.4, 2.6],
      size: [18, 36],
    })
    k.add(confetti.view)
    tl.after(confetti.update)

    const count = display('0', { size: 120, color: k.theme.accent })
    count.position.set(CX, 1400)
    k.add(count)
    riseIn(tl, count, { at: at + 1.0 * s })
    k.countUp(count, { at: at + 1.0 * s, dur: 1.2 * s, to: sp.count, format: (n) => plural(n, 'time') })
    const more = body(`That's ${timesMore(sp)}.`, { size: 44, weight: '600', color: k.theme.fg, wrap: 860 })
    more.position.set(CX, 1540)
    k.add(more)
    riseIn(tl, more, { at: at + 2.4 * s })
    const foot = body('Never change.', { size: 36, color: k.theme.muted })
    foot.position.set(CX, 1640)
    k.add(foot)
    riseIn(tl, foot, { at: at + 2.9 * s })
  })
}
