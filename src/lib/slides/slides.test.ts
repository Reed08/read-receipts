// Checks every slide has to pass (docs/ADDING_A_SLIDE.md): the frame is a pure
// function of t, alt text reads cleanly, cues stay inside the slide, and the
// slide builds under every privacy mode and with reduced motion.

import { beforeAll, describe, expect, it } from 'vitest'
import { rng } from '../engine/rng'
import { demoStats } from '../stats/demo'
import { applyPrivacy } from '../stats/privacy'
import type { WrappedStats } from '../stats/types'
import { installNodePixi } from '../testing/pixi-node'
import { sceneDiff, snapshotScene } from '../testing/scene'
import { slideContext } from './context'
import { allSlides, availableSlides, highlightSlides, mainShow } from './registry'
import type { SlideDef, SlideMode } from './types'

beforeAll(installNodePixi)

/** The stats field whose `null` hides each slide. */
const SECTION: Record<string, keyof WrappedStats> = {
  'thumb-marathon': 'typing',
  'popped-off': 'busiestDay',
  '3am-club': 'lateNight',
  'speed-demon': 'replySpeed',
  'laugh-report': 'laughs',
  'emoji-podium': 'emoji',
  'tough-crowd': 'reactions',
  carrying: 'carrying',
  'group-mvp': 'groupMvp',
  'glow-up': 'glowUp',
  'top-5': 'topPeople',
  race: 'monthlyRace',
  streak: 'streak',
  signature: 'signaturePhrase',
  smash: 'smashes',
  'who-said-it-1': 'whoSaidIt',
}

function build(def: SlideDef, mode: SlideMode, stats: WrappedStats = demoStats(), reducedMotion = false) {
  const ctx = slideContext(def, stats, { mode, reducedMotion })
  return { ctx, inst: def.build(ctx) }
}

function sampleTimes(duration: number): number[] {
  const ts = [0, 0.01, duration, duration + 5]
  for (let t = 0.2; t < duration; t += 0.41) ts.push(Math.round(t * 100) / 100)
  return ts
}

const texts = (frame: unknown[]) => (frame as unknown[][]).map((row) => row[7]).filter((x) => typeof x === 'string')

describe.each(allSlides.map((d) => [d.id, d] as const))('%s', (_id, def) => {
  for (const mode of ['live', 'video'] as const) {
    it(`renders the same frame however t is reached (${mode})`, () => {
      const times = sampleTimes(build(def, mode).inst.duration)
      const direct = times.map((t) => {
        const { ctx, inst } = build(def, mode)
        inst.seek(t)
        return snapshotScene(ctx.root)
      })
      const { ctx, inst } = build(def, mode)
      const order = rng('order').shuffle(times.map((t, i) => [t, i] as const))
      for (const [t, i] of [...order, ...order.reverse()]) {
        inst.seek(t)
        expect(sceneDiff(snapshotScene(ctx.root), direct[i]), `t=${t}`).toEqual([])
      }
    })
  }

  it('has sane lengths and keeps its cues inside the slide', () => {
    for (const mode of ['live', 'video'] as const) {
      const { inst } = build(def, mode)
      expect(inst.duration).toBeGreaterThan(2)
      expect(inst.duration).toBeLessThan(30)
      for (const cue of inst.sfx) {
        expect(cue.at).toBeGreaterThanOrEqual(0)
        expect(cue.at).toBeLessThanOrEqual(inst.duration)
      }
    }
    if (def.highlight) expect(def.videoDuration).toBeDefined()
  })

  it('never stacks same-sound cues closer than 50 ms (they blur into a buzz in the export)', () => {
    for (const mode of ['live', 'video'] as const) {
      const last = new Map<string, number>()
      for (const cue of [...build(def, mode).inst.sfx].sort((x, y) => x.at - y.at)) {
        const prev = last.get(cue.sound)
        if (prev !== undefined) expect(cue.at - prev, `${cue.sound} at ${cue.at} (${mode})`).toBeGreaterThanOrEqual(0.05)
        last.set(cue.sound, cue.at)
      }
    }
  })

  it('shows readable text on its last frame, under every name mode and reduced motion', () => {
    for (const names of ['full', 'first', 'initials', 'hidden'] as const) {
      for (const rm of [false, true]) {
        const stats = applyPrivacy(demoStats(), { names })
        const { ctx, inst } = build(def, 'live', stats, rm)
        inst.seek(inst.duration)
        const shown = texts(snapshotScene(ctx.root)).join('\n')
        expect(shown.length).toBeGreaterThan(10)
        expect(shown).not.toMatch(/undefined|NaN|null|\[object/)
        // The slide never prints the raw key (a phone number or email).
        for (const p of demoStats().people) expect(shown).not.toContain(p.key)
      }
    }
  })

  it('has alt text that reads cleanly', () => {
    const alt = def.altText(demoStats())
    expect(alt.length).toBeGreaterThan(20)
    expect(alt).not.toMatch(/undefined|NaN|null|\[object/)
    expect(def.title.length).toBeGreaterThan(2)
  })

  it('is available on the demo data, and hides when its section is missing', () => {
    expect(def.isAvailable(demoStats())).toBe(true)
    const field = SECTION[def.id]
    if (field) expect(def.isAvailable({ ...demoStats(), [field]: null })).toBe(false)
  })
})

describe('the show', () => {
  it('has unique slide ids', () => {
    const ids = allSlides.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('opens with the cold open and gives everyone the always-on slides', () => {
    const s = demoStats()
    expect(availableSlides(mainShow, s)[0].id).toBe('cold-open')
    const bare: WrappedStats = {
      ...s,
      typing: null,
      busiestDay: null,
      lateNight: null,
      replySpeed: null,
      laughs: null,
      emoji: null,
      topPeople: null,
      reactions: null,
      carrying: null,
      groupMvp: null,
      glowUp: null,
    }
    // Personality and the summary card are for everyone.
    expect(availableSlides(mainShow, bare).map((d) => d.id)).toEqual([
      'cold-open',
      'year-in-texts',
      'personality',
      'summary',
    ])
  })

  it('fits the highlight video in 60 seconds', () => {
    const slides = highlightSlides(demoStats())
    expect(slides.length).toBeGreaterThanOrEqual(7)
    const total = slides.reduce((sum, d) => sum + build(d, 'video').inst.duration, 0)
    expect(total).toBeLessThanOrEqual(60)
  })
})
