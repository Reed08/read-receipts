// The live player: a clock that drives the current slide's `seek(t)`, plus
// navigation, hold-to-pause, interactive gates and SFX cue firing. The clock
// is advanced by `tick(dt)`, so tests can drive it without rAF.

import { slideContext } from '../slides/context'
import type { SlideDef, SlideGate, SlideInstance, SlideMode } from '../slides/types'
import { W } from '../look/tokens'
import type { WrappedStats } from '../stats/types'
import type { Stage } from './stage'
import type { SfxCue } from './timeline'

export interface PlayerState {
  index: number
  slide: SlideDef
  t: number
  duration: number
  paused: boolean
  /** The open gate, once its choices are on screen. */
  gate: Pick<SlideGate, 'prompt' | 'choices'> | null
  ended: boolean
  /** The main show is over and the bonus round is waiting for a yes ("Want more?"). */
  bonusPrompt: boolean
  /** The slides in the current section (main or bonus), for the progress bars. */
  section: { start: number; count: number }
}

export interface PlayerOptions {
  stats: WrappedStats
  slides: SlideDef[]
  reducedMotion: boolean
  /** `video` previews the export cut (dev only). Default `live`. */
  mode?: SlideMode
  /** Index of the first bonus slide: the show stops before it and asks. */
  bonusFrom?: number
  /** Replay the current slide forever (dev `?slide=` URLs). */
  loop?: boolean
  onState?(s: PlayerState): void
  onCue?(cue: SfxCue): void
  /** A slide (re)started: cut sounds still scheduled for the previous one. */
  onSlideStart?(index: number): void
}

/** Longest frame step we accept, so a backgrounded tab doesn't skip a slide. */
const MAX_DT = 0.1

export class Player {
  private index = 0
  private t = 0
  /** Seconds on screen: keeps running while a gate loops `t` (background motion). */
  private ambient = 0
  private paused = false
  private held = false
  private ended = false
  /** The slides in the current section; only changes when a slide loads. */
  private section = { start: 0, count: 0 }
  private instance: SlideInstance | null = null
  private raf = 0
  private last = 0

  constructor(
    private stage: Stage | null,
    private o: PlayerOptions,
  ) {
    if (o.slides.length === 0) throw new Error('player: no slides')
  }

  get current(): SlideInstance | null {
    return this.instance
  }

  /** Show slide `index` at time `t`. */
  load(index: number, t = 0): void {
    this.instance?.destroy()
    this.index = Math.max(0, Math.min(index, this.o.slides.length - 1))
    const def = this.o.slides[this.index]
    const ctx = slideContext(def, this.o.stats, { mode: this.o.mode ?? 'live', reducedMotion: this.o.reducedMotion })
    this.stage?.root.addChild(ctx.root)
    this.instance = def.build(ctx)
    this.o.onSlideStart?.(this.index)
    this.ended = false
    this.section = this.sectionOf(this.index)
    this.t = t
    this.ambient = t
    // Draw (and report the new state) first: the live audio follows that
    // state, so cues fired before it could be dropped as "still silent".
    this.draw()
    if (t === 0) this.fireCues(-1, 0)
  }

  /** Advance the clock by `dt` seconds (when playing) and draw. */
  tick(dt: number): void {
    const inst = this.instance
    if (!inst) return
    if (!this.paused && !this.held && !this.ended) {
      const from = this.t
      const step = Math.min(Math.max(dt, 0), MAX_DT)
      let to = from + step
      this.ambient += step
      const gate = inst.gate
      if (gate?.isOpen() && to >= gate.loopEnd) {
        // Wait for an answer: loop the seamless stretch.
        const len = gate.loopEnd - gate.loopStart
        to = gate.loopStart + ((to - gate.loopStart) % len)
      } else {
        this.fireCues(from, to)
      }
      this.t = to
      if (this.t >= inst.duration) {
        if (this.o.loop) return this.load(this.index)
        if (this.index < this.o.slides.length - 1 && !this.atBonusBreak()) return this.load(this.index + 1)
        this.finish()
        return this.draw()
      }
    }
    this.draw()
  }

  /** Freeze on time `t` of the current slide (dev freeze-frames). */
  freeze(t: number): void {
    this.paused = true
    this.t = t
    this.ambient = t
    this.draw()
  }

  setPaused(p: boolean): void {
    this.paused = p
    this.emit()
  }

  togglePaused(): void {
    this.setPaused(!this.paused)
  }

  /** Hold to pause (pointer down > 200 ms). */
  setHeld(h: boolean): void {
    this.held = h
    this.emit()
  }

  next(): void {
    if (this.gateActive()) {
      this.answer({ type: 'skip' })
      return
    }
    if (this.bonusPrompt) return // only the "Want more?" buttons go on
    if (this.index < this.o.slides.length - 1 && !this.atBonusBreak()) this.load(this.index + 1)
    else {
      this.finish()
      this.draw()
    }
  }

  /** Park on the last frame of the slide: the show's end, or the "Want more?" break. */
  private finish(): void {
    this.t = this.instance?.duration ?? 0
    this.ended = true
  }

  /** The main show is over and the bonus round is waiting for a yes. */
  private get bonusPrompt(): boolean {
    return this.ended && this.atBonusBreak()
  }

  /** "Want more?": yes. Continues into the bonus round. */
  enterBonus(): void {
    if (this.bonusPrompt && this.o.bonusFrom !== undefined) this.load(this.o.bonusFrom)
  }

  /** The last main slide, with a bonus round after it. */
  private atBonusBreak(): boolean {
    return this.o.bonusFrom !== undefined && this.index === this.o.bonusFrom - 1
  }

  private sectionOf(index: number): { start: number; count: number } {
    const { slides } = this.o
    const kind = slides[index].section
    const start = slides.findIndex((d) => d.section === kind)
    return { start, count: slides.filter((d) => d.section === kind).length }
  }

  prev(): void {
    this.load(this.t > 1.5 || this.index === 0 ? this.index : this.index - 1)
  }

  /**
   * A tap at canvas coordinates. An open gate owns every tap (a miss is ignored, so it
   * can't skip the guess or go back; → / Space skip on purpose). Otherwise the left
   * third goes back and the rest forward.
   */
  tap(x: number, y: number): void {
    if (this.gateActive()) {
      this.answer({ type: 'tap', x, y })
      return
    }
    if (x < W / 3) this.prev()
    else this.next()
  }

  /** Choose gate option `index` (keys 1–9, screen-reader buttons). */
  choose(index: number): void {
    if (this.gateActive()) this.answer({ type: 'choose', index })
  }

  start(): void {
    const frame = (now: number) => {
      const dt = this.last ? (now - this.last) / 1000 : 0
      this.last = now
      this.tick(dt)
      this.raf = requestAnimationFrame(frame)
    }
    this.raf = requestAnimationFrame(frame)
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
    this.last = 0
  }

  destroy(): void {
    this.stop()
    this.instance?.destroy()
    this.instance = null
  }

  private gateActive(): boolean {
    const gate = this.instance?.gate
    return !!gate && gate.isOpen() && this.t >= gate.opensAt
  }

  /** Forward gate input; once the gate closes, carry on from its loop end. */
  private answer(e: Parameters<NonNullable<SlideInstance['onInput']>>[0]): boolean {
    const inst = this.instance
    if (!inst?.gate || !inst.onInput?.(e)) return false
    if (!inst.gate.isOpen() && this.t < inst.gate.loopEnd) {
      const from = this.t
      this.t = inst.gate.loopEnd
      this.fireCues(from, this.t)
    }
    this.draw()
    return true
  }

  /** Fire cues with from < at ≤ to. */
  private fireCues(from: number, to: number): void {
    if (!this.o.onCue || !this.instance) return
    for (const cue of this.instance.sfx) if (cue.at > from && cue.at <= to) this.o.onCue(cue)
  }

  private draw(): void {
    this.instance?.seek(this.t, this.ambient)
    this.stage?.render()
    this.emit()
  }

  private emit(): void {
    const inst = this.instance
    if (!inst || !this.o.onState) return
    const gate = inst.gate
    this.o.onState({
      index: this.index,
      slide: this.o.slides[this.index],
      t: this.t,
      duration: inst.duration,
      paused: this.paused || this.held,
      gate: gate && this.gateActive() ? { prompt: gate.prompt, choices: gate.choices } : null,
      ended: this.ended,
      bonusPrompt: this.bonusPrompt,
      section: this.section,
    })
  }
}
