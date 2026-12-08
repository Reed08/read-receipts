// Particles with closed-form motion: each particle's state is computed from
// the time since the burst, never integrated frame by frame, so any frame can
// be rendered on its own (PLAN.md §5 determinism rules).

import { Container, Graphics } from 'pixi.js'
import type { Rng } from '../engine/rng'

export type ParticleShape = 'confetti' | 'dot' | 'bubble'

export interface BurstOptions {
  /** Burst time, seconds on the slide timeline. */
  at: number
  x: number
  y: number
  count: number
  colors: readonly number[]
  shapes?: readonly ParticleShape[]
  /** Launch speed range, px/s. */
  speed?: [number, number]
  /** Launch angle range in radians (0 = right, −π/2 = up). Default: all around. */
  angle?: [number, number]
  /** Downward acceleration, px/s². */
  gravity?: number
  /** Air drag (1/s); higher = floatier, slower fall. */
  drag?: number
  /** Lifetime range, seconds. */
  life?: [number, number]
  /** Particle size range, px. */
  size?: [number, number]
}

interface Particle {
  g: Graphics
  vx: number
  vy: number
  spin: number
  flip: number
  phase: number
  life: number
}

export interface Burst {
  view: Container
  /** Position every particle for slide time `t`. */
  update(t: number): void
}

/**
 * Position along one axis with linear drag k and constant acceleration a:
 * x(t) = v∞·t + (v0 − v∞)(1 − e^(−kt))/k, with terminal velocity v∞ = a/k.
 */
export function dragPos(v0: number, a: number, k: number, t: number): number {
  if (k === 0) return v0 * t + 0.5 * a * t * t
  const vt = a / k
  return vt * t + ((v0 - vt) * (1 - Math.exp(-k * t))) / k
}

function draw(shape: ParticleShape, size: number, color: number): Graphics {
  const g = new Graphics()
  if (shape === 'confetti') g.rect(-size / 2, -size / 4, size, size / 2).fill({ color })
  else if (shape === 'dot') g.circle(0, 0, size / 2).fill({ color })
  else g.roundRect(-size / 2, -size / 3, size, (size * 2) / 3, size / 3).fill({ color })
  return g
}

export function burst(rng: Rng, o: BurstOptions): Burst {
  const view = new Container()
  const shapes = o.shapes ?? ['confetti', 'dot']
  const [smin, smax] = o.speed ?? [600, 1600]
  const [amin, amax] = o.angle ?? [-Math.PI, Math.PI]
  const [lmin, lmax] = o.life ?? [1.6, 2.8]
  const [zmin, zmax] = o.size ?? [18, 34]
  const gravity = o.gravity ?? 1400
  const drag = o.drag ?? 1.6
  const particles: Particle[] = []
  for (let i = 0; i < o.count; i++) {
    const angle = rng.range(amin, amax)
    const speed = rng.range(smin, smax)
    const g = draw(rng.pick(shapes), rng.range(zmin, zmax), rng.pick(o.colors))
    view.addChild(g)
    particles.push({
      g,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      spin: rng.range(-8, 8),
      flip: rng.range(6, 14),
      phase: rng.range(0, Math.PI * 2),
      life: rng.range(lmin, lmax),
    })
  }
  return {
    view,
    update(t) {
      const dt = t - o.at
      for (const p of particles) {
        const alive = dt >= 0 && dt <= p.life
        p.g.visible = alive
        if (!alive) continue
        p.g.x = o.x + dragPos(p.vx, 0, drag, dt)
        p.g.y = o.y + dragPos(p.vy, gravity, drag, dt)
        p.g.rotation = p.phase + p.spin * dt
        // Confetti "flutter": a flat card flipping over.
        p.g.scale.set(1, Math.cos(p.phase + p.flip * dt))
        const fade = (p.life - dt) / (p.life * 0.3)
        p.g.alpha = Math.min(1, Math.max(0, fade))
      }
    },
  }
}
