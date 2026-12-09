// The in-house timeline (PLAN.md §5). Tweens are declared up front; `seek(t)`
// is stateless: for every (target, property) channel it applies the last
// tween that started at or before `t` (clamped and eased), or the first
// tween's start value when `t` is before all of them. Seeking in any order
// therefore gives identical results, which is what frame-by-frame export
// needs. Derived state (counters, particles) goes in `after` hooks, which run
// after the tweens on every seek and must also be pure functions of `t` (and
// of `ambient`, for background motion; see `seek`).

import { resolveEase, type Ease, type EaseName } from './easing'
import type { SfxName } from './sfx'

/** `[from, to]`, or a single number to set (from = to). */
export type PropValue = readonly [number, number] | number
export type Props = Record<string, PropValue>

export interface TweenOptions {
  /** Start time in seconds. */
  at: number
  /** Duration in seconds; 0 (the default) sets the value instantly at `at`. */
  dur?: number
  ease?: EaseName | Ease
  /** With several targets: target i starts at `at + i * stagger`. */
  stagger?: number
}

export interface SfxCue {
  at: number
  sound: SfxName
  /** 0–1, default 1. */
  gain?: number
  /** Playback length for sustained sounds (drumroll), seconds. */
  dur?: number
}

interface Tween {
  start: number
  dur: number
  from: number
  to: number
  ease: Ease
}

interface Channel {
  apply: (v: number) => void
  tweens: Tween[] // sorted by start; equal starts keep insertion order
}

type Settable = { set: (v: number) => void }

function isSettable(v: unknown): v is Settable {
  return typeof v === 'object' && v !== null && typeof (v as Settable).set === 'function'
}

/** Resolve `'x'`, `'scale'` (→ `scale.set(v)`) or a dotted path like `'scale.x'` to a setter. */
function setterFor(target: object, path: string): (v: number) => void {
  const parts = path.split('.')
  let parent = target as Record<string, unknown>
  for (const part of parts.slice(0, -1)) {
    const next = parent[part]
    if (typeof next !== 'object' || next === null) {
      throw new Error(`timeline: no object at "${part}" in "${path}"`)
    }
    parent = next as Record<string, unknown>
  }
  const key = parts[parts.length - 1]
  const current = parent[key]
  if (isSettable(current)) return (v) => current.set(v)
  return (v) => {
    parent[key] = v
  }
}

export class Timeline {
  private channels = new Map<object, Map<string, Channel>>()
  private hooks: ((t: number, ambient: number) => void)[] = []
  private end = 0
  private sorted = true
  readonly cues: SfxCue[] = []

  /** Tween `props` on one or more targets. */
  to(targets: object | readonly object[], props: Props, opts: TweenOptions): this {
    const list = Array.isArray(targets) ? targets : [targets]
    const ease = resolveEase(opts.ease)
    const dur = Math.max(0, opts.dur ?? 0)
    list.forEach((target, i) => {
      const start = opts.at + i * (opts.stagger ?? 0)
      for (const [path, value] of Object.entries(props)) {
        const [from, to] = typeof value === 'number' ? [value, value] : value
        this.channel(target, path).tweens.push({ start, dur, from, to, ease })
        this.end = Math.max(this.end, start + dur)
      }
    })
    this.sorted = false
    return this
  }

  /** Set values instantly at `at` (a zero-length tween). */
  set(targets: object | readonly object[], props: Record<string, number>, at: number): this {
    return this.to(targets, props, { at, dur: 0 })
  }

  /** Run `fn(t, ambient)` after the tweens on every seek, for state derived from them. */
  after(fn: (t: number, ambient: number) => void): this {
    this.hooks.push(fn)
    return this
  }

  /** Register a sound effect. Cues never change visual state. */
  cue(at: number, sound: SfxName, opts: { gain?: number; dur?: number } = {}): this {
    this.cues.push({ at, sound, ...opts })
    this.cues.sort((a, b) => a.at - b.at)
    return this
  }

  /** The end of the last tween, or a longer length set with `extend`. */
  get duration(): number {
    return this.end
  }

  /** Make the timeline at least `seconds` long (e.g. a hold at the end). */
  extend(seconds: number): this {
    this.end = Math.max(this.end, seconds)
    return this
  }

  /**
   * Apply the state for slide time `t`. `ambient` (default `t`) is how long the
   * slide has been on screen: it keeps running while the live player loops `t`
   * at an interactive gate, so background motion driven by it never rewinds.
   * Tweens use only `t`.
   */
  seek(t: number, ambient = t): void {
    if (!this.sorted) {
      // Stable sort: equal starts keep insertion order, so the later one wins.
      for (const byPath of this.channels.values()) {
        for (const ch of byPath.values()) ch.tweens.sort((a, b) => a.start - b.start)
      }
      this.sorted = true
    }
    for (const byPath of this.channels.values()) {
      for (const ch of byPath.values()) ch.apply(valueAt(ch.tweens, t))
    }
    for (const hook of this.hooks) hook(t, ambient)
  }

  private channel(target: object, path: string): Channel {
    let byPath = this.channels.get(target)
    if (!byPath) this.channels.set(target, (byPath = new Map()))
    let ch = byPath.get(path)
    if (!ch) byPath.set(path, (ch = { apply: setterFor(target, path), tweens: [] }))
    return ch
  }
}

function valueAt(tweens: Tween[], t: number): number {
  let active = tweens[0]
  for (const tw of tweens) {
    if (tw.start <= t) active = tw
    else break
  }
  if (t < active.start) return active.from
  const p = active.dur === 0 ? 1 : Math.min(1, (t - active.start) / active.dur)
  return active.from + (active.to - active.from) * active.ease(p)
}

export function timeline(): Timeline {
  return new Timeline()
}

/** Progress of `t` through [start, start + dur], clamped to [0, 1]. Handy in `after` hooks. */
export function progress(t: number, start: number, dur: number): number {
  if (dur <= 0) return t >= start ? 1 : 0
  return Math.min(1, Math.max(0, (t - start) / dur))
}

export function lerp(a: number, b: number, p: number): number {
  return a + (b - a) * p
}
