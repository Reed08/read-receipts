// Thumb Marathon: words typed roll up, a stack of novels drops in, then the
// hours of thumb time (an estimate, and labelled as one).

import { Container, Graphics } from 'pixi.js'
import { popIn, riseIn } from '../../look/motion'
import { body, display, fitWidth, fmt } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import { buildSlide } from '../kit'
import type { Typing } from '../../stats/types'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 11, video: 6 }

const BOOK_COLORS = [palette.coral, palette.sky, palette.mint, palette.pink, palette.sun, palette.violet, palette.lime]
const MAX_BOOKS = 7
/** Books are at most `h` tall; the stack must fit in `room` px (between the caption and the baseline). */
const BOOK = { h: 96, gap: 10, baseY: 1290, room: 500 }

/** "about 21 hours" / "about 45 minutes". */
export function thumbTime(minutes: number): string {
  if (minutes < 120) return `${fmt(minutes)} minutes`
  return `${fmt(minutes / 60)} hours`
}

/** The line above the book's title. */
export function booksLine(novels: number): string {
  if (novels < 0.95) return `That's about ${fmt(novels * 100)}% of`
  if (novels < 1.05) return `That's about one copy of`
  return `That's about ${novels.toFixed(1)} copies of`
}

export function buildThumbMarathon(ctx: SlideContext): SlideInstance {
  const typing = ctx.stats.typing as Typing
  return buildSlide(ctx, themes.thumbMarathon, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.6
    const rng = ctx.rng('books')
    k.kicker('Thumb marathon')

    const words = display('0', { size: 230 })
    words.position.set(CX, 560)
    k.add(words)
    const cap = body('words typed', { size: 54, color: k.theme.muted })
    cap.position.set(CX, 730)
    k.add(cap)
    riseIn(tl, words, { at: 0.5 * s })
    riseIn(tl, cap, { at: 0.8 * s })
    const countAt = 0.6 * s
    const countDur = 1.8 * s
    k.countUp(words, { at: countAt, dur: countDur, to: typing.wordsSent, format: fmt })
    tl.after(() => fitWidth(words, CONTENT_W))
    k.ticks(countAt, countDur, 9, 0.3)

    // The stack: whole books, then a thinner one for the fraction.
    const count = Math.min(MAX_BOOKS, Math.max(1, Math.ceil(typing.novels)))
    const bookH = Math.min(BOOK.h, BOOK.room / count - BOOK.gap)
    const dropAt = countAt + countDur + 0.3 * s
    for (let i = 0; i < count; i++) {
      const frac = i === count - 1 && typing.novels < count ? typing.novels - (count - 1) : 1
      const w = rng.range(440, 560) * (frac >= 1 ? 1 : Math.max(0.35, frac))
      const book = new Container()
      book.addChild(
        new Graphics().roundRect(-w / 2, -bookH / 2, w, bookH, Math.min(14, bookH / 4)).fill({ color: BOOK_COLORS[i % BOOK_COLORS.length] }),
      )
      const y = BOOK.baseY - bookH / 2 - i * (bookH + BOOK.gap)
      book.position.set(CX + rng.range(-24, 24), y)
      k.add(book)
      const at = dropAt + i * 0.2 * s
      tl.to(book, { y: [-140, y] }, { at, dur: 0.75, ease: 'bounceOut' })
      tl.to(book, { alpha: [0, 1] }, { at, dur: 0.05, ease: 'linear' })
      tl.cue(at + 0.3, 'pop', { gain: 0.5 })
    }
    const stackDone = dropAt + (count - 1) * 0.2 * s + 0.8

    const line = body(booksLine(typing.novels), { size: 52, color: k.theme.fg })
    line.position.set(CX, 1400)
    const title = display(typing.novelRef.title, { size: 70, color: k.theme.accent, wrap: 900 })
    title.position.set(CX, 1490)
    k.add(line)
    k.add(title)
    riseIn(tl, line, { at: stackDone - 0.4 })
    riseIn(tl, title, { at: stackDone - 0.25 })

    const hoursAt = stackDone + 0.8 * s
    const hours = display(`About ${thumbTime(typing.typingMinutes)}`, { size: 84, wrap: 900 })
    hours.position.set(CX, 1650)
    const est = body('of thumb time, at 36 words a minute (an estimate)', { size: 34, color: k.theme.muted, wrap: 860 })
    est.position.set(CX, 1760)
    k.add(hours)
    k.add(est)
    popIn(tl, hours, { at: hoursAt, from: 0.7, dur: 0.6 })
    riseIn(tl, est, { at: hoursAt + 0.3 })
    tl.cue(hoursAt, 'chime', { gain: 0.7 })
  })
}
