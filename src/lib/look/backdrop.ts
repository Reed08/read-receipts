// Slide background: a vertical gradient plus soft glows that drift on
// closed-form paths (sines of t), so every frame is reproducible.

import { Container, FillGradient, Graphics } from 'pixi.js'
import type { Rng } from '../engine/rng'
import { bubble } from './shapes'
import { H, W, type Theme } from './tokens'

function hex(color: number, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
  return `#${color.toString(16).padStart(6, '0')}${a.toString(16).padStart(2, '0')}`
}

/** A soft round glow (radial gradient to transparent), centred, radius `r`. */
export function glow(color: number, r: number, strength = 0.55): Graphics {
  const fill = new FillGradient({
    type: 'radial',
    center: { x: 0.5, y: 0.5 },
    innerRadius: 0,
    outerCenter: { x: 0.5, y: 0.5 },
    outerRadius: 0.5,
    colorStops: [
      { offset: 0, color: hex(color, strength) },
      { offset: 0.45, color: hex(color, strength * 0.45) },
      { offset: 1, color: hex(color, 0) },
    ],
  })
  return new Graphics().circle(0, 0, r).fill(fill)
}

interface Drift {
  g: Graphics
  cx: number
  cy: number
  ax: number
  ay: number
  wx: number
  wy: number
  phase: number
}

export interface Backdrop {
  view: Container
  /** Glows container; tween its alpha/scale to make the background react. */
  glows: Container
  update(t: number): void
}

interface Floater {
  g: Graphics
  x: number
  y0: number
  speed: number
  sway: number
  phase: number
}

export interface BackdropOptions {
  /** Faint chat bubbles that float upwards (default 9; 0 for none). */
  bubbles?: number
}

export function backdrop(theme: Theme, rng: Rng, o: BackdropOptions = {}): Backdrop {
  const view = new Container()
  const bg = new Graphics().rect(0, 0, W, H).fill(
    new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: theme.bg[0] },
        { offset: 1, color: theme.bg[1] },
      ],
    }),
  )
  const glows = new Container()
  glows.pivot.set(W / 2, H / 2)
  glows.position.set(W / 2, H / 2)
  view.addChild(bg, glows)
  const drifts: Drift[] = theme.glows.map((color, i) => {
    const g = glow(color, rng.range(520, 760))
    glows.addChild(g)
    return {
      g,
      cx: rng.range(0.15, 0.85) * W,
      cy: ((i + 0.5) / theme.glows.length) * H,
      ax: rng.range(80, 180),
      ay: rng.range(60, 160),
      wx: rng.range(0.15, 0.35),
      wy: rng.range(0.12, 0.3),
      phase: rng.range(0, Math.PI * 2),
    }
  })
  const floaters: Floater[] = Array.from({ length: o.bubbles ?? 9 }, () => {
    const w = rng.range(70, 190)
    const g = bubble({ w, h: w * 0.62, color: theme.fg, tail: rng.pick(['left', 'right'] as const) })
    g.alpha = rng.range(0.05, 0.12)
    view.addChild(g)
    return {
      g,
      x: rng.range(0.05, 0.95) * W,
      y0: rng.range(0, H + 400),
      speed: rng.range(25, 70),
      sway: rng.range(10, 40),
      phase: rng.range(0, Math.PI * 2),
    }
  })
  return {
    view,
    glows,
    update(t) {
      for (const d of drifts) {
        d.g.x = d.cx + d.ax * Math.sin(d.wx * t + d.phase)
        d.g.y = d.cy + d.ay * Math.cos(d.wy * t + d.phase * 1.3)
      }
      // Rise and wrap around: (y0 + v·t) mod (H + 400) is still a pure function of t.
      for (const f of floaters) {
        f.g.y = H + 200 - ((f.y0 + f.speed * t) % (H + 400))
        f.g.x = f.x + f.sway * Math.sin(t * 0.6 + f.phase)
      }
    },
  }
}
