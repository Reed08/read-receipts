// Who Said It? (text only, live only). One round per slide: a line a friend
// sent you and three people to guess from. The guess is a gate, like Top 5's: the
// player holds the stretch [loopStart, loopEnd] until you choose or skip.
// The video never includes it, but the export code builds every mode, so the
// video cut just plays the reveal.

import { Container } from 'pixi.js'
import { easings } from '../../engine/easing'
import { lerp, progress } from '../../engine/timeline'
import { exitTo, popIn, riseIn } from '../../look/motion'
import { avatar, bubble, type Tail } from '../../look/shapes'
import { body, display, fitWidth } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { WhoSaidIt } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInput, SlideInstance } from '../types'

export const LENGTH = { live: 8, video: 8 }

const CHOICE = { w: 800, h: 160, ys: [1190, 1390, 1590] }
/** Where each choice is drawn, so taps hit what the viewer sees. */
const choiceX = (j: number) => CX + (j % 2 === 0 ? -24 : 24)
const FIRST_CHOICE_AT = 2.0
const LOOP_START = 3.1
const LOOP_END = 3.7

export function buildWhoSaidIt(round: number) {
  return (ctx: SlideContext): SlideInstance => {
    const q = (ctx.stats.whoSaidIt as WhoSaidIt[])[round]
    const live = ctx.mode === 'live'
    let picked: number | null = null
    let skipped = false
    const answerIndex = q.choices.indexOf(q.answerId)
    const answerName = shortName(ctx.person(q.answerId))
    let verdict: ReturnType<typeof display>

    const inst = buildSlide(ctx, themes.whoSaidIt, LENGTH, (k) => {
      const { tl } = k
      k.kicker(`Who said it? · ${round + 1}`)

      const text = display(`“${q.phrase}”`, { size: 62, color: palette.ink, wrap: 740 })
      const w = Math.min(880, Math.max(420, text.width + 120))
      const h = text.height + 110
      const holder = new Container()
      holder.addChild(bubble({ w, h, color: k.theme.fg, tail: 'left', radius: 70 }), text)
      holder.position.set(CX, 640)
      k.add(holder)
      popIn(tl, holder, { at: 0.5, from: 0.6, dur: 0.7 })
      tl.cue(0.5, 'pop')

      const ask = display('Whose words are these?', { size: 76, wrap: CONTENT_W })
      ask.position.set(CX, 1000)
      k.add(ask)
      riseIn(tl, ask, { at: 1.3 })
      const hint = body(live ? 'Tap your guess' : 'Take a guess…', { size: 38, color: k.theme.muted })
      hint.position.set(CX, 1090)
      k.add(hint)
      riseIn(tl, hint, { at: 1.5 })
      exitTo(tl, hint, { to: 'fade', at: LOOP_END + 0.1, dur: 0.3 })

      const choices = q.choices.map((id, j) => {
        const person = ctx.person(id)
        const outer = new Container()
        outer.position.set(choiceX(j), CHOICE.ys[j])
        const inner = new Container() // driven by the hook below
        const tail: Tail = j % 2 === 0 ? 'left' : 'right'
        const base = bubble({ w: CHOICE.w, h: CHOICE.h, color: k.theme.fg, tail })
        const hit = bubble({ w: CHOICE.w, h: CHOICE.h, color: k.theme.accent, tail })
        const miss = bubble({ w: CHOICE.w, h: CHOICE.h, color: palette.coral, tail })
        const av = avatar(person, 52, palette.ink)
        av.x = -CHOICE.w / 2 + 100
        const name = display(shortName(person), { size: 70, color: palette.ink, anchor: { x: 0, y: 0.5 } })
        name.x = -CHOICE.w / 2 + 185
        fitWidth(name, CHOICE.w - 185 - 50)
        hit.visible = false
        miss.visible = false
        inner.addChild(base, hit, miss, av, name)
        outer.addChild(inner)
        k.add(outer)
        const at = FIRST_CHOICE_AT + j * 0.15
        popIn(tl, outer, { at })
        tl.cue(at, 'pop', { gain: 0.5 })
        return { inner, base, hit, miss }
      })

      tl.after((t) => {
        const p = progress(t, LOOP_END, 0.35)
        const rv = p > 0 ? easings.backOut(p) : 0 // backOut(0) isn't exactly 0
        choices.forEach((c, j) => {
          const correct = j === answerIndex
          const wrong = picked === j && !correct
          c.hit.visible = rv > 0 && correct
          c.miss.visible = rv > 0 && wrong
          c.base.visible = !(c.hit.visible || c.miss.visible)
          c.inner.scale.set(correct ? lerp(1, 1.06, rv) : 1)
          c.inner.alpha = rv > 0 && !correct && !wrong ? lerp(1, 0.35, rv) : 1
        })
      })
      tl.cue(LOOP_END, 'pop').cue(LOOP_END + 0.1, 'chime', { gain: 0.5 })

      verdict = display(`That was ${answerName}.`, { size: 76, color: k.theme.accent, wrap: CONTENT_W })
      verdict.position.set(CX, 1800)
      fitWidth(verdict, CONTENT_W)
      k.add(verdict)
      riseIn(tl, verdict, { at: LOOP_END + 0.3 })
    })

    function choose(j: number): boolean {
      if (picked !== null || skipped || j < 0 || j >= q.choices.length) return false
      picked = j
      verdict.text = j === answerIndex ? 'Nailed it.' : `Nope, that was ${answerName}.`
      fitWidth(verdict, CONTENT_W)
      return true
    }

    function onInput(e: SlideInput): boolean {
      if (!live) return false
      if (e.type === 'skip') {
        if (picked !== null || skipped) return false
        skipped = true
        return true
      }
      if (e.type === 'choose') return choose(e.index)
      const hit = CHOICE.ys.findIndex(
        (y, j) => Math.abs(e.x - choiceX(j)) <= CHOICE.w / 2 && Math.abs(e.y - y) <= CHOICE.h / 2,
      )
      if (hit >= 0) return choose(hit)
      // A tap beside the choices (reading the quote) is ignored while the guess is open,
      // so it can't skip the round or leave the slide. → / Space skip on purpose.
      return picked === null && !skipped
    }

    return {
      ...inst,
      onInput,
      gate: live
        ? {
            opensAt: FIRST_CHOICE_AT + 0.15,
            loopStart: LOOP_START,
            loopEnd: LOOP_END,
            prompt: 'Who said it? Pick one.',
            choices: q.choices.map((id) => shortName(ctx.person(id))),
            isOpen: () => picked === null && !skipped,
          }
        : undefined,
    }
  }
}
