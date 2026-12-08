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
