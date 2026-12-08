// Easing functions: progress p in [0, 1] → eased value (0 at p = 0, 1 at p = 1).
// The standard Penner set plus a closed-form damped spring. Overshooting
// easings (back, elastic, spring) may leave [0, 1] between the endpoints.

export type Ease = (p: number) => number

const { PI, cos, sin, sqrt, pow, exp } = Math

const c1 = 1.70158
const c2 = c1 * 1.525
const c3 = c1 + 1

function bounceOut(p: number): number {
  const n = 7.5625
  const d = 2.75
  if (p < 1 / d) return n * p * p
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375
  return n * (p -= 2.625 / d) * p + 0.984375
}

export const easings = {
  linear: (p) => p,
  quadIn: (p) => p * p,
  quadOut: (p) => 1 - (1 - p) * (1 - p),
  quadInOut: (p) => (p < 0.5 ? 2 * p * p : 1 - pow(-2 * p + 2, 2) / 2),
  cubicIn: (p) => p * p * p,
  cubicOut: (p) => 1 - pow(1 - p, 3),
  cubicInOut: (p) => (p < 0.5 ? 4 * p * p * p : 1 - pow(-2 * p + 2, 3) / 2),
  quartIn: (p) => p ** 4,
  quartOut: (p) => 1 - pow(1 - p, 4),
  quartInOut: (p) => (p < 0.5 ? 8 * p ** 4 : 1 - pow(-2 * p + 2, 4) / 2),
  quintIn: (p) => p ** 5,
  quintOut: (p) => 1 - pow(1 - p, 5),
  quintInOut: (p) => (p < 0.5 ? 16 * p ** 5 : 1 - pow(-2 * p + 2, 5) / 2),
  sineIn: (p) => 1 - cos((p * PI) / 2),
  sineOut: (p) => sin((p * PI) / 2),
  sineInOut: (p) => -(cos(PI * p) - 1) / 2,
  expoIn: (p) => (p === 0 ? 0 : pow(2, 10 * p - 10)),
  expoOut: (p) => (p === 1 ? 1 : 1 - pow(2, -10 * p)),
  expoInOut: (p) =>
    p === 0 ? 0 : p === 1 ? 1 : p < 0.5 ? pow(2, 20 * p - 10) / 2 : (2 - pow(2, -20 * p + 10)) / 2,
  circIn: (p) => 1 - sqrt(1 - p * p),
  circOut: (p) => sqrt(1 - (p - 1) * (p - 1)),
  circInOut: (p) =>
    p < 0.5 ? (1 - sqrt(1 - (2 * p) ** 2)) / 2 : (sqrt(1 - (-2 * p + 2) ** 2) + 1) / 2,
  backIn: (p) => c3 * p * p * p - c1 * p * p,
  backOut: (p) => 1 + c3 * pow(p - 1, 3) + c1 * pow(p - 1, 2),
  backInOut: (p) =>
    p < 0.5
      ? (pow(2 * p, 2) * ((c2 + 1) * 2 * p - c2)) / 2
      : (pow(2 * p - 2, 2) * ((c2 + 1) * (p * 2 - 2) + c2) + 2) / 2,
  elasticOut: (p) =>
    p === 0 ? 0 : p === 1 ? 1 : pow(2, -10 * p) * sin((p * 10 - 0.75) * ((2 * PI) / 3)) + 1,
  bounceOut,
  bounceIn: (p) => 1 - bounceOut(1 - p),
  spring: spring(),
} satisfies Record<string, Ease>

export type EaseName = keyof typeof easings

/**
 * A critically-under-damped spring in closed form: 1 − e^(−ζωp)·(cos ω_d p + (ζω/ω_d) sin ω_d p).
 * `bounciness` 0 is nearly critical damping; 1 wobbles a lot. Settles to
 * within 0.3 % of 1 by p = 1, and returns exactly 1 there.
 */
export function spring(bounciness = 0.35): Ease {
  const zeta = 0.9 - 0.75 * Math.min(1, Math.max(0, bounciness)) // damping ratio
  const omega = 6 / zeta // so that e^(−ζω) = e^(−6) ≈ 0.0025
  const wd = omega * sqrt(1 - zeta * zeta)
  return (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    const decay = exp(-zeta * omega * p)
    return 1 - decay * (cos(wd * p) + ((zeta * omega) / wd) * sin(wd * p))
  }
}

export function resolveEase(ease: EaseName | Ease | undefined): Ease {
  if (ease === undefined) return easings.cubicOut
  return typeof ease === 'function' ? ease : easings[ease]
}
