// Top 5: countdown 5→2 as chat bubbles, a "Who's your #1?" guess, a typing
// drumroll, then the reveal with confetti.
//
// Two rules keep this a pure function of t:
//  - Everything that moves is either a timeline tween or set in an `after`
//    hook from t. The two never write the same property of the same object:
//    where both are needed, the hook drives an inner container.
//  - The only other state is the viewer's guess (`picked`), which changes
//    what some frames show but never depends on when it was made.

import { Container, Graphics, type Text } from 'pixi.js'
import { easings } from '../../engine/easing'
import { lerp, progress, timeline } from '../../engine/timeline'
import { backdrop } from '../../look/backdrop'
import { exitTo, popIn, riseIn, shake, swingIn, transition } from '../../look/motion'
import { burst } from '../../look/particles'
import { avatar, bubble, crown, type Tail } from '../../look/shapes'
import { body, display, fitWidth, fmt, plural } from '../../look/text'
import { CONTENT_W, CX, H, W, palette, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { SlideContext, SlideInput, SlideInstance } from '../types'
import { beats } from './beats'

const theme = themes.top5

/** Bubble colour per rank. */
const RANK_COLORS: Record<number, number> = {
  1: palette.sun,
  2: palette.tangerine,
  3: palette.pink,
  4: palette.sky,
  5: palette.mint,
}

/** Countdown rows: rank r sits at `top + (r − 1) · pitch`; rank 1's slot holds the placeholder. */
const ROW = { w: 900, h: 190, pitch: 220, top: 470 }
/** Guess choices (chat replies, alternating sides). */
const CHOICE = { w: 760, h: 170, ys: [820, 1050, 1280], dx: [-36, 36, -36] }
/** Where the drumroll bubble sits and the confetti bursts from. */
const FOCUS_Y = 900

/** Video auto-guess: the highlight hops through these choice indexes. */
const HOPS = [0, 1, 2, 0, 1, 2]

function setText(t: Text, s: string) {
  if (t.text !== s) t.text = s
}

/** The bouncing "typing…" dots: dot i rises on a phase-shifted half sine. */
function bounceDots(dots: Container[], phase: number, amp: number) {
  dots.forEach((d, i) => {
    const s = Math.max(0, Math.sin(phase - i * 0.9))
    d.y = -amp * s
    d.alpha = 0.55 + 0.45 * s
  })
}

export function buildTop5(ctx: SlideContext): SlideInstance {
  const { stats, root, reducedMotion: rm } = ctx
  const top = stats.topPeople
  if (!top) throw new Error('top-5: no topPeople section')
  const ranked = top.ranked
  const n = ranked.length
  const live = ctx.mode === 'live'
  const b = beats(ctx.mode, n - 1)
  const tl = timeline()
  const slotY = (rank: number) => ROW.top + (rank - 1) * ROW.pitch

  // ── Background ───────────────────────────────────────────────────────────
  const bd = backdrop(theme, ctx.rng('backdrop'))
  root.addChild(bd.view)
  // On the ambient clock, so it keeps drifting (not rewinding) while the guess waits.
  tl.after((_, ambient) => bd.update(ambient))
  transition(tl, root, rm)

  // ── Title → header ───────────────────────────────────────────────────────
  const title = new Container()
  title.position.set(CX, 860)
  const titleText = display(`Your Top ${n}`, { size: 170 })
  const when = stats.meta.isPartialYear ? 'so far in' : 'in'
  const sub = body(`The people you texted most ${when} ${stats.meta.year}`, {
    color: theme.muted,
    wrap: 760,
  })
  sub.y = 150
  title.addChild(titleText, sub)
  root.addChild(title)
  riseIn(tl, title, { at: b.titleIn, dur: 0.7 })
  tl.to(title, { y: [860, 190], scale: [1, 0.5] }, { at: b.titleUp, dur: 0.7, ease: 'quartInOut' })
  tl.to(sub, { alpha: [1, 0] }, { at: b.titleUp, dur: 0.3, ease: 'linear' })
  exitTo(tl, title, { to: 'fade', at: b.rowsOut, dur: 0.35 })
  tl.cue(b.titleIn, 'whoosh', { gain: 0.6 })

  // ── #1 placeholder: an empty slot that's "typing…" ───────────────────────
  const slot1 = new Container()
  slot1.position.set(CX, slotY(1))
  slot1.addChild(
    new Graphics()
      .roundRect(-ROW.w / 2, -ROW.h / 2, ROW.w, ROW.h, 64)
      .fill({ color: theme.fg, alpha: 0.06 })
      .stroke({ width: 5, color: theme.fg, alpha: 0.35 }),
  )
  const slot1Num = display('1', { size: 140, color: theme.accent })
  slot1Num.x = -ROW.w / 2 + 95
  slot1.addChild(slot1Num)
  const slot1Dots = [0, 1, 2].map((i) => {
    const d = new Graphics().circle(0, 0, 17).fill({ color: theme.fg })
    d.x = -ROW.w / 2 + 250 + i * 56
    slot1.addChild(d)
    return d
  })
  root.addChild(slot1)
  popIn(tl, slot1, { at: b.rowsDone - 0.25 })
  exitTo(tl, slot1, { to: 'fade', at: b.rowsOut, dur: 0.35 })
  tl.cue(b.rowsDone - 0.25, 'blip')
  tl.after((t) => bounceDots(slot1Dots, t * 2 * Math.PI * 1.4, 16))

  // ── Countdown rows, lowest rank first ────────────────────────────────────
  for (let i = 0; i < n - 1; i++) {
    const rank = n - i
    const r = ranked[rank - 1]
    const person = ctx.person(r.personId)
    const side: Tail = i % 2 === 0 ? 'left' : 'right'
    const row = new Container()
    row.position.set(CX, slotY(rank))
    row.addChild(bubble({ w: ROW.w, h: ROW.h, color: RANK_COLORS[rank], tail: side }))
    const num = display(String(rank), { size: 140, color: palette.ink })
    num.x = -ROW.w / 2 + 95
    const av = avatar(person, 58, palette.ink)
    av.x = -ROW.w / 2 + 245
    const name = display(shortName(person), { size: 72, color: palette.ink, anchor: { x: 0, y: 0.5 } })
    name.position.set(-ROW.w / 2 + 335, -24)
    fitWidth(name, ROW.w - 335 - 50)
    const count = body(plural(r.total, 'message'), {
      size: 40,
      weight: '600',
      color: palette.ink,
      anchor: { x: 0, y: 0.5 },
    })
    count.position.set(-ROW.w / 2 + 337, 46)
    count.alpha = 0.7
    row.addChild(num, av, name, count)
    root.addChild(row)

    const at = b.rowsAt + i * b.rowGap
    if (rm) riseIn(tl, row, { at })
    else swingIn(tl, row, { at, from: side })
    exitTo(tl, row, { to: side === 'left' ? 'right' : 'left', at: b.rowsOut + i * 0.06, dur: 0.4 })
    tl.cue(at, 'whoosh', { gain: 0.45 }).cue(at + 0.28, 'pop', { gain: 0.8 })
    tl.after((t) => {
      const p = easings.cubicOut(progress(t, at + 0.15, 0.8))
      setText(count, plural(Math.round(r.total * p), 'message'))
    })
  }

  // ── Footer: the top people's share of everything ─────────────────────────
  const allTexts = stats.totals.sent + stats.totals.received
  const topTexts = ranked.reduce((sum, r) => sum + r.total, 0)
  if (allTexts > 0) {
    const share = Math.round((100 * topTexts) / allTexts)
    const footer = body(`Together, that's ${share}% of all your texts.`, {
      size: 42,
      color: theme.muted,
      wrap: 860,
    })
    footer.position.set(CX, slotY(n) + ROW.h / 2 + 100)
    root.addChild(footer)
    riseIn(tl, footer, { at: b.rowsDone })
    exitTo(tl, footer, { to: 'fade', at: b.rowsOut, dur: 0.3 })
  }

  // ── Guess #1 ─────────────────────────────────────────────────────────────
  const answerId = ranked[0].personId
  const choiceIds = ctx.rng('choices').shuffle([answerId, ...top.decoys.slice(0, 2)])
  const answerIndex = choiceIds.indexOf(answerId)
  let picked: number | null = null
  let skipped = false

  const question = display("Who's your #1?", { size: 120 })
  question.position.set(CX, 440)
  const hint = body(live ? 'Tap your guess' : 'Take a guess…', { color: theme.muted })
  hint.position.set(CX, 560)
  root.addChild(question, hint)
  riseIn(tl, question, { at: b.guessIn })
  riseIn(tl, hint, { at: b.guessIn + 0.15 })
  exitTo(tl, question, { to: 'fade', at: b.choicesOut, dur: 0.3 })
  exitTo(tl, hint, { to: 'fade', at: b.choicesOut, dur: 0.3 })

  const choices = choiceIds.map((id, j) => {
    const person = ctx.person(id)
    const outer = new Container()
    outer.position.set(CX + CHOICE.dx[j], CHOICE.ys[j])
    const inner = new Container() // driven by the after-hook (bob, highlight)
    const tail: Tail = j % 2 === 0 ? 'left' : 'right'
    const base = bubble({ w: CHOICE.w, h: CHOICE.h, color: theme.fg, tail })
    const hi = bubble({ w: CHOICE.w, h: CHOICE.h, color: theme.accent, tail })
    const av = avatar(person, 52, palette.ink)
    av.x = -CHOICE.w / 2 + 100
    const name = display(shortName(person), { size: 72, color: palette.ink, anchor: { x: 0, y: 0.5 } })
    name.x = -CHOICE.w / 2 + 185
    fitWidth(name, CHOICE.w - 185 - 50)
    inner.addChild(base, hi, av, name)
    outer.addChild(inner)
    root.addChild(outer)
    const at = b.guessIn + 0.35 + j * 0.15
    popIn(tl, outer, { at })
    exitTo(tl, outer, { to: 'fade', at: b.choicesOut + j * 0.05, dur: 0.3 })
    tl.cue(at, 'pop', { gain: 0.6 })
    return { outer, inner, base, hi }
  })

  const loopLen = b.loopEnd - b.loopStart
  if (!live) {
    HOPS.forEach((_, k) => tl.cue(b.loopStart + (k * 0.9 * loopLen) / HOPS.length, 'blip', { gain: 0.5 }))
  } else {
    tl.cue(b.loopEnd, 'pop')
  }
  tl.after((t) => {
    const u = (t - b.loopStart) / loopLen
    const inLoop = u >= 0 && u < 1
    const hop = !live && inLoop && u < 0.9 ? HOPS[Math.floor((u / 0.9) * HOPS.length)] : -1
    const pick = live && picked !== null && t >= b.loopEnd ? easings.backOut(progress(t, b.loopEnd, 0.35)) : 0
    choices.forEach((c, j) => {
      // A seamless bob: zero offset at both ends of the loop.
      const w = 2 * Math.PI
      c.inner.y = inLoop && !rm ? 12 * (Math.sin(w * (u + j / 3)) - Math.sin((w * j) / 3)) : 0
      const chosen = hop === j || (pick > 0 && picked === j)
      // Swap rather than stack, so a fading highlighted bubble has no cream underneath.
      c.hi.visible = chosen
      c.base.visible = !chosen
      c.inner.scale.set(hop === j ? 1.05 : picked === j ? lerp(1, 1.08, pick) : 1)
      c.inner.alpha = pick > 0 && picked !== j ? lerp(1, 0.35, pick) : 1
    })
  })

  // ── Drumroll: a big incoming "typing…" bubble ────────────────────────────
  const drumCaption = display('And your #1 is…', { size: 96 })
  drumCaption.position.set(CX, 560)
  root.addChild(drumCaption)
  riseIn(tl, drumCaption, { at: b.drum })
  exitTo(tl, drumCaption, { to: 'fade', at: b.reveal, dur: 0.2 })

  const drumOuter = new Container()
  drumOuter.position.set(CX, FOCUS_Y)
  const drumInner = new Container()
  drumInner.addChild(bubble({ w: 500, h: 240, color: theme.fg, tail: 'left', radius: 120 }))
  const drumDots = [-1, 0, 1].map((i) => {
    const d = new Graphics().circle(0, 0, 28).fill({ color: theme.bg[1] })
    d.x = i * 94
    drumInner.addChild(d)
    return d
  })
  drumOuter.addChild(drumInner)
  root.addChild(drumOuter)
  popIn(tl, drumOuter, { at: b.drum + 0.1 })
  tl.to(drumOuter, { scale: [1, 1.8], alpha: [1, 0] }, { at: b.reveal, dur: 0.18, ease: 'quadOut' })
  tl.cue(b.drum + 0.1, 'drumroll', { dur: b.reveal - b.drum - 0.1 })
  const drumLen = b.reveal - b.drum
  tl.after((t) => {
    const tau = Math.max(0, t - b.drum)
    const ramp = progress(t, b.drum, drumLen)
    // Dot frequency ramps from 2 Hz to 7 Hz: phase = 2π(f0·τ + (f1 − f0)·τ²/2D).
    const phase = 2 * Math.PI * (2 * tau + (5 * tau * tau) / (2 * drumLen))
    bounceDots(drumDots, phase, 32)
    const amp = rm ? 0 : 18 * ramp * ramp
    drumInner.x = shake(t, amp)
    drumInner.y = shake(t, amp, 1.7)
    drumInner.scale.set(1 + 0.06 * ramp * Math.sin(phase * 0.5))
  })
  // The glows swell during the drumroll and settle after the reveal.
  tl.to(bd.glows, { scale: [1, 1.35] }, { at: b.drum, dur: drumLen, ease: 'quadIn' })
  tl.to(bd.glows, { scale: [1.35, 1.1] }, { at: b.reveal, dur: 1.2, ease: 'cubicOut' })

  // ── Reveal ───────────────────────────────────────────────────────────────
  const winner = ctx.person(answerId)
  const first = ranked[0]

  const ring = new Graphics().circle(0, 0, 200).stroke({ width: 14, color: theme.accent })
  ring.position.set(CX, FOCUS_Y)
  root.addChild(ring)
  tl.set(ring, { alpha: 0 }, 0)
  tl.to(ring, { scale: [0.3, 2.8], alpha: [1, 0] }, { at: b.reveal, dur: 0.8, ease: 'quartOut' })

  const confetti = burst(ctx.rng('confetti'), {
    at: b.reveal,
    x: CX,
    y: FOCUS_Y,
    count: rm ? 36 : 160,
    colors: [palette.sun, palette.pink, palette.mint, palette.sky, palette.tangerine, palette.cream],
    shapes: ['confetti', 'confetti', 'dot', 'bubble'],
    speed: [700, 2200],
    life: [1.8, 3.4],
    size: [22, 44],
  })
  root.addChild(confetti.view)
  tl.after(confetti.update)

  const hero = avatar(winner, 190, palette.ink)
  hero.position.set(CX, 760)
  root.addChild(hero)
  popIn(tl, hero, { at: b.reveal, dur: 0.9 })

  const crownView = crown(190, theme.accent)
  crownView.position.set(CX + 105, 545)
  root.addChild(crownView)
  tl.to(crownView, { y: [290, 545], rotation: [-0.6, 0.22] }, { at: b.reveal + 0.3, dur: 0.7, ease: 'bounceOut' })
  tl.to(crownView, { alpha: [0, 1] }, { at: b.reveal + 0.3, dur: 0.1, ease: 'linear' })

  const winName = display(shortName(winner), { size: 230 })
  winName.position.set(CX, 1100)
  fitWidth(winName, CONTENT_W)
  root.addChild(winName)
  popIn(tl, winName, { at: b.reveal + 0.15, from: 0.6, dur: 0.7 })

  const winCount = display(plural(first.total, 'message'), { size: 96, color: theme.accent })
  winCount.position.set(CX, 1275)
  root.addChild(winCount)
  riseIn(tl, winCount, { at: b.reveal + 0.35 })
  tl.after((t) => {
    const p = easings.quartOut(progress(t, b.reveal + 0.35, 1.2))
    setText(winCount, plural(Math.round(first.total * p), 'message'))
  })

  const days = daysInRange(stats.meta.rangeStart, stats.meta.rangeEnd)
  const perDay = first.total / days
  const rate = perDay >= 1.5 ? `about ${fmt(perDay)} a day` : `about ${fmt(perDay * 7)} a week`
  const detail = body(`That's ${rate}.`, { color: theme.fg })
  detail.position.set(CX, 1385)
  const split = body(`You sent ${fmt(first.sent)} · ${shortName(winner)} sent ${fmt(first.received)}`, {
    size: 38,
    color: theme.muted,
  })
  split.position.set(CX, 1455)
  fitWidth(split, CONTENT_W)
  root.addChild(detail, split)
  riseIn(tl, detail, { at: b.reveal + 0.7 })
  riseIn(tl, split, { at: b.reveal + 0.85 })

  // Live only: how the viewer's guess went. Its text is set when they choose.
  const verdict = display('', { size: 76, color: theme.accent })
  verdict.position.set(CX, 1620)
  verdict.visible = false
  root.addChild(verdict)
  riseIn(tl, verdict, { at: b.reveal + 1.3 })

  const flash = new Graphics().rect(0, 0, W, H).fill({ color: 0xffffff })
  flash.visible = !rm
  root.addChild(flash)
  tl.set(flash, { alpha: 0 }, 0)
  tl.to(flash, { alpha: [0.8, 0] }, { at: b.reveal, dur: 0.45, ease: 'quadOut' })
  tl.cue(b.reveal, 'pop').cue(b.reveal + 0.05, 'chime')

  tl.extend(b.end)

  // ── Interaction (live) ───────────────────────────────────────────────────
  function choose(j: number): boolean {
    if (picked !== null || skipped || j < 0 || j >= choiceIds.length) return false
    picked = j
    const right = j === answerIndex
    verdict.text = right ? 'You called it.' : `Not ${shortName(ctx.person(choiceIds[j]))}? Plot twist.`
    fitWidth(verdict, CONTENT_W)
    verdict.visible = true
    return true
  }

  function hitChoice(x: number, y: number): number {
    return choices.findIndex((_, j) => {
      const cx = CX + CHOICE.dx[j]
      return Math.abs(x - cx) <= CHOICE.w / 2 && Math.abs(y - CHOICE.ys[j]) <= CHOICE.h / 2
    })
  }

  function onInput(e: SlideInput): boolean {
    if (!live) return false
    if (e.type === 'skip') {
      if (picked !== null || skipped) return false
      skipped = true
      return true
    }
    if (e.type === 'choose') return choose(e.index)
    const hit = hitChoice(e.x, e.y)
    if (hit >= 0) return choose(hit)
    // A tap beside the choices is ignored while the guess is open, so it can't skip it
    // or go back. → / Space skip on purpose.
    return picked === null && !skipped
  }

  return {
    duration: b.end,
    seek: (t, ambient) => tl.seek(t, ambient),
    sfx: tl.cues,
    gate: live
      ? {
          loopStart: b.loopStart,
          loopEnd: b.loopEnd,
          opensAt: b.guessIn + 0.35,
          prompt: "Who's your #1? Guess before the reveal.",
          choices: choiceIds.map((id) => shortName(ctx.person(id))),
          isOpen: () => picked === null && !skipped,
        }
      : undefined,
    onInput,
    destroy: () => root.destroy({ children: true }),
  }
}

function daysInRange(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)
  return Math.max(1, Math.round(ms / 86_400_000) + 1)
}
