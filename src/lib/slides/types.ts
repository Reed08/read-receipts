// The slide contract (PLAN.md §5). A slide is a pure function of time: its
// visual state after `seek(t)` depends only on `t` (and, in the live show,
// on the viewer's answer to an interactive gate).

import type { Container } from 'pixi.js'
import type { Rng } from '../engine/rng'
import type { SfxCue } from '../engine/timeline'
import type { Person, WrappedStats } from '../stats/types'

/** `live`: the interactive show. `video`: the export cut (no gates, usually shorter). */
export type SlideMode = 'live' | 'video'

export interface SlideContext {
  /** Already passed through `applyPrivacy`. */
  stats: WrappedStats
  /** The slide's own 1080×1920 container; the slide adds everything here. */
  root: Container
  mode: SlideMode
  /** `prefers-reduced-motion`: fewer particles, no flashes or shakes. */
  reducedMotion: boolean
  /** Seeded RNG; the same seed always gives the same sequence. */
  rng(seed?: string | number): Rng
  person(id: number): Person
}

/** Input the player forwards while a slide is showing. */
export type SlideInput =
  /** A tap at canvas coordinates (0–1080, 0–1920). */
  | { type: 'tap'; x: number; y: number }
  /** A gate choice by index (keyboard 1–9 or the screen-reader buttons). */
  | { type: 'choose'; index: number }
  /** Continue without answering the gate. */
  | { type: 'skip' }

/**
 * An interactive pause in the live show. While the gate is open the player
 * loops `t` within [loopStart, loopEnd] (keep that stretch seamless, and put
 * no SFX cues in it), then continues from `loopEnd` once it closes.
 */
export interface SlideGate {
  /** Choices are on screen from here: the player forwards input from this time. */
  opensAt: number
  loopStart: number
  loopEnd: number
  prompt: string
  choices: string[]
  isOpen(): boolean
}

export interface SlideInstance {
  /** Length in seconds for this data and mode. */
  duration: number
  /**
   * Show slide time `t`. `ambient` is how long the slide has been on screen
   * (default `t`); it keeps running while a gate loops `t`. Use it only for
   * background motion that must not rewind (the backdrop); the export passes `t`.
   */
  seek(t: number, ambient?: number): void
  sfx: SfxCue[]
  gate?: SlideGate
  /** Return true when the slide used the input (so it isn't navigation). */
  onInput?(e: SlideInput): boolean
  destroy(): void
}

export interface SlideDef {
  id: string
  /** Doubles as the accessible label. */
  title: string
  section: 'main' | 'bonus'
  /** Part of the highlight video. */
  highlight?: boolean
  isAvailable(s: WrappedStats): boolean
  /** Nominal length in seconds (the instance's `duration` is authoritative). */
  duration: number
  videoDuration?: number
  /** The video cut's length when it depends on the data (otherwise `videoDuration`). */
  videoLength?(s: WrappedStats): number
  /** `false` keeps the slide out of every exported video and image. */
  exportable?: boolean
  needsText?: boolean
  interactive?: boolean
  /** A screen-reader description of the whole slide. */
  altText(s: WrappedStats): string
  /** Create the Pixi objects and a paused timeline. Must not start any clock. */
  build(ctx: SlideContext): SlideInstance
}
