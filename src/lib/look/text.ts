// Text helpers. All visible text is drawn in the Pixi canvas so it ends up in
// the exported video.

import { Text, type TextStyleFontWeight } from 'pixi.js'
import { fonts, palette, type } from './tokens'

export interface TextOptions {
  size?: number
  color?: number
  weight?: TextStyleFontWeight
  /** 0–1 anchor; default centred. */
  anchor?: number | { x: number; y: number }
  /** Tracking in px. Big display type looks best slightly tight. */
  letterSpacing?: number
  align?: 'left' | 'center' | 'right'
  /** Wrap at this width (canvas px). */
  wrap?: number
  lineHeight?: number
}

function make(family: string[], text: string, o: TextOptions, defaults: TextOptions): Text {
  const opt = { ...defaults, ...o }
  const size = opt.size ?? type.body
  return new Text({
    text,
    anchor: opt.anchor ?? 0.5,
    style: {
      fontFamily: family,
      fontSize: size,
      fontWeight: opt.weight,
      fill: opt.color ?? palette.cream,
      letterSpacing: opt.letterSpacing ?? 0,
      align: opt.align ?? 'center',
      wordWrap: opt.wrap !== undefined,
      wordWrapWidth: opt.wrap ?? 0,
      lineHeight: opt.lineHeight ?? Math.round(size * 1.08),
      // Room for overshooting glyphs (emoji, italics, tight tracking).
      padding: Math.ceil(size * 0.12),
    },
  })
}

/** Big headline and number type (Bricolage Grotesque). */
export function display(text: string, o: TextOptions = {}): Text {
  const size = o.size ?? type.display
  return make(fonts.display, text, o, { weight: '800', letterSpacing: -size * 0.02 })
}

/** Captions and small print (Inter). */
export function body(text: string, o: TextOptions = {}): Text {
  return make(fonts.body, text, o, { weight: '500', size: type.body })
}

/** Shrink `t` (uniformly) so it is at most `maxWidth` wide; never enlarges. Returns the scale. */
export function fitWidth(t: Text, maxWidth: number): number {
  t.scale.set(1)
  const s = t.width > maxWidth ? maxWidth / t.width : 1
  t.scale.set(s)
  return s
}

const nf = new Intl.NumberFormat('en-US')

/** `6092` → `6,092`. Fixed locale so frames don't depend on the machine. */
export function fmt(n: number): string {
  return nf.format(Math.round(n))
}

/** "1 message" / "6,092 messages". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmt(n)} ${Math.round(n) === 1 ? one : many}`
}

/** Days from `start` to `end` inclusive (YYYY-MM-DD), at least 1. */
export function daysInRange(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)
  return Math.max(1, Math.round(ms / 86_400_000) + 1)
}

/** One letter per month, for chart axes. */
export const MONTH_LETTERS = 'JFMAMJJASOND'

/** The zero-based month (0 = January) of a `YYYY-MM-DD` date. */
export function monthOf(ymd: string): number {
  return Number(ymd.slice(5, 7)) - 1
}

/** `2026-07-04` → `July 4`. Fixed locale and zone, so frames don't vary by machine. */
export function fmtDate(ymd: string): string {
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
}

/** A typical reply time: `24 sec`, `83 min`, `3.5 hours`. */
export function fmtDuration(sec: number): string {
  if (sec < 90) return `${Math.max(1, Math.round(sec))} sec`
  if (sec < 5400) return `${Math.round(sec / 60)} min`
  const h = Math.round((sec / 3600) * 10) / 10
  return `${h} ${h === 1 ? 'hour' : 'hours'}`
}

/** `03:52` → `3:52 AM`. */
export function fmtClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** Set `Text.text` only when it changes: each change re-rasterizes the text. */
export function setText(t: Text, s: string): void {
  if (t.text !== s) t.text = s
}
