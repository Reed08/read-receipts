import { describe, expect, it } from 'vitest'
import { easings, spring } from './easing'
import { rng, hashSeed } from './rng'
import { progress, timeline } from './timeline'

const linear = easings.linear

describe('timeline', () => {
  it('interpolates a tween and clamps before and after it', () => {
    const o = { x: 0 }
    const tl = timeline().to(o, { x: [10, 20] }, { at: 1, dur: 2, ease: linear })
    tl.seek(0)
    expect(o.x).toBe(10)
    tl.seek(2)
    expect(o.x).toBe(15)
    tl.seek(3)
    expect(o.x).toBe(20)
    tl.seek(99)
    expect(o.x).toBe(20)
    expect(tl.duration).toBe(3)
  })

  it('gives the same result whatever order you seek in', () => {
    const make = () => {
      const o = { x: 0, y: 0, alpha: 1 }
      const tl = timeline()
        .to(o, { x: [0, 100], alpha: [0, 1] }, { at: 0, dur: 1, ease: 'backOut' })
        .to(o, { x: [100, 50] }, { at: 1.5, dur: 1 })
        .to(o, { y: [0, 300] }, { at: 0.5, dur: 3, ease: 'spring' })
      return { o, tl }
    }
    const times = [0, 0.3, 0.75, 1.2, 1.5, 2.1, 3.9, 10]
    const direct = times.map((t) => {
      const { o, tl } = make()
      tl.seek(t)
      return { ...o }
    })
    const { o, tl } = make()
    const shuffled = rng(7).shuffle(times.map((t, i) => [t, i] as const))
    for (let pass = 0; pass < 3; pass++) {
      for (const [t, i] of shuffled) {
        tl.seek(t)
        expect({ ...o }).toEqual(direct[i])
      }
    }
  })

  it('lets the later tween win once it has started (overlap)', () => {
    const o = { x: 0 }
    const tl = timeline()
      .to(o, { x: [0, 100] }, { at: 0, dur: 2, ease: linear })
      .to(o, { x: [500, 600] }, { at: 1, dur: 1, ease: linear })
    tl.seek(0.5)
    expect(o.x).toBe(25)
    tl.seek(1)
    expect(o.x).toBe(500) // second tween started: it owns the channel
    tl.seek(1.5)
    expect(o.x).toBe(550)
    tl.seek(0.99)
    expect(o.x).toBeCloseTo(49.5)
  })

  it('breaks start-time ties in favour of the tween added last', () => {
    const o = { x: 0 }
    const tl = timeline().set(o, { x: 1 }, 1).set(o, { x: 2 }, 1)
    tl.seek(1)
    expect(o.x).toBe(2)
  })

  it('orders tweens by start time regardless of the order they were added', () => {
    const o = { x: 0 }
    const tl = timeline()
      .to(o, { x: [5, 6] }, { at: 2, dur: 1, ease: linear })
      .to(o, { x: [1, 2] }, { at: 0, dur: 1, ease: linear })
    tl.seek(-1)
    expect(o.x).toBe(1)
    tl.seek(1.5)
    expect(o.x).toBe(2)
    tl.seek(2.5)
    expect(o.x).toBe(5.5)
  })

  it('staggers several targets', () => {
    const a = { x: 0 }
    const b = { x: 0 }
    const c = { x: 0 }
    const tl = timeline().to([a, b, c], { x: [0, 1] }, { at: 1, dur: 1, stagger: 0.5, ease: linear })
    tl.seek(1.5)
    expect([a.x, b.x, c.x]).toEqual([0.5, 0, 0])
    tl.seek(2.25)
    expect([a.x, b.x, c.x]).toEqual([1, 0.75, 0.25])
    expect(tl.duration).toBe(3)
  })

  it('sets instantly with set() and a single-number prop', () => {
    const o = { visible: 0 }
    const tl = timeline().set(o, { visible: 0 }, 0).set(o, { visible: 1 }, 2)
    tl.seek(1.999)
    expect(o.visible).toBe(0)
    tl.seek(2)
    expect(o.visible).toBe(1)
  })

  it('drives scale via set() and dotted paths', () => {
    const calls: number[] = []
    const o = { scale: { x: 1, y: 1, set: (v: number) => calls.push(v) }, pos: { x: 0 } }
    const tl = timeline()
      .to(o, { scale: [0, 2] }, { at: 0, dur: 1, ease: linear })
      .to(o, { 'pos.x': [0, 10] }, { at: 0, dur: 1, ease: linear })
    tl.seek(0.5)
    expect(calls).toEqual([1])
    expect(o.pos.x).toBe(5)
  })

  it('throws for a missing nested path', () => {
    expect(() => timeline().to({}, { 'a.b': 1 }, { at: 0 })).toThrow(/no object/)
  })

  it('runs after-hooks after the tweens, with t', () => {
    const o = { x: 0 }
    const seen: [number, number][] = []
    const tl = timeline()
      .to(o, { x: [0, 10] }, { at: 0, dur: 1, ease: linear })
      .after((t) => seen.push([t, o.x]))
    tl.seek(0.5)
    expect(seen).toEqual([[0.5, 5]])
  })

  it('collects sfx cues in time order and extends the length', () => {
    const tl = timeline().cue(2, 'pop').cue(1, 'tick', { gain: 0.5 }).extend(4)
    expect(tl.cues.map((c) => c.sound)).toEqual(['tick', 'pop'])
    expect(tl.cues[0].gain).toBe(0.5)
    expect(tl.duration).toBe(4)
  })

  it('computes clamped progress', () => {
    expect(progress(0, 1, 2)).toBe(0)
    expect(progress(2, 1, 2)).toBe(0.5)
    expect(progress(5, 1, 2)).toBe(1)
    expect(progress(1, 1, 0)).toBe(1)
  })
})

describe('easings', () => {
  it('start at 0 and end at 1', () => {
    for (const [name, ease] of Object.entries(easings)) {
      expect(ease(0), name).toBeCloseTo(0, 6)
      expect(ease(1), name).toBeCloseTo(1, 6)
    }
  })

  it('springs overshoot, then settle', () => {
    const s = spring(0.5)
    const samples = Array.from({ length: 101 }, (_, i) => s(i / 100))
    expect(Math.max(...samples)).toBeGreaterThan(1.02)
    expect(Math.abs(s(0.98) - 1)).toBeLessThan(0.01)
    expect(s(1)).toBe(1)
  })
})

describe('rng', () => {
  it('is deterministic per seed', () => {
    const a = rng('top-5')
    const b = rng('top-5')
    const c = rng('cold-open')
    const sa = Array.from({ length: 5 }, () => a.next())
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(sa)
    expect(Array.from({ length: 5 }, () => c.next())).not.toEqual(sa)
  })

  it('stays in range', () => {
    const r = rng(1)
    for (let i = 0; i < 1000; i++) {
      const v = r.next()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      const n = r.int(3, 5)
      expect([3, 4, 5]).toContain(n)
      expect(r.range(-2, 2)).toBeLessThan(2)
    }
  })

  it('shuffles without losing items and without mutating the input', () => {
    const input = [1, 2, 3, 4, 5]
    const out = rng('x').shuffle(input)
    expect(out.slice().sort()).toEqual(input)
    expect(input).toEqual([1, 2, 3, 4, 5])
  })

  it('hashes string seeds stably', () => {
    expect(hashSeed('top-5')).toBe(hashSeed('top-5'))
    expect(hashSeed(42)).toBe(42)
  })
})
