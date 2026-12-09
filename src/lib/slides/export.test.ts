// What goes in an exported video (PLAN.md §8, M6): the presets, the custom
// pick, and the length shown on the Export screen.

import { beforeAll, describe, expect, it } from 'vitest'
import { videoScore } from '../engine/score'
import { sequence } from '../engine/sequence'
import { demoStats } from '../stats/demo'
import type { WrappedStats } from '../stats/types'
import { installNodePixi } from '../testing/pixi-node'
import { slideContext } from './context'
import {
  allSlides,
  clock,
  EXPORT_MAX_SECONDS,
  exportableSlides,
  exportSlides,
  highlightSlides,
  totalSeconds,
  videoSeconds,
  type ExportPreset,
} from './registry'
import type { SlideDef } from './types'

beforeAll(installNodePixi)

const withText = (): WrappedStats => {
  const s = demoStats()
  s.meta.includeText = true
  return s
}
const withoutText = (): WrappedStats => {
  const s = demoStats()
  s.meta.includeText = false
  return s
}
/** A quiet year: only the always-on slides, plus a Top 3. */
const thin = (): WrappedStats => {
  const s = demoStats()
  return {
    ...s,
    topPeople: { ...s.topPeople!, ranked: s.topPeople!.ranked.slice(0, 3) },
    typing: null,
    busiestDay: null,
    lateNight: null,
    replySpeed: null,
    laughs: null,
    emoji: null,
    reactions: null,
    carrying: null,
    groupMvp: null,
    glowUp: null,
    monthlyRace: null,
    streak: null,
    signaturePhrase: null,
    smashes: null,
    whoSaidIt: null,
  }
}

const ids = (list: SlideDef[]) => list.map((d) => d.id)
const pick = (s: WrappedStats, picked: string[]) => ids(exportSlides(s, { preset: 'custom', ids: picked }))
const preset = (s: WrappedStats, p: ExportPreset) => ids(exportSlides(s, { preset: p, ids: [] }))
const everything = (s: WrappedStats) => exportSlides(s, { preset: 'custom', ids: ids(allSlides) })

const MAIN = [
  'cold-open',
  'year-in-texts',
  'thumb-marathon',
  'popped-off',
  '3am-club',
  'speed-demon',
  'laugh-report',
  'emoji-podium',
  'tough-crowd',
  'carrying',
  'group-mvp',
  'glow-up',
  'top-5',
  'personality',
  'summary',
]

describe('video presets', () => {
  it('highlight is the highlight set', () => {
    expect(preset(withText(), 'highlight')).toEqual(ids(highlightSlides(withText())))
    expect(preset(withText(), 'highlight')).toEqual([
      'cold-open',
      'year-in-texts',
      'thumb-marathon',
      'popped-off',
      '3am-club',
      'emoji-podium',
      'top-5',
      'personality',
      'summary',
    ])
  })

  it('full show is every main slide, and no bonus slide', () => {
    expect(preset(withText(), 'full')).toEqual(MAIN)
  })

  it.each([
    ['not exportable', { exportable: false }],
    ['made of message text', { needsText: true }],
  ])('neither includes a slide that is %s', (_name, flags) => {
    const slide = allSlides.find((d) => d.id === 'cold-open')!
    const before = { ...slide }
    Object.assign(slide, flags)
    try {
      for (const p of ['highlight', 'full'] as const) expect(preset(withText(), p)).not.toContain('cold-open')
    } finally {
      delete slide.exportable
      delete slide.needsText
      Object.assign(slide, before)
    }
  })

  it('both shrink to what a quiet year has', () => {
    expect(preset(thin(), 'highlight')).toEqual(['cold-open', 'year-in-texts', 'top-5', 'personality', 'summary'])
    expect(preset(thin(), 'full')).toEqual(['cold-open', 'year-in-texts', 'top-5', 'personality', 'summary'])
  })
})

describe('custom pick', () => {
  it('lists main then bonus slides, with the summary card last', () => {
    expect(ids(exportableSlides(withText()))).toEqual([
      ...MAIN.slice(0, -1),
      'race',
      'streak',
      'signature',
      'smash',
      'summary',
    ])
  })

  it('plays in show order whatever order the slides were ticked in', () => {
    expect(pick(withText(), ['summary', 'streak', 'glow-up', 'cold-open'])).toEqual([
      'cold-open',
      'glow-up',
      'streak',
      'summary',
    ])
  })

  it('never includes Who Said It, even when asked', () => {
    const s = withText()
    for (const list of [ids(exportableSlides(s)), pick(s, ids(allSlides)), preset(s, 'full'), preset(s, 'highlight')]) {
      expect(list.filter((id) => id.startsWith('who-said-it'))).toEqual([])
    }
  })

  it('includes text slides only with words on, and only when picked', () => {
    const text = ['signature', 'smash']
    expect(pick(withText(), text)).toEqual(text)
    expect(pick(withoutText(), text)).toEqual([])
    expect(ids(exportableSlides(withoutText()))).not.toEqual(expect.arrayContaining(['signature']))
    expect(ids(exportableSlides(withoutText()))).not.toEqual(expect.arrayContaining(['smash']))
    // Neither preset has them, so they're never in a video unasked.
    for (const p of ['highlight', 'full'] as const) {
      expect(preset(withText(), p).filter((id) => text.includes(id))).toEqual([])
    }
  })

  it('ignores slides this data cannot show', () => {
    expect(pick(thin(), ['glow-up', 'streak', 'summary'])).toEqual(['summary'])
    expect(pick(thin(), [])).toEqual([])
  })
})

describe('video length', () => {
  it.each([
    ['the demo', withText],
    ['a Top 3 year', thin],
  ])('matches what gets rendered, slide by slide (%s)', (_name, stats) => {
    const s = stats()
    for (const d of exportableSlides(s)) {
      const inst = d.build(slideContext(d, s, { mode: 'video', reducedMotion: false }))
      expect(videoSeconds(d, s), d.id).toBeCloseTo(inst.duration, 9)
      inst.destroy()
    }
  })

  it('is within the cap even with every slide picked', () => {
    const s = withText()
    expect(totalSeconds(everything(s), s)).toBeLessThanOrEqual(EXPORT_MAX_SECONDS)
    // The highlight stays under a minute.
    expect(totalSeconds(highlightSlides(s), s)).toBeLessThanOrEqual(60)
  })

  it('gets a score ending that fits exactly', () => {
    const s = withText()
    const choices = [
      exportSlides(s, { preset: 'highlight', ids: [] }),
      exportSlides(s, { preset: 'full', ids: [] }),
      everything(s),
      exportSlides(s, { preset: 'custom', ids: ['glow-up'] }),
      exportSlides(s, { preset: 'custom', ids: ['cold-open'] }),
      exportSlides(s, { preset: 'custom', ids: ['group-mvp', 'signature'] }),
    ]
    for (const slides of choices) {
      const total = totalSeconds(slides, s)
      expect(sequence(slides.map((d) => videoSeconds(d, s)), 30).duration).toBeCloseTo(total, 9)
      const score = videoScore(total)
      expect(score.hitAt, `${total} s`).toBeLessThanOrEqual(total - 0.8)
      expect(score.fadeFrom).toBeLessThan(total)
      for (const n of score.notes) expect(n.at + n.dur).toBeLessThanOrEqual(total + 1e-9)
    }
  })

  it('reads as minutes and seconds', () => {
    expect(clock(0)).toBe('0:00')
    expect(clock(5.5)).toBe('0:06')
    expect(clock(58.8)).toBe('0:59')
    expect(clock(119.6)).toBe('2:00')
    expect(clock(EXPORT_MAX_SECONDS)).toBe('5:00')
  })
})
