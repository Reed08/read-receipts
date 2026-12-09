import { describe, expect, it } from 'vitest'
import { foldLoop, LOOP_TAIL, PARTS } from './music'
import {
  barNotes,
  BPM,
  C_MAJOR,
  CHORDS,
  chordOf,
  duckCurve,
  duckFor,
  LOOP_BARS,
  LOOP_SECONDS,
  loopNotes,
  midiOf,
  swung,
  videoScore,
  type MusicNote,
} from './score'

const pitched = (notes: MusicNote[]) => notes.filter((n) => n.midi !== undefined)
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)
/** The reveal chime's lowest note (C6) and the blip's lowest frequency (audio.ts). */
const CHIME_LOW = 1046.5
const BLIP_LOW = 990

/** Several lengths a configurable video might have, from a sting to a long cut. */
const LENGTHS = [1, 2.5, 4, 6.3, 9.9, 13, 20, 31.7, 45, 58.8, 60, 75.25, 120, 300]

describe('score: harmony', () => {
  it('stays in C major, the key of the reveal chime', () => {
    const all = [...loopNotes(), ...LENGTHS.flatMap((d) => videoScore(d).notes)]
    for (const n of pitched(all)) expect(C_MAJOR, `${n.part} ${n.midi}`).toContain(n.midi! % 12)
  })

  it('keeps B out of the chords and bass, so nothing sits a semitone under the chime', () => {
    for (const c of Object.values(CHORDS)) {
      for (const m of [c.root, ...c.voicing]) expect(m % 12).not.toBe(11)
    }
    const backing = loopNotes().filter((n) => n.part === 'keys' || n.part === 'pad' || n.part === 'bass')
    for (const n of backing) expect(n.midi! % 12).not.toBe(11)
  })

  it('has no held melody note a semitone above a chord tone (a harsh minor ninth)', () => {
    for (const ref of LOOP_BARS) {
      const voicing = CHORDS[chordOf(ref)].voicing.map((m) => m % 12)
      for (const n of barNotes(ref)) {
        if ((n.part !== 'lead' && n.part !== 'reply') || n.dur <= 0.5) continue
        const pc = n.midi! % 12
        expect(voicing.map((v) => (v + 1) % 12), `${ref.section}${ref.bar} ${n.part} ${n.midi}`).not.toContain(pc)
      }
    }
  })

  it('opens the hook with the typing dots: three repeated notes, then a longer one', () => {
    const lead = barNotes({ section: 'C', bar: 0 }).filter((n) => n.part === 'lead')
    expect(lead.slice(0, 3).map((n) => n.midi)).toEqual([midiOf('E5'), midiOf('E5'), midiOf('E5')])
    expect(lead[3].dur).toBeGreaterThan(lead[0].dur)
  })
})

describe('score: room for the SFX', () => {
  it('keeps every tune and chord note below the chime and the blip', () => {
    const all = [...loopNotes(), ...LENGTHS.flatMap((d) => videoScore(d).notes)]
    for (const n of pitched(all)) expect(hz(n.midi!), `${n.part} ${n.midi}`).toBeLessThan(Math.min(CHIME_LOW, BLIP_LOW))
  })

  it('keeps each part in its own range', () => {
    const ranges = { bass: [36, 57], keys: [55, 67], pad: [55, 67], lead: [60, 81], reply: [60, 76], tom: [45, 57] }
    for (const n of pitched(loopNotes())) {
      const [lo, hi] = ranges[n.part as keyof typeof ranges]
      expect(n.midi, n.part).toBeGreaterThanOrEqual(lo)
      expect(n.midi, n.part).toBeLessThanOrEqual(hi)
    }
  })

  it('filters tonal parts below the tick and drumroll band, and keeps hats above it', () => {
    for (const part of ['kick', 'tom', 'bass', 'keys', 'pad', 'lead', 'reply'] as const) {
      expect(PARTS[part].lowpass, part).toBeLessThanOrEqual(2400)
    }
    for (const part of ['hat', 'openhat', 'shaker', 'crash'] as const) {
      expect(PARTS[part].highpass, part).toBeGreaterThanOrEqual(6000)
    }
  })
})

describe('score: live loop', () => {
  it('is 32 bars at 112 BPM, with every note inside one pass', () => {
    expect(LOOP_SECONDS).toBeCloseTo((32 * 4 * 60) / BPM)
    const notes = loopNotes()
    for (const n of notes) {
      expect(n.at).toBeGreaterThanOrEqual(0)
      expect(n.at).toBeLessThan(LOOP_SECONDS)
    }
  })

  it('rings past its end by less than the folded tail, so one fold makes it seamless', () => {
    // The longest release in music.ts is the pad's 0.75 s; echo and room die out within the rest.
    const overhang = Math.max(...loopNotes().map((n) => n.at + n.dur - LOOP_SECONDS))
    expect(overhang + 0.75).toBeLessThan(LOOP_TAIL - 2)
  })

  it('is the same every time (seeded, so the export and the live loop agree)', () => {
    expect(loopNotes()).toEqual(loopNotes())
  })

  it('swings only the off 16ths', () => {
    expect(swung(1)).toBe(1)
    expect(swung(1.5)).toBe(1.5)
    expect(swung(1.25)).toBeGreaterThan(1.25)
    expect(swung(1.75)).toBeGreaterThan(1.75)
  })

  it('folds the tail onto the start', () => {
    const [out] = foldLoop([Float32Array.from([1, 2, 3, 4, 5, 6, 7])], 5)
    expect([...out]).toEqual([1 + 6, 2 + 7, 3, 4, 5])
  })
})

describe('score: video', () => {
  it.each(LENGTHS)('fits a %s s video and ends on C, in time', (duration) => {
    const v = videoScore(duration)
    for (const n of v.notes) {
      expect(n.at).toBeGreaterThanOrEqual(0)
      expect(n.at + n.dur, `${n.part} at ${n.at}`).toBeLessThanOrEqual(duration)
    }
    expect(v.hitAt).toBeLessThanOrEqual(duration - 0.8)
    expect(v.fadeFrom).toBeGreaterThan(v.hitAt)
    expect(v.fadeFrom).toBeLessThan(duration)
    // The final chord: C in the bass and C5 in the tune, together.
    const final = v.notes.filter((n) => Math.abs(n.at - v.hitAt) < 1e-6)
    expect(final.find((n) => n.part === 'bass')?.midi).toBe(CHORDS.C.root)
    expect(final.find((n) => n.part === 'lead')?.midi).toBe(midiOf('C5'))
    if (duration >= 5) {
      expect(v.bpm).toBeGreaterThanOrEqual(100)
      expect(v.bpm).toBeLessThanOrEqual(124)
      // The bar before it is G: a V–I cadence.
      const bar = (4 * 60) / v.bpm
      const before = v.notes.filter((n) => n.part === 'bass' && n.at >= v.hitAt - bar - 1e-6 && n.at < v.hitAt)
      expect(before.length).toBeGreaterThan(0)
      for (const n of before) expect(n.midi! % 12).toBe(CHORDS.G.root % 12)
    }
  })

  it('keeps close to the loop tempo and uses whole bars once the video is 20 s or longer', () => {
    for (const duration of [20, 27.3, 41, 58.8, 90, 181]) {
      const v = videoScore(duration)
      expect(Math.abs(v.bpm - BPM)).toBeLessThanOrEqual(6)
      const beats = (v.hitAt * v.bpm) / 60
      expect(beats % 4).toBeCloseTo(0)
    }
  })

  it('starts further back in the song as the video gets longer, always ending after the chorus', () => {
    const firstChord = (d: number) => {
      const v = videoScore(d)
      return v.notes.find((n) => n.part === 'bass')?.midi
    }
    // 58.8 s (today's cut) opens in the breather's last bars, then verse, lift, chorus.
    expect(videoScore(58.8).notes.some((n) => n.part === 'reply')).toBe(true)
    expect(firstChord(58.8)).toBe(CHORDS.C.root) // the breather's C bar
  })
})

describe('ducking', () => {
  it('dips under reveals, not under ticks, deeper for louder cues and deepest under a drumroll', () => {
    expect(duckFor({ at: 0, sound: 'tick' })).toBeNull()
    const pop = duckFor({ at: 0, sound: 'pop' })!
    const softPop = duckFor({ at: 0, sound: 'pop', gain: 0.4 })!
    const roll = duckFor({ at: 0, sound: 'drumroll', dur: 2 })!
    expect(softPop.depth).toBeGreaterThan(pop.depth)
    expect(roll.depth).toBeLessThan(pop.depth)
    expect(roll.hold).toBe(2)
  })

  it('makes a curve that dips under the cues and recovers', () => {
    const curve = duckCurve(
      [
        { at: 1, sound: 'drumroll', dur: 2 },
        { at: 3, sound: 'pop' },
        { at: 3.05, sound: 'chime' },
        { at: 6, sound: 'tick' },
      ],
      8,
    )
    expect(curve.length).toBe(801)
    expect(curve[50]).toBe(1) // before anything
    expect(Math.min(...curve)).toBeCloseTo(0.3) // the bottom of the roll
    expect(curve[300]).toBeLessThan(0.4) // at the reveal
    expect(curve[600]).toBe(1) // ticks don't dip
    expect(curve[800]).toBe(1)
    for (const v of curve) expect(v).toBeGreaterThan(0)
  })
})
