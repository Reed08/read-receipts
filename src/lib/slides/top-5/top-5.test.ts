import { beforeAll, describe, expect, it } from 'vitest'
import { rng } from '../../engine/rng'
import { demoStats } from '../../stats/demo'
import { applyPrivacy } from '../../stats/privacy'
import type { WrappedStats } from '../../stats/types'
import { installNodePixi } from '../../testing/pixi-node'
import { sceneDiff, snapshotScene } from '../../testing/scene'
import { slideContext } from '../context'
import type { SlideMode } from '../types'
import { beats } from './beats'
import { top5 } from './index'

beforeAll(installNodePixi)

function build(mode: SlideMode, stats: WrappedStats = demoStats(), reducedMotion = false) {
  const ctx = slideContext(top5, stats, { mode, reducedMotion })
  return { ctx, inst: top5.build(ctx) }
}

function sampleTimes(duration: number): number[] {
  const ts = [0, 0.01, duration, duration + 5]
  for (let t = 0.2; t < duration; t += 0.37) ts.push(Math.round(t * 100) / 100)
  return ts
}

describe('top-5', () => {
  for (const mode of ['live', 'video'] as const) {
    it(`renders the same frame however t is reached (${mode})`, () => {
      const { inst: probe } = build(mode)
      const times = sampleTimes(probe.duration)
      const direct = times.map((t) => {
        const { ctx, inst } = build(mode)
        inst.seek(t)
        return snapshotScene(ctx.root)
      })
      const { ctx, inst } = build(mode)
      const order = rng('order').shuffle(times.map((t, i) => [t, i] as const))
      for (const [t, i] of [...order, ...order.reverse()]) {
        inst.seek(t)
        expect(sceneDiff(snapshotScene(ctx.root), direct[i]), `t=${t}`).toEqual([])
      }
    })
  }

  it('loops seamlessly while the guess waits: the frame at loopEnd equals loopStart', () => {
    const { ctx, inst } = build('live')
    const gate = inst.gate!
    for (const ambient of [gate.loopStart, 42.5]) {
      inst.seek(gate.loopEnd, ambient)
      const end = snapshotScene(ctx.root)
      inst.seek(gate.loopStart, ambient)
      expect(sceneDiff(snapshotScene(ctx.root), end)).toEqual([])
    }
  })

  it('keeps the background moving on the ambient clock, not slide time', () => {
    const { ctx, inst } = build('live')
    const t = inst.gate!.loopStart + 0.5
    inst.seek(t, 50)
    const a = snapshotScene(ctx.root)
    inst.seek(t, 51)
    const b = snapshotScene(ctx.root)
    const diffs = sceneDiff(a, b, 100)
    expect(diffs.length).toBeGreaterThan(0)
    // Only the backdrop (the root's first child) moves.
    expect(diffs.every((d) => d.startsWith('["top-5/0/'))).toBe(true)
  })

  it('is deterministic after a guess, too', () => {
    const run = (times: number[]) => {
      const { ctx, inst } = build('live')
      inst.onInput?.({ type: 'choose', index: 1 })
      return times.map((t) => {
        inst.seek(t)
        return snapshotScene(ctx.root)
      })
    }
    const b = beats('live', 4)
    const times = [b.loopEnd + 0.2, b.reveal + 1.5, b.loopStart, b.end]
    expect(run(times)).toEqual(run(times.slice().reverse()).reverse())
  })

  it('offers the answer and the decoys as choices, and only in live mode', () => {
    const s = demoStats()
    const live = build('live').inst
    expect(live.gate?.choices.slice().sort()).toEqual(
      [s.topPeople!.ranked[0].personId, ...s.topPeople!.decoys].map((id) => s.people[id].firstName).sort(),
    )
    expect(build('video').inst.gate).toBeUndefined()
  })

  it('takes one guess, by tap or by index, and ignores input in video', () => {
    const { inst } = build('live')
    expect(inst.gate?.isOpen()).toBe(true)
    expect(inst.onInput?.({ type: 'tap', x: 10, y: 10 })).toBe(false) // not on a choice: unused (the player treats it as navigation)
    expect(inst.gate?.isOpen()).toBe(true)
    expect(inst.onInput?.({ type: 'tap', x: 540, y: 1050 })).toBe(true) // middle choice
    expect(inst.gate?.isOpen()).toBe(false)
    expect(inst.onInput?.({ type: 'choose', index: 0 })).toBe(false)

    const skip = build('live').inst
    expect(skip.onInput?.({ type: 'skip' })).toBe(true)
    expect(skip.gate?.isOpen()).toBe(false)

    expect(build('video').inst.onInput?.({ type: 'choose', index: 0 })).toBe(false)
  })

  it('fits the highlight-video budget and keeps cues inside the slide', () => {
    const { inst } = build('video')
    expect(inst.duration).toBeLessThanOrEqual(14)
    expect(inst.sfx.length).toBeGreaterThan(5)
    for (const cue of inst.sfx) expect(cue.at).toBeLessThanOrEqual(inst.duration)
    const live = build('live').inst
    const gate = live.gate!
    expect(live.sfx.filter((c) => c.at > gate.loopStart && c.at < gate.loopEnd)).toEqual([])
  })

  it('falls back to a Top 3', () => {
    const s = demoStats()
    s.topPeople = { ...s.topPeople!, ranked: s.topPeople!.ranked.slice(0, 3) }
    const { inst } = build('video', s)
    expect(inst.duration).toBeLessThan(build('video').inst.duration)
    expect(top5.altText(s)).toMatch(/^Your top 3 people\./)
  })

  it('builds with reduced motion and every name mode', () => {
    for (const names of ['full', 'first', 'initials', 'hidden'] as const) {
      const { ctx, inst } = build('live', applyPrivacy(demoStats(), { names }), true)
      inst.seek(inst.duration)
      expect(ctx.root.children.length).toBeGreaterThan(0)
    }
  })

  it('counts down in the alt text, so #1 comes last', () => {
    const alt = top5.altText(applyPrivacy(demoStats(), { names: 'first' }))
    expect(alt).toMatch(/^Your top 5 people\. Number 5: Sam, 2,484 messages\./)
    expect(alt).toMatch(/Number 1: Avery, 6,092 messages\.$/)
  })

  it('is unavailable without a topPeople section', () => {
    const s = demoStats()
    expect(top5.isAvailable(s)).toBe(true)
    expect(top5.isAvailable({ ...s, topPeople: null })).toBe(false)
  })
})
