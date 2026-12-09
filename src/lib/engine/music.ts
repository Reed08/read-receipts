// The music's instruments: score.ts's notes turned into sound with WebAudio
// oscillators, filters and seeded noise. Everything schedules onto a
// BaseAudioContext and the whole graph is linear after each note (no bus
// compression or distortion), so the live loop can be folded seamlessly (see
// `renderMusicLoop`) and the export sounds the same.

import { rng } from './rng'
import { BPM, duckCurve, LOOP_SECONDS, loopNotes, videoScore, type MusicNote, type Part } from './score'
import { noiseHit, tone } from './synth'
import type { SfxCue } from './timeline'

/** Overall music level: its peaks sit about 15 dB under full scale, below the master compressor. */
export const MUSIC_GAIN = 0.2
/** Seconds of tail (releases, echo, reverb) rendered past the loop's end and folded onto its start. */
export const LOOP_TAIL = 4

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12)

/**
 * How each part is mixed: level, stereo position, a filter that keeps it out
 * of the SFX's range, and its reverb and echo sends. Exported for tests.
 */
export const PARTS: Record<
  Part,
  { level: number; pan: number; lowpass?: number; highpass?: number; reverb: number; echo: number }
> = {
  kick: { level: 0.75, pan: 0, lowpass: 400, reverb: 0, echo: 0 },
  clap: { level: 0.32, pan: 0.05, reverb: 0.35, echo: 0 },
  hat: { level: 0.16, pan: 0.3, highpass: 7000, reverb: 0.05, echo: 0 },
  openhat: { level: 0.12, pan: 0.3, highpass: 6500, reverb: 0.1, echo: 0 },
  shaker: { level: 0.07, pan: -0.35, highpass: 6000, reverb: 0.1, echo: 0 },
  crash: { level: 0.14, pan: -0.15, highpass: 6000, reverb: 0.2, echo: 0 },
  tom: { level: 0.5, pan: -0.1, lowpass: 900, reverb: 0.2, echo: 0 },
  bass: { level: 0.5, pan: 0, lowpass: 700, reverb: 0, echo: 0 },
  keys: { level: 0.11, pan: -0.2, lowpass: 2000, reverb: 0.25, echo: 0 },
  pad: { level: 0.045, pan: 0, lowpass: 1400, reverb: 0.4, echo: 0 },
  lead: { level: 0.3, pan: 0.12, lowpass: 2400, reverb: 0.3, echo: 0.28 },
  reply: { level: 0.24, pan: -0.15, lowpass: 1500, reverb: 0.35, echo: 0.15 },
}

interface Rig {
  parts: Record<Part, AudioNode>
}

/** A seeded, slightly dark stereo room, 1.8 s long. Energy-normalized so `reverb` sends read as levels. */
function impulse(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.round(1.8 * ctx.sampleRate)
  const pre = Math.round(0.012 * ctx.sampleRate)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  const r = rng('room')
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    let energy = 0
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / ctx.sampleRate
      // Higher frequencies die faster: smooth more as the tail goes on.
      const k = 0.55 - 0.45 * Math.min(1, t / 1.2)
      lp += k * (r.next() * 2 - 1 - lp)
      d[i] = lp * Math.exp(-t / 0.28)
      energy += d[i] * d[i]
    }
    const norm = 1 / Math.sqrt(energy)
    for (let i = 0; i < len; i++) d[i] *= norm
  }
  return buf
}

/** The mixing desk: one channel per part, a shared room and a dotted-eighth echo. */
function rig(ctx: BaseAudioContext, dest: AudioNode, bpm: number): Rig {
  const master = ctx.createGain()
  master.gain.value = MUSIC_GAIN
  const rumble = ctx.createBiquadFilter()
  rumble.type = 'highpass'
  rumble.frequency.value = 30
  master.connect(rumble).connect(dest)

  const room = ctx.createConvolver()
  room.normalize = false
  room.buffer = impulse(ctx)
  const roomOut = ctx.createGain()
  roomOut.gain.value = 0.5
  room.connect(roomOut).connect(master)

  const echo = ctx.createDelay(2)
  echo.delayTime.value = (0.75 * 60) / bpm
  const feedback = ctx.createGain()
  feedback.gain.value = 0.3
  const dark = ctx.createBiquadFilter()
  dark.type = 'lowpass'
  dark.frequency.value = 1800
  echo.connect(dark).connect(feedback).connect(echo)
  const echoOut = ctx.createGain()
  echoOut.gain.value = 0.6
  dark.connect(echoOut).connect(master)

  const parts = {} as Record<Part, AudioNode>
  for (const [part, p] of Object.entries(PARTS) as [Part, (typeof PARTS)[Part]][]) {
    const input = ctx.createGain()
    input.gain.value = p.level
    let node: AudioNode = input
    for (const [type, freq] of [
      ['lowpass', p.lowpass],
      ['highpass', p.highpass],
    ] as const) {
      if (!freq) continue
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = 0.5
      node = node.connect(f)
    }
    const pan = ctx.createStereoPanner()
    pan.pan.value = p.pan
    node.connect(pan).connect(master)
    for (const [amount, bus] of [
      [p.reverb, room],
      [p.echo, echo],
    ] as const) {
      if (!amount) continue
      const send = ctx.createGain()
      send.gain.value = amount
      node.connect(send).connect(bus)
    }
    parts[part] = input
  }
  return { parts }
}

/** Attack, then an exponential fall toward `sustain`, then a release at `end`. */
function adsr(
  g: AudioParam,
  t: number,
  end: number,
  o: { peak: number; attack: number; decay: number; sustain: number; release: number },
): number {
  g.setValueAtTime(0, t)
  g.linearRampToValueAtTime(o.peak, t + o.attack)
  g.setTargetAtTime(o.peak * o.sustain, t + o.attack, o.decay)
  g.setTargetAtTime(0, Math.max(end, t + o.attack), o.release / 4)
  return Math.max(end, t + o.attack) + o.release * 2
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, t: number, stop: number): OscillatorNode {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  o.start(t)
  o.stop(stop)
  return o
}

/** One note into `out`, starting at context time `t`. Returns when its last node stops. */
function voice(ctx: BaseAudioContext, out: AudioNode, n: MusicNote, t: number): number {
  const end = t + n.dur
  const v = n.vel
  const f = n.midi === undefined ? 0 : midiHz(n.midi)
  // Noise offsets come from the note's place in the whole score, not the
  // context's clock or the chunk it was rendered in, so the same note sounds
  // the same wherever it is scheduled.
  const offset = ((n.place ?? n.at) * 7.31) % 1.3
  switch (n.part) {
    case 'kick':
      tone(ctx, out, t, { freq: 150, to: 45, peak: v, attack: 0.002, decay: 0.32 })
      return t + 0.4
    case 'clap':
      // A few quick bursts, then a short tail: the classic hand clap.
      for (const [dt, peak, decay] of [
        [0, 0.6, 0.012],
        [0.011, 0.6, 0.012],
        [0.022, 0.7, 0.014],
        [0.031, 0.8, 0.15],
      ]) {
        noiseHit(ctx, out, t + dt, { filter: 'bandpass', freq: 1150, q: 1.1, peak: v * peak, attack: 0.001, decay, offset })
      }
      return t + 0.3
    case 'hat':
      noiseHit(ctx, out, t, { filter: 'highpass', freq: 7500, q: 0.7, peak: v, attack: 0.001, decay: 0.035, offset })
      return t + 0.1
    case 'openhat':
      noiseHit(ctx, out, t, { filter: 'highpass', freq: 7000, q: 0.7, peak: v, attack: 0.002, decay: 0.22, offset })
      return t + 0.3
    case 'shaker':
      noiseHit(ctx, out, t, { filter: 'bandpass', freq: 7500, q: 0.9, peak: v, attack: 0.008, decay: 0.05, offset })
      return t + 0.1
    case 'crash':
      noiseHit(ctx, out, t, { filter: 'highpass', freq: 5000, q: 0.5, peak: v, attack: 0.003, decay: 1.6, offset })
      return t + 1.7
    case 'tom':
      tone(ctx, out, t, { freq: f * 1.5, to: f, peak: v, attack: 0.002, decay: 0.28 })
      return t + 0.35
    case 'bass': {
      // A round sine under a saw whose filter closes fast: a soft, plucky bass.
      const g = ctx.createGain()
      const stop = adsr(g.gain, t, end, { peak: v, attack: 0.006, decay: 0.4, sustain: 0.7, release: 0.08 })
      const filt = ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.Q.value = 2
      filt.frequency.setValueAtTime(1100, t)
      filt.frequency.exponentialRampToValueAtTime(220, t + 0.18)
      const sub = ctx.createGain()
      sub.gain.value = 0.7
      osc(ctx, 'sine', f, t, stop).connect(sub).connect(g)
      const saw = ctx.createGain()
      saw.gain.value = 0.35
      osc(ctx, 'sawtooth', f, t, stop).connect(filt).connect(saw).connect(g)
      g.connect(out)
      return stop
    }
    case 'keys': {
      // Two-operator FM: a bright attack that mellows, like an electric piano.
      const g = ctx.createGain()
      const stop = adsr(g.gain, t, end, { peak: v, attack: 0.003, decay: 0.35, sustain: 0.3, release: 0.25 })
      const carrier = osc(ctx, 'sine', f, t, stop)
      const depth = ctx.createGain()
      depth.gain.setValueAtTime(f * 1.6, t)
      depth.gain.setTargetAtTime(f * 0.2, t, 0.15)
      osc(ctx, 'sine', f, t, stop).connect(depth).connect(carrier.frequency)
      carrier.connect(g).connect(out)
      return stop
    }
    case 'pad': {
      // Two detuned saws, spread left and right, through a soft filter.
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(v, t + 0.5)
      g.gain.setValueAtTime(v, Math.max(t + 0.5, end - 0.1))
      g.gain.linearRampToValueAtTime(0, Math.max(t + 0.5, end - 0.1) + 0.7)
      const stop = Math.max(t + 0.5, end - 0.1) + 0.75
      const filt = ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.frequency.value = 950
      filt.Q.value = 0.4
      filt.connect(g).connect(out)
      for (const side of [-1, 1]) {
        const o = osc(ctx, 'sawtooth', f, t, stop)
        o.detune.value = side * 9
        const pan = ctx.createStereoPanner()
        pan.pan.value = side * 0.5
        o.connect(pan).connect(filt)
      }
      return stop
    }
    case 'lead': {
      // A round mallet: sine and triangle that bloop up into pitch, plus a
      // short strike partial two octaves up.
      const g = ctx.createGain()
      const stop = adsr(g.gain, t, end, { peak: v, attack: 0.003, decay: 0.18, sustain: 0.4, release: 0.12 })
      for (const [type, level] of [
        ['sine', 0.75],
        ['triangle', 0.35],
      ] as const) {
        const o = osc(ctx, type, f * 0.985, t, stop)
        o.frequency.exponentialRampToValueAtTime(f, t + 0.03)
        const l = ctx.createGain()
        l.gain.value = level
        o.connect(l).connect(g)
      }
      g.connect(out)
      tone(ctx, out, t, { freq: f * 4, peak: v * 0.12, attack: 0.001, decay: 0.07 })
      return stop
    }
    case 'reply': {
      // A soft triangle voice with a gentle vibrato that comes in late.
      const g = ctx.createGain()
      const stop = adsr(g.gain, t, end, { peak: v, attack: 0.025, decay: 0.3, sustain: 0.65, release: 0.15 })
      const o = osc(ctx, 'triangle', f, t, stop)
      const lfo = osc(ctx, 'sine', 5.2, t, stop)
      const wobble = ctx.createGain()
      wobble.gain.setValueAtTime(0, t)
      wobble.gain.linearRampToValueAtTime(0, t + 0.15)
      wobble.gain.linearRampToValueAtTime(f * 0.004, t + 0.45)
      lfo.connect(wobble).connect(o.frequency)
      o.connect(g).connect(out)
      return stop
    }
  }
}

/** Seconds per scheduling window, and how far ahead of its window a note's nodes are made. */
const WINDOW = 1
const AHEAD = 0.5
/** `suspend()` rounds its time up to the next 128-frame render quantum; this keeps that before the window. */
const QUANTUM_MARGIN = 0.01

/** Per offline context: jobs waiting at each scheduling stop. */
const windows = new WeakMap<OfflineAudioContext, Map<number, (() => void)[]>>()

/**
 * Jobs for an offline render's scheduling stops. WebKit keeps processing
 * every connected node, even before it starts and after it ends, so making
 * all of a long score's nodes up front makes the render ~25× slower. Instead
 * the render pauses (`suspend`) once a second: it makes the nodes for notes
 * starting in the next second and disconnects notes that have finished. Each
 * note is still scheduled at its exact time, so the output is the same.
 */
function job(ctx: OfflineAudioContext, k: number, fn: () => void): void {
  const at = k * WINDOW - AHEAD - QUANTUM_MARGIN
  if (at <= ctx.currentTime) return fn()
  if (at >= ctx.length / ctx.sampleRate) return // the render ends first
  let stops = windows.get(ctx)
  if (!stops) windows.set(ctx, (stops = new Map()))
  let jobs = stops.get(k)
  if (!jobs) {
    stops.set(k, (jobs = []))
    const run = jobs
    ctx
      .suspend(at)
      .then(() => {
        for (const j of run) j()
        return ctx.resume()
      })
      .catch(() => {}) // can't happen for distinct future times; a lost note beats a stuck render
  }
  jobs.push(fn)
}

/** The last scheduling stop at or before `t`, and the first at or after it. */
const stopBefore = (t: number) => Math.floor((t + AHEAD + QUANTUM_MARGIN) / WINDOW)
const stopAfter = (t: number) => Math.ceil((t + AHEAD + QUANTUM_MARGIN) / WINDOW)

/**
 * Schedule `notes` (times relative to `when`) through a fresh rig into
 * `dest`. Only for offline contexts (the loop render and the export).
 */
export function playScore(ctx: OfflineAudioContext, dest: AudioNode, notes: MusicNote[], bpm: number, when = 0): void {
  const r = rig(ctx, dest, bpm)
  for (const n of notes) {
    const t = when + n.at
    job(ctx, stopBefore(t), () => {
      const out = ctx.createGain()
      out.connect(r.parts[n.part])
      const done = voice(ctx, out, n, t)
      job(ctx, stopAfter(done + 0.02), () => out.disconnect())
    })
  }
}

/** How many offline contexts render a score at once, and the shortest piece worth its own. */
const CHUNKS = 8
const MIN_CHUNK = 4

/**
 * Render `notes` to stereo samples: `seconds` long plus `LOOP_TAIL` of ring.
 * The score is cut into up to 8 pieces, each rendered by its own offline
 * context (WebKit renders them in parallel, about 4× faster than one) and
 * summed in order. The rig is linear, so the sum is the same mix as one long
 * render. Pieces start on whole sample frames, so every note keeps its place
 * on the sample grid.
 */
export async function renderScore(
  notes: MusicNote[],
  bpm: number,
  seconds: number,
  sampleRate: number,
): Promise<Float32Array[]> {
  const frames = Math.ceil(seconds * sampleRate)
  const tail = Math.ceil(LOOP_TAIL * sampleRate)
  const n = Math.max(1, Math.min(CHUNKS, Math.floor(seconds / MIN_CHUNK)))
  const edges = Array.from({ length: n + 1 }, (_, k) => Math.round((k * frames) / n))
  const pieces = await Promise.all(
    edges.slice(0, n).map((from, k) => {
      const lo = from / sampleRate
      const hi = k === n - 1 ? Infinity : edges[k + 1] / sampleRate
      const mine = notes.filter((x) => x.at >= lo && x.at < hi).map((x) => ({ ...x, at: x.at - lo, place: x.place ?? x.at }))
      if (mine.length === 0) return null
      const off = new OfflineAudioContext(2, edges[k + 1] - from + tail, sampleRate)
      playScore(off, off.destination, mine, bpm)
      return off.startRendering()
    }),
  )
  const out = [new Float32Array(frames + tail), new Float32Array(frames + tail)]
  pieces.forEach((buf, k) => {
    if (!buf) return
    for (let ch = 0; ch < 2; ch++) {
      const src = buf.getChannelData(ch)
      const dst = out[ch]
      const from = edges[k]
      const len = Math.min(src.length, dst.length - from)
      for (let i = 0; i < len; i++) dst[from + i] += src[i]
    }
  })
  return out
}

/**
 * The video's music: `videoScore` for this length, rendered, then dipped
 * under the cues (`duckCurve`) and faded to silence by `duration`.
 */
export async function playMusic(
  ctx: BaseAudioContext,
  dest: AudioNode,
  duration: number,
  cues: SfxCue[] = [],
): Promise<void> {
  const v = videoScore(duration)
  const channels = await renderScore(v.notes, v.bpm, duration, ctx.sampleRate)
  const frames = Math.ceil(duration * ctx.sampleRate)
  const buf = ctx.createBuffer(2, frames, ctx.sampleRate)
  channels.forEach((c, ch) => buf.getChannelData(ch).set(c.subarray(0, frames)))
  const src = ctx.createBufferSource()
  src.buffer = buf
  const duck = ctx.createGain()
  duck.gain.setValueCurveAtTime(duckCurve(cues, duration), 0, duration)
  const fade = ctx.createGain()
  fade.gain.setValueAtTime(1, v.fadeFrom)
  fade.gain.linearRampToValueAtTime(0, duration)
  src.connect(duck).connect(fade).connect(dest)
  src.start(0)
}

/**
 * Fold one loop pass plus its tail into exactly one loop (`frames` long):
 * the tail (releases, echo, reverb) is added onto the start, which is what
 * the start sounds like on every pass after the first. So the loop point is
 * seamless, and pause/resume can start anywhere in it.
 */
export function foldLoop(channels: Float32Array[], frames: number): Float32Array[] {
  return channels.map((src) => {
    const dst = src.slice(0, frames)
    for (let i = frames; i < src.length; i++) dst[(i - frames) % frames] += src[i]
    return dst
  })
}

/** Render the live show's music loop for `ctx` (one pass, folded; see `foldLoop`). */
export async function renderMusicLoop(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const frames = Math.round(LOOP_SECONDS * ctx.sampleRate)
  const channels = foldLoop(await renderScore(loopNotes(), BPM, frames / ctx.sampleRate, ctx.sampleRate), frames)
  const buf = ctx.createBuffer(2, frames, ctx.sampleRate)
  channels.forEach((c, ch) => buf.getChannelData(ch).set(c))
  return buf
}
