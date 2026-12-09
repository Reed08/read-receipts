import { beforeAll, describe, expect, it } from 'vitest'
import { demoStats } from '../../stats/demo'
import { installNodePixi } from '../../testing/pixi-node'
import { sceneDiff, snapshotScene } from '../../testing/scene'
import { slideContext } from '../context'
import { availableSlides, bonusRound } from '../registry'
import type { SlideMode } from '../types'
import { whoSaidIt } from './index'

beforeAll(installNodePixi)

function build(mode: SlideMode, round = 0) {
  const ctx = slideContext(whoSaidIt[round], demoStats(), { mode, reducedMotion: false })
  return { ctx, inst: whoSaidIt[round].build(ctx) }
}

const texts = (root: Parameters<typeof snapshotScene>[0]) =>
  (snapshotScene(root) as unknown[][]).map((r) => r[7]).filter((x) => typeof x === 'string') as string[]

describe('who-said-it', () => {
  it('has a gate in the live show only, and loops seamlessly', () => {
    expect(build('video').inst.gate).toBeUndefined()
    const { ctx, inst } = build('live')
    const gate = inst.gate!
    expect(gate.choices).toHaveLength(3)
    // The backdrop runs on the ambient clock, which the player keeps going through the loop.
    inst.seek(gate.loopEnd, 42.5)
    const end = snapshotScene(ctx.root)
    inst.seek(gate.loopStart, 42.5)
    expect(sceneDiff(snapshotScene(ctx.root), end)).toEqual([])
  })

  it('closes the gate on an answer or a skip, and tells the viewer how it went', () => {
    const { ctx, inst } = build('live')
    const answer = demoStats().whoSaidIt![0].answerId
    const right = demoStats().whoSaidIt![0].choices.indexOf(answer)
    const wrong = (right + 1) % 3
    expect(inst.gate!.isOpen()).toBe(true)
    expect(inst.onInput!({ type: 'choose', index: wrong })).toBe(true)
    expect(inst.gate!.isOpen()).toBe(false)
    expect(inst.onInput!({ type: 'choose', index: right })).toBe(false)
    inst.seek(inst.duration)
    expect(texts(ctx.root).some((t) => t.startsWith('Nope'))).toBe(true)

    const b = build('live')
    expect(b.inst.onInput!({ type: 'choose', index: right })).toBe(true)
    b.inst.seek(b.inst.duration)
    expect(texts(b.ctx.root)).toContain('Nailed it.')

    const c = build('live')
    expect(c.inst.onInput!({ type: 'skip' })).toBe(true)
    expect(c.inst.gate!.isOpen()).toBe(false)
    c.inst.seek(c.inst.duration)
    expect(texts(c.ctx.root).some((t) => t.startsWith('That was'))).toBe(true)
  })

  it('takes a tap on a choice', () => {
    const { inst } = build('live')
    expect(inst.onInput!({ type: 'tap', x: 540, y: 100 })).toBe(false) // a miss: unused, still open
    expect(inst.gate!.isOpen()).toBe(true)
    expect(inst.onInput!({ type: 'tap', x: 540, y: 1450 })).toBe(true)
  })

  it('shows one slide per round that has data, and only with text on', () => {
    const s = demoStats()
    const ids = (x: typeof s) => availableSlides(bonusRound, x).filter((d) => d.id.startsWith('who-said-it')).map((d) => d.id)
    expect(ids(s)).toEqual(['who-said-it-1', 'who-said-it-2', 'who-said-it-3'])
    expect(ids({ ...s, whoSaidIt: s.whoSaidIt!.slice(0, 2) })).toEqual(['who-said-it-1', 'who-said-it-2'])
    expect(ids({ ...s, meta: { ...s.meta, includeText: false }, whoSaidIt: null })).toEqual([])
  })
})

describe('who-said-it taps', () => {
  it('leaves a tap beside the choices to the player (unused, still open), and hits the outer edge of a drawn bubble', () => {
    const { inst } = build('live')
    expect(inst.onInput!({ type: 'tap', x: 100, y: 1260 })).toBe(false) // empty space: unused, still open
    expect(inst.gate!.isOpen()).toBe(true)
    expect(inst.onInput!({ type: 'tap', x: 540 - 24 - 395, y: 1260 })).toBe(true) // left edge of choice 0
    expect(inst.gate!.isOpen()).toBe(false)
  })
})
