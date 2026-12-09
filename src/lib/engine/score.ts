// The music's score: pure note data, no WebAudio, so it's unit-tested.
// music.ts turns these notes into sound.
//
// The idea: the show is about texting, so the tune is a conversation. The
// lead (a round mallet, "me") types three quick repeated notes, like the
// typing dots, then lands on a longer note: the message sent. A second, softer
// voice ("them") answers. The verse floats without landing on the home chord
// (C); the chorus lands on it, like a message marked Read.
//
// Key: C major, because the reveal chime (audio.ts) is a C major triad, so
// every reveal agrees with the music. The accompaniment never plays B, the one
// note that would sit a semitone under the chime's C. Melody and chords stay
// below 1 kHz; the SFX live above that (tick 2.2 kHz, drumroll 1.8–2.4 kHz,
// chime from 1 kHz up), and drums stay below 200 Hz or above 6 kHz, apart from
// a band-limited clap.

import { rng } from './rng'
import type { SfxName } from './sfx'
import type { SfxCue } from './timeline'

export const BPM = 112
export const BEATS_PER_BAR = 4
/** 16th-note swing: the off 16ths (x.25, x.75) land this many beats late. */
export const SWING = 0.04
/** Pitch classes of C major. */
export const C_MAJOR = [0, 2, 4, 5, 7, 9, 11]

export type Part =
  | 'kick'
  | 'clap'
  | 'hat'
  | 'openhat'
  | 'shaker'
  | 'crash'
  | 'tom'
  | 'bass'
  | 'keys'
  | 'pad'
  | 'lead'
  | 'reply'

/** One note, in seconds. Drums other than toms have no `midi`. */
export interface MusicNote {
  at: number
  part: Part
  dur: number
  /** 0–1. */
  vel: number
  midi?: number
  /**
   * The note's time in the whole score. Set by `renderScore` when it splits
   * the score into chunks (and rewrites `at`), so a note's noise grain
   * doesn't depend on where the chunks fall.
   */
  place?: number
}

/** A note in beats from the start of its bar. */
interface BeatNote {
  beat: number
  part: Part
  dur: number
  vel: number
  midi?: number
}

export type ChordName = 'C' | 'Dm' | 'Em' | 'F' | 'G' | 'Am'

/**
 * Bass root plus a three-note voicing around middle C, chosen for smooth voice
 * leading and to leave out B (see the top of the file): G is an open G add9,
 * Em7 drops its fifth.
 */
export const CHORDS: Record<ChordName, { root: number; voicing: number[] }> = {
  C: { root: 36, voicing: [55, 60, 64] }, // G C E
  Dm: { root: 38, voicing: [57, 60, 65] }, // A C F: Dm7
  Em: { root: 40, voicing: [55, 62, 64] }, // G D E: Em7
  F: { root: 41, voicing: [57, 60, 64] }, // A C E: Fmaj7
  G: { root: 43, voicing: [57, 62, 67] }, // A D G: G add9
  Am: { root: 45, voicing: [57, 60, 64] }, // A C E
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** "C5" → 72. */
export function midiOf(name: string): number {
  const m = /^([A-G])(\d)$/.exec(name)
  if (!m) throw new Error(`bad note ${name}`)
  return LETTER[m[1]] + 12 * (Number(m[2]) + 1)
}

/** "0 C5 .5, .5 C5 .5" → [beat, midi, beats] triples. */
function line(s: string): [number, number, number][] {
  if (!s.trim()) return []
  return s.split(',').map((n) => {
    const [beat, name, dur] = n.trim().split(/\s+/)
    return [Number(beat), midiOf(name), Number(dur)]
  })
}

export type SectionName = 'A' | 'B' | 'C' | 'D'

interface Section {
  chords: ChordName[]
  /** One melody line per bar: "beat note beats, …". */
  lead: string[]
  reply: string[]
}

export const SECTIONS: Record<SectionName, Section> = {
  // Verse, "typing": the lead asks, the reply answers. Floats on IV–V–iii–vi.
  A: {
    chords: ['F', 'G', 'Em', 'Am', 'F', 'G', 'Em', 'Am'],
    lead: [
      '0 C5 .5, .5 C5 .5, 1 C5 .5, 1.5 E5 1.5, 3 D5 .5, 3.5 C5 .5',
      '0 D5 2',
      '',
      '',
      '0 C5 .5, .5 C5 .5, 1 C5 .5, 1.5 G5 1, 2.5 E5 .5, 3 D5 1',
      '0 E5 1, 1 D5 .5, 1.5 B4 .5, 2 D5 2',
      '',
      '',
    ],
    reply: [
      '',
      '',
      '.5 G4 .5, 1 A4 .5, 1.5 B4 1, 2.5 A4 .5, 3 G4 1',
      '0 E4 1.5, 1.5 G4 .5, 2 A4 2',
      '',
      '',
      '.5 B4 .5, 1 A4 .5, 1.5 G4 1, 2.5 E4 .5, 3 G4 1',
      '0 A4 3',
    ],
  },
  // Pre-chorus, "lift": a line that climbs over ii–iii–IV–V, pads come in.
  B: {
    chords: ['Dm', 'Em', 'F', 'G', 'Dm', 'Em', 'F', 'G'],
    lead: [
      '0 A4 1.5, 1.5 C5 1, 2.5 D5 1.5',
      '0 B4 1.5, 1.5 D5 1, 2.5 E5 1.5',
      '0 C5 1.5, 1.5 E5 1, 2.5 G5 1.5',
      '0 D5 1, 1 E5 1, 2 D5 2',
      '0 F5 1, 1 E5 .5, 1.5 D5 .5, 2 C5 1, 3 A4 1',
      '0 E5 1, 1 D5 .5, 1.5 B4 .5, 2 G4 2',
      '0 A4 .5, .5 C5 .5, 1 E5 .5, 1.5 G5 2.5',
      '0 D5 2',
    ],
    reply: ['', '', '', '', '', '', '', '2 G4 .5, 2.5 G4 .5, 3 G4 .5'],
  },
  // Chorus, "delivered": the typing-dots hook in every bar, landing on C.
  C: {
    chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'],
    lead: [
      '0 E5 .5, .5 E5 .5, 1 E5 .5, 1.5 G5 1.5, 3 E5 1',
      '0 D5 .5, .5 D5 .5, 1 D5 .5, 1.5 G5 1.5, 3 D5 1',
      '0 C5 .5, .5 C5 .5, 1 C5 .5, 1.5 E5 1.5, 3 C5 1',
      '0 A4 .5, .5 A4 .5, 1 A4 .5, 1.5 C5 1, 2.5 D5 .5, 3 E5 1',
      '0 E5 .5, .5 E5 .5, 1 E5 .5, 1.5 G5 1.5, 3 A5 1',
      '0 G5 .5, .5 G5 .5, 1 G5 .5, 1.5 A5 1.5, 3 G5 1',
      '0 E5 .5, .5 E5 .5, 1 E5 .5, 1.5 C5 1, 2.5 A4 .5, 3 C5 1',
      '0 D5 3',
    ],
    reply: ['', '', '', '', '', '', '', ''],
  },
  // Breather: no drums for four bars, the reply sings, then the groove and
  // the typing dots come back and lead into the verse.
  D: {
    chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'],
    lead: ['', '', '', '', '2 E5 .5, 2.5 E5 .5, 3 E5 .5', '', '2 G5 .5, 2.5 G5 .5, 3 G5 .5', ''],
    reply: [
      '.5 A4 1.5, 2 G4 1, 3 E4 1',
      '0 C5 2, 2.5 A4 1.5',
      '0 G4 1.5, 1.5 E4 .5, 2 G4 1, 3 C5 1',
      '0 A4 2, 2 G4 2',
      '',
      '0 C5 1.5, 1.5 A4 1',
      '',
      '0 D5 1.5, 1.5 E5 .5, 2 D5 2',
    ],
  },
}

export interface BarRef {
  section: SectionName
  bar: number
}

/** The live loop: verse, lift, chorus, breather; 32 bars. */
export const LOOP_BARS: BarRef[] = (['A', 'B', 'C', 'D'] as const).flatMap((section) =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((bar) => ({ section, bar })),
)
export const LOOP_BEATS = LOOP_BARS.length * BEATS_PER_BAR
export const LOOP_SECONDS = (LOOP_BEATS * 60) / BPM

/** The chord under a bar. */
export function chordOf(ref: BarRef): ChordName {
  return SECTIONS[ref.section].chords[ref.bar]
}

/** Every note of one bar, in beats from its start. Same bar, same notes. */
export function barNotes(ref: BarRef): BeatNote[] {
  const s = SECTIONS[ref.section]
  const chord = CHORDS[s.chords[ref.bar]]
  const R = chord.root
  const r = rng(`music-${ref.section}${ref.bar}`)
  const out: BeatNote[] = []
  const add = (part: Part, beat: number, vel: number, dur = 0.25, midi?: number) =>
    out.push({ part, beat, dur, vel: vel * r.range(0.92, 1), midi })
  const kick = (...beats: number[]) => beats.forEach((b) => add('kick', b, b === 0 ? 1 : 0.85))
  const clap = (...beats: number[]) => beats.forEach((b) => add('clap', b, 0.8))
  const hats8 = (vel = 1) => {
    for (let b = 0; b < 4; b += 0.5) add('hat', b, vel * (b % 1 ? 0.9 : 0.55))
  }
  const shaker = () => {
    for (let b = 0; b < 4; b += 0.25) add('shaker', b, [0.55, 0.3, 0.75, 0.35][(b * 4) % 4])
  }
  const bass = (pattern: [beat: number, up: number, dur: number][], vel = 1) =>
    pattern.forEach(([b, up, d], k) => add('bass', b, vel * (k === 0 ? 1 : 0.8), d, R + up))
  const chord3 = (part: 'keys' | 'pad', beat: number, dur: number, vel: number) =>
    chord.voicing.forEach((m) => add(part, beat, vel, dur, m))
  const toms = (start: number, step: number, notes: string[]) =>
    notes.forEach((n, k) => add('tom', start + k * step, 0.6 + 0.1 * k, 0.3, midiOf(n)))

  // A bouncy bass: root, a push on the and of 2, an octave pop at the end.
  const BOUNCE: [number, number, number][] = [
    [0, 0, 1.25],
    [1.5, 0, 0.4],
    [2.5, 0, 0.4],
    [3, 12, 0.35],
    [3.5, 0, 0.4],
  ]
  const last = ref.bar === 7

  switch (ref.section) {
    case 'A':
      if (ref.bar === 0) add('crash', 0, 0.5, 2)
      kick(0, 2, ...(ref.bar % 4 === 3 ? [3.5] : []))
      clap(1, 3)
      hats8()
      bass(BOUNCE)
      for (const b of [0.5, 1.5, 2.5, 3.5]) chord3('keys', b, 0.3, 0.6)
      break
    case 'B':
      kick(0, 2, ...(ref.bar === 3 ? [3.5] : []))
      clap(1, ...(last ? [] : [3]))
      hats8()
      shaker()
      bass([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => [b, b === 3.5 ? 12 : 0, 0.4] as [number, number, number]), 0.9)
      chord3('keys', 0, 1.8, 0.55)
      chord3('keys', 2, 1.8, 0.45)
      chord3('pad', 0, 4, 0.7)
      if (last) toms(2, 0.5, ['G3', 'E3', 'D3', 'C3'])
      break
    case 'C':
      if (ref.bar === 0 || ref.bar === 4) add('crash', 0, ref.bar === 0 ? 0.9 : 0.6, 2)
      kick(0, 1.5, 2, ...(ref.bar === 3 ? [3.5] : []))
      clap(1, 3)
      hats8()
      if (!last) add('openhat', 3.5, 0.7, 0.4)
      shaker()
      bass([
        [0, 0, 1.25],
        [1.5, 0, 0.4],
        [2, 12, 0.4],
        [2.5, 0, 0.4],
        [3, 0, 0.4],
        [3.5, 12, 0.4],
      ])
      chord3('keys', 0, 0.75, 0.65)
      chord3('keys', 1.5, 0.5, 0.55)
      chord3('keys', 2.5, 0.5, 0.55)
      chord3('keys', 3.5, 0.4, 0.5)
      chord3('pad', 0, 4, 0.8)
      if (last) toms(3, 0.25, ['A3', 'G3', 'E3', 'D3'])
      break
    case 'D':
      chord3('pad', 0, 4, 0.75)
      if (ref.bar < 4) {
        for (const b of [0.5, 1.5, 2.5, 3.5]) add('hat', b, 0.5)
        bass([
          [0, 0, 1.9],
          [2, 0, 1.9],
        ])
        chord3('keys', 0, 1.9, 0.45)
        chord3('keys', 2, 1.9, 0.35)
      } else {
        kick(0, 2)
        clap(1, 3)
        hats8(ref.bar === 4 ? 0.7 : 1)
        bass(BOUNCE, 0.9)
        for (const b of [0.5, 1.5, 2.5, 3.5]) chord3('keys', b, 0.3, 0.55)
        if (last) toms(3, 0.25, ['G3', 'E3', 'D3', 'C3'])
      }
      break
  }

  for (const [beat, midi, dur] of line(s.lead[ref.bar])) add('lead', beat, dur <= 0.5 ? 0.8 : 0.95, dur, midi)
  for (const [beat, midi, dur] of line(s.reply[ref.bar])) add('reply', beat, 0.85, dur, midi)
  return out
}

/** The final chord of the video: everything lands on C and rings for `ring` beats. */
export function endingNotes(ring: number): BeatNote[] {
  const c = CHORDS.C
  return [
    { part: 'kick', beat: 0, dur: 0.25, vel: 1 },
    { part: 'crash', beat: 0, dur: ring, vel: 1 },
    { part: 'bass', beat: 0, dur: ring * 0.7, vel: 1, midi: c.root },
    ...[...c.voicing, 67].map((midi) => ({ part: 'keys' as const, beat: 0, dur: ring * 0.7, vel: 0.75, midi })),
    ...c.voicing.map((midi) => ({ part: 'pad' as const, beat: 0, dur: ring * 0.5, vel: 0.8, midi })),
    { part: 'lead', beat: 0, dur: ring * 0.7, vel: 1, midi: midiOf('C5') },
    { part: 'reply', beat: 0, dur: ring * 0.6, vel: 0.7, midi: midiOf('E4') },
  ]
}

/** A beat position with swing applied: odd 16ths land a little late. */
export function swung(beat: number): number {
  const q = beat * 4
  const n = Math.round(q)
  return Math.abs(q - n) < 1e-6 && n % 2 !== 0 ? beat + SWING : beat
}

/** Lay bars end to end from beat 0, skipping the first `skip` beats, in seconds. */
function place(bars: BarRef[], bpm: number, skip = 0): MusicNote[] {
  const spb = 60 / bpm
  return bars.flatMap((ref, k) =>
    barNotes(ref)
      .map((n) => ({ ...n, beat: swung(n.beat) + k * BEATS_PER_BAR - skip }))
      .filter((n) => n.beat >= 0)
      .map(({ beat, part, dur, vel, midi }) => ({ at: beat * spb, part, dur: dur * spb, vel, midi })),
  )
}

/** One pass of the live loop, in seconds from 0; it repeats every `LOOP_SECONDS`. */
export function loopNotes(): MusicNote[] {
  return place(LOOP_BARS, BPM).sort((a, b) => a.at - b.at)
}

export interface VideoScore {
  bpm: number
  notes: MusicNote[]
  /** When the final chord lands. */
  hitAt: number
  /** The music fades from here to the end, so any tail is silent by then. */
  fadeFrom: number
}

/** Index of the chorus's last bar in `LOOP_BARS`: the video always ends right after it. */
const CHORUS_END = LOOP_BARS.findIndex((b) => b.section === 'C' && b.bar === 7)

/**
 * The video's music for any length. It always ends the same way: the end of
 * the chorus (F, G) and a final C chord that rings out by `duration`. Earlier
 * bars come from the loop, counting back from there, so a short video is
 * just the chorus and a long one starts further back. The tempo bends a few
 * BPM (and, for short videos, the first bar may start part-way) so the final
 * chord lands on a downbeat with room to ring. Nothing here depends on which
 * slides are in the video.
 */
export function videoScore(duration: number): VideoScore {
  const tail = Math.min(2.2, Math.max(0.8, duration * 0.25))
  const hit = duration - tail
  const fadeFrom = duration - Math.min(0.4, tail / 2)
  let beats = 0
  let bpm = BPM
  let cost = Infinity
  for (let n = 1; n <= Math.ceil((hit * 124) / 60); n++) {
    const b = (60 * n) / hit
    if (b < 100 || b > 124) continue
    const c = Math.abs(b - BPM) + (n % BEATS_PER_BAR ? 6.01 : 0)
    if (c < cost) [beats, bpm, cost] = [n, b, c]
  }
  if (beats === 0) {
    // Too short for a bar of music: just the final chord.
    const ring = ((duration - 0.1) * BPM) / 60
    return { bpm: BPM, hitAt: 0, fadeFrom, notes: toSeconds(endingNotes(ring), BPM, 0) }
  }
  const bars = Math.ceil(beats / BEATS_PER_BAR)
  const skip = bars * BEATS_PER_BAR - beats
  const refs = Array.from(
    { length: bars },
    (_, k) => LOOP_BARS[(((CHORUS_END - (bars - 1 - k)) % LOOP_BARS.length) + LOOP_BARS.length) % LOOP_BARS.length],
  )
  const hitAt = (beats * 60) / bpm
  const ring = (tail * bpm) / 60
  const notes = [...place(refs, bpm, skip), ...toSeconds(endingNotes(ring), bpm, hitAt)]
  return { bpm, hitAt, fadeFrom, notes: notes.filter((n) => n.at < duration).sort((a, b) => a.at - b.at) }
}

function toSeconds(notes: BeatNote[], bpm: number, at: number): MusicNote[] {
  const spb = 60 / bpm
  return notes.map(({ beat, part, dur, vel, midi }) => ({ at: at + beat * spb, part, dur: dur * spb, vel, midi }))
}

// ── Ducking: the music dips under the SFX so each cue reads clearly ─────────

export interface Duck {
  /** Music gain at the bottom of the dip, 0–1. */
  depth: number
  /** Seconds from the cue to the bottom. */
  attack: number
  /** Seconds from the cue until the music starts coming back. */
  hold: number
  /** Seconds to come back to full. */
  release: number
}

const DUCKS: Partial<Record<SfxName, Duck>> = {
  pop: { depth: 0.7, attack: 0.02, hold: 0.12, release: 0.35 },
  chime: { depth: 0.65, attack: 0.02, hold: 0.4, release: 0.9 },
  whoosh: { depth: 0.8, attack: 0.12, hold: 0.3, release: 0.4 },
  blip: { depth: 0.85, attack: 0.01, hold: 0.08, release: 0.25 },
  // Ticks come in quick runs; ducking each would make the music pump.
}

/** How far the music dips under one cue, scaled by the cue's gain; null for none. */
export function duckFor(cue: SfxCue): Duck | null {
  if (cue.sound === 'drumroll') {
    // Hold your breath: the music sinks as the roll builds and comes back on the reveal.
    const d = cue.dur ?? 2
    return { depth: 0.3, attack: d * 0.7, hold: d, release: 0.3 }
  }
  const d = DUCKS[cue.sound]
  if (!d) return null
  return { ...d, depth: 1 - (1 - d.depth) * Math.min(1, cue.gain ?? 1) }
}

/** The duck's gain `x` seconds after its cue. */
export function duckLevel(d: Duck, x: number): number {
  if (x < 0) return 1
  if (x < d.attack) return 1 - ((1 - d.depth) * x) / d.attack
  if (x < d.hold) return d.depth
  return Math.min(1, d.depth + ((1 - d.depth) * (x - d.hold)) / d.release)
}

/** The music's gain over the video, sampled `rate` times a second: the deepest duck wins. */
export function duckCurve(cues: SfxCue[], duration: number, rate = 100): Float32Array {
  const curve = new Float32Array(Math.max(2, Math.ceil(duration * rate) + 1)).fill(1)
  for (const cue of cues) {
    const d = duckFor(cue)
    if (!d) continue
    const from = Math.max(0, Math.floor(cue.at * rate))
    const to = Math.min(curve.length - 1, Math.ceil((cue.at + d.hold + d.release) * rate))
    for (let i = from; i <= to; i++) curve[i] = Math.min(curve[i], duckLevel(d, i / rate - cue.at))
  }
  return curve
}
