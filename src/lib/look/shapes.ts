// Chat-bubble motifs: bubbles, avatars and the typing indicator. Every shape
// is drawn centred on its own origin so it scales and rotates in place.

import { Container, Graphics, type FillInput } from 'pixi.js'
import type { Person } from '../stats/types'
import { display } from './text'
import { palette, personColor } from './tokens'

export type Tail = 'left' | 'right' | 'none'

export interface BubbleOptions {
  w: number
  h: number
  color: number
  /** Corner radius; defaults to a pill-ish 0.4 × height, at most 64. */
  radius?: number
  tail?: Tail
}

/**
 * A chat bubble with an optional tail at the bottom left or right, drawn as
 * one outline: body and tail never overlap, so it fades evenly.
 */
export function bubble(o: BubbleOptions): Graphics {
  const { w, h, color } = o
  const r = o.radius ?? Math.min(64, h * 0.4)
  const g = new Graphics()
  if (!o.tail || o.tail === 'none') return g.roundRect(-w / 2, -h / 2, w, h, r).fill({ color })

  // Drawn for a right-hand tail; `X` mirrors it for a left-hand one.
  const s = o.tail === 'left' ? -1 : 1
  const X = (x: number) => s * x
  const k = Math.min(1, h / 160) // scale the tail with the bubble
  const R = w / 2
  const B = h / 2
  const tailTop = Math.min(r, 36 * k) // where the tail leaves the side
  g.moveTo(X(-R + r), -B)
    .lineTo(X(R - r), -B)
    .arcTo(X(R), -B, X(R), -B + r, r)
    .lineTo(X(R), B - tailTop)
    .quadraticCurveTo(X(R + 2 * k), B - 4 * k, X(R + 22 * k), B + 10 * k) // out to the tip
    .quadraticCurveTo(X(R - 30 * k), B + 8 * k, X(R - Math.max(r, 70 * k)), B) // back to the bottom edge
    .lineTo(X(-R + r), B)
    .arcTo(X(-R), B, X(-R), B - r, r)
    .lineTo(X(-R), -B + r)
    .arcTo(X(-R), -B, X(-R + r), -B, r)
    .closePath()
    .fill({ color })
  return g
}

/** A round avatar with the person's initials, optionally with a ring. */
export function avatar(
  person: Pick<Person, 'initials' | 'colorIndex'>,
  radius: number,
  ring?: number,
): Container {
  const c = new Container()
  const disc = new Graphics().circle(0, 0, radius).fill({ color: personColor(person.colorIndex) })
  if (ring !== undefined) disc.stroke({ width: Math.max(4, radius * 0.08), color: ring, alignment: 0 })
  const label = display(person.initials, { size: radius * (person.initials.length > 2 ? 0.7 : 0.9), color: palette.ink })
  label.y = radius * 0.04 // optical centring for caps
  c.addChild(disc, label)
  return c
}

/** A bubble with three dots; animate `dots[i].y` (or scale) for the "typing…" bounce. */
export function typingBubble(w: number, h: number, color: number, dotColor: number) {
  const view = new Container()
  view.addChild(bubble({ w, h, color, tail: 'left', radius: h / 2 }))
  const r = h * 0.11
  const gap = r * 3.2
  const dots = [-1, 0, 1].map((i) => {
    const d = new Graphics().circle(0, 0, r).fill({ color: dotColor })
    d.x = i * gap
    view.addChild(d)
    return d
  })
  return { view, dots }
}

/** A simple five-point crown (original vector art), centred, `w` wide. */
export function crown(w: number, color: number): Graphics {
  const h = w * 0.62
  const g = new Graphics()
  const x0 = -w / 2
  const y0 = -h / 2
  g.moveTo(x0, y0 + h)
    .lineTo(x0, y0 + h * 0.18)
    .lineTo(x0 + w * 0.27, y0 + h * 0.55)
    .lineTo(0, y0)
    .lineTo(x0 + w * 0.73, y0 + h * 0.55)
    .lineTo(x0 + w, y0 + h * 0.18)
    .lineTo(x0 + w, y0 + h)
    .closePath()
    .fill({ color })
  for (const px of [x0, 0, x0 + w]) {
    const py = px === 0 ? y0 : y0 + h * 0.18
    g.circle(px, py, w * 0.075).fill({ color })
  }
  return g
}

/**
 * A fully rounded bar (`maxRadius` caps the rounding). Bars that grow are redrawn
 * at their current size, never scaled, so the round ends don't stretch. Draws
 * nothing under 1 px. Doesn't clear `g`; see `redrawOnChange`.
 */
export function roundBar(g: Graphics, x: number, y: number, w: number, h: number, fill: FillInput, maxRadius = Infinity): void {
  if (w < 1 || h < 1) return
  g.roundRect(x, y, w, h, Math.min(w / 2, h / 2, maxRadius)).fill(fill)
}

const drawnKey = new WeakMap<Graphics, number | string>()

/**
 * Clear `g` and run `draw`, unless `key` (whatever `draw` depends on) is what `g` was last
 * drawn with. A bar that has finished growing then costs nothing per frame. Frames still
 * depend only on `key`, so seek order doesn't matter.
 */
export function redrawOnChange(g: Graphics, key: number | string, draw: () => void): void {
  if (drawnKey.get(g) === key) return
  drawnKey.set(g, key)
  g.clear()
  draw()
}
