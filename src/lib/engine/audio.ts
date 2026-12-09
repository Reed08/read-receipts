// Synthesized audio: SFX and a placeholder music loop, built from oscillators
// and seeded noise, so they're original and sound the same live and in the
// export. Everything schedules onto a BaseAudioContext, so the live show (an
// AudioContext) and the exporter (an OfflineAudioContext) share one code path.

import { rng } from './rng'
import type { SfxName } from './sfx'
import type { SfxCue } from './timeline'

const NOISE_SECONDS = 2

/** Seeded white noise, one buffer per context. */
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()
function noise(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx)
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate)
    const data = buf.getChannelData(0)
    const r = rng('noise')
    for (let i = 0; i < data.length; i++) data[i] = r.next() * 2 - 1
    noiseCache.set(ctx, buf)
  }
  return buf
}

/** A gain node with an attack/exponential-decay envelope starting at `when`. */
function envelope(ctx: BaseAudioContext, dest: AudioNode, when: number, peak: number, attack: number, decay: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, when)
  g.gain.linearRampToValueAtTime(peak, when + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay)
  g.connect(dest)
  return g
}

function tone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  o: { type?: OscillatorType; freq: number; to?: number; peak: number; attack?: number; decay: number },
) {
  const osc = ctx.createOscillator()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.freq, when)
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, when + (o.attack ?? 0.005) + o.decay)
  const env = envelope(ctx, dest, when, o.peak, o.attack ?? 0.005, o.decay)
  osc.connect(env)
  osc.start(when)
  osc.stop(when + (o.attack ?? 0.005) + o.decay + 0.05)
}

function noiseHit(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  o: { filter: BiquadFilterType; freq: number; to?: number; q?: number; peak: number; attack?: number; decay: number; offset?: number },
) {
  const src = ctx.createBufferSource()
  src.buffer = noise(ctx)
  const f = ctx.createBiquadFilter()
  f.type = o.filter
  f.Q.value = o.q ?? 1
  f.frequency.setValueAtTime(o.freq, when)
  const len = (o.attack ?? 0.005) + o.decay
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, when + len)
  const env = envelope(ctx, dest, when, o.peak, o.attack ?? 0.005, o.decay)
  src.connect(f).connect(env)
  src.start(when, (o.offset ?? 0) % (NOISE_SECONDS - len - 0.1))
  src.stop(when + len + 0.05)
}

const SFX: Record<SfxName, (ctx: BaseAudioContext, dest: AudioNode, when: number, cue: SfxCue) => void> = {
  tick: (ctx, dest, when) => tone(ctx, dest, when, { type: 'triangle', freq: 2200, peak: 0.25, decay: 0.035 }),
  blip: (ctx, dest, when) => tone(ctx, dest, when, { type: 'square', freq: 990, to: 1180, peak: 0.08, decay: 0.07 }),
  pop: (ctx, dest, when) => {
    tone(ctx, dest, when, { freq: 720, to: 180, peak: 0.55, attack: 0.003, decay: 0.12 })
    noiseHit(ctx, dest, when, { filter: 'highpass', freq: 3000, peak: 0.12, decay: 0.03 })
  },
  whoosh: (ctx, dest, when) =>
    noiseHit(ctx, dest, when, { filter: 'bandpass', freq: 350, to: 3200, q: 1.4, peak: 0.35, attack: 0.18, decay: 0.3 }),
  chime: (ctx, dest, when) => {
    // A bright bell: a major triad plus a high partial, slow decay.
    for (const [freq, peak] of [
      [1046.5, 0.18],
      [1318.5, 0.12],
      [1568, 0.1],
      [2637, 0.05],
    ]) {
      tone(ctx, dest, when, { freq, peak, attack: 0.004, decay: 1.4 })
    }
  },
  drumroll: (ctx, dest, when, cue) => {
    // Snare-ish noise hits that speed up (8 → 22 per second) and swell.
    const dur = cue.dur ?? 2
    let t = 0
    let i = 0
    while (t < dur) {
      const p = t / dur
      noiseHit(ctx, dest, when + t, {
        filter: 'bandpass',
        freq: 1800 + 600 * p,
        q: 0.8,
        peak: 0.08 + 0.22 * p * p,
        attack: 0.002,
        decay: 0.06,
        offset: i * 0.137,
      })
      t += 1 / (8 + 14 * p)
      i++
    }
  },
}

/** Schedule one cue at absolute context time `when`. */
export function playSfx(ctx: BaseAudioContext, dest: AudioNode, when: number, cue: SfxCue): void {
  const out = ctx.createGain()
  out.gain.value = cue.gain ?? 1
  out.connect(dest)
  SFX[cue.sound](ctx, out, when, cue)
}

// ── Placeholder music: a soft four-chord loop (replaced by CC0 tracks in M5) ──

export const MUSIC_BPM = 104
const BEAT = 60 / MUSIC_BPM
/** One bar per chord (Cmaj7 – Am7 – Fmaj7 – G6), as MIDI notes. */
const CHORDS = [
  [48, 60, 64, 67, 71],
  [45, 57, 60, 64, 67],
  [41, 57, 60, 65, 69],
  [43, 55, 59, 62, 64],
]
export const MUSIC_LOOP_SECONDS = CHORDS.length * 4 * BEAT

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)

export interface MusicNote {
  at: number
  kind: 'pad' | 'bass' | 'kick' | 'hat'
  freq: number
  dur: number
}

/** The music events in [0, duration): a pure function, easy to test. */
export function musicEvents(duration: number): MusicNote[] {
  const out: MusicNote[] = []
  const beats = Math.ceil(duration / BEAT)
  for (let b = 0; b < beats; b++) {
    const at = b * BEAT
    const chord = CHORDS[Math.floor(b / 4) % CHORDS.length]
    if (b % 4 === 0) {
      for (const n of chord.slice(1)) out.push({ at, kind: 'pad', freq: midi(n), dur: 4 * BEAT })
    }
    out.push({ at, kind: 'bass', freq: midi(chord[0]), dur: BEAT * 0.9 })
    if (b % 2 === 0) out.push({ at, kind: 'kick', freq: 110, dur: 0.3 })
    out.push({ at: at + BEAT / 2, kind: 'hat', freq: 8000, dur: 0.05 })
  }
  return out.filter((e) => e.at < duration)
}

/** Schedule the placeholder music from `when` for `duration` seconds. */
export function playMusic(ctx: BaseAudioContext, dest: AudioNode, when: number, duration: number, gain = 0.22): void {
  const bus = ctx.createGain()
  bus.gain.value = gain
  const warm = ctx.createBiquadFilter()
  warm.type = 'lowpass'
  warm.frequency.value = 2400
  warm.connect(bus).connect(dest)
  for (const e of musicEvents(duration)) {
    const t = when + e.at
    if (e.kind === 'pad') {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = e.freq
      osc.detune.value = (e.freq % 7) - 3 // a little chorus
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.09, t + 0.4)
      g.gain.setValueAtTime(0.09, t + e.dur - 0.3)
      g.gain.linearRampToValueAtTime(0.0001, t + e.dur)
      osc.connect(g).connect(warm)
      osc.start(t)
      osc.stop(t + e.dur + 0.05)
    } else if (e.kind === 'bass') {
      tone(ctx, warm, t, { type: 'sine', freq: e.freq, peak: 0.35, attack: 0.01, decay: e.dur })
    } else if (e.kind === 'kick') {
      tone(ctx, bus, t, { freq: 140, to: 45, peak: 0.7, attack: 0.002, decay: 0.28 })
    } else {
      noiseHit(ctx, bus, t, { filter: 'highpass', freq: 7000, peak: 0.08, decay: 0.04, offset: e.at })
    }
  }
  // Fade the whole bed out over the last second.
  bus.gain.setValueAtTime(gain, when + Math.max(0, duration - 1))
  bus.gain.linearRampToValueAtTime(0.0001, when + duration)
}

// ── Export mix ───────────────────────────────────────────────────────────────

export const SAMPLE_RATE = 48_000

/** Render music plus every cue (absolute times) into one stereo buffer. */
export async function renderMix(cues: SfxCue[], duration: number, o: { music?: boolean } = {}): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE)
  const master = masterChain(ctx)
  if (o.music ?? true) playMusic(ctx, master, 0, duration)
  for (const cue of cues) if (cue.at < duration) playSfx(ctx, master, cue.at, cue)
  return ctx.startRendering()
}

/** A gentle limiter so stacked SFX never clip. */
function masterChain(ctx: BaseAudioContext): AudioNode {
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -10
  comp.knee.value = 6
  comp.ratio.value = 8
  comp.attack.value = 0.003
  comp.release.value = 0.15
  comp.connect(ctx.destination)
  return comp
}

// ── Live audio ───────────────────────────────────────────────────────────────

export interface LiveAudioOptions {
  /** Tests pass a fake; defaults to a real AudioContext when there is one. */
  createContext?: () => AudioContext
  /** Play the music loop (default true). */
  music?: boolean
}

/**
 * The live show's sound: SFX as cues fire, plus the music loop. The
 * AudioContext is created on the first user gesture (autoplay rules).
 *
 * `paused` is the show's state (paused, held or ended) and always wins:
 * gestures and unmuting never resume sound while the show is paused.
 * `ctx.state` lags behind pending suspend()/resume() calls, so every change
 * goes through `sync()`, which works from the wanted state instead.
 */
export class LiveAudio {
  private ctx: AudioContext | null = null
  private master: AudioNode | null = null
  /** The current slide's SFX; replaced (faded out) when the slide changes. */
  private sfxBus: GainNode | null = null
  private music: AudioBufferSourceNode | null = null
  private loop: AudioBuffer | null = null
  private paused = false
  /** The sync in progress (or the last one); later syncs queue behind it. */
  private syncing: Promise<void> | null = null
  muted = false

  constructor(private o: LiveAudioOptions = {}) {}

  /** Call from a user gesture (click, key). Safe to call repeatedly. */
  unlock(): Promise<void> {
    if (!this.context()) return Promise.resolve()
    return this.sync()
  }

  play(cue: SfxCue): void {
    const ctx = this.ctx
    if (!ctx || !this.sfxBus || this.muted || this.paused || ctx.state !== 'running') return
    playSfx(ctx, this.sfxBus, ctx.currentTime + 0.01, cue)
  }

  /**
   * A new slide started (or the slide restarted): fade out sounds still
   * scheduled for the old one, such as the rest of a drumroll.
   */
  cutSfx(): void {
    const ctx = this.ctx
    const old = this.sfxBus
    if (!ctx || !old || !this.master) return
    const FADE = 0.12
    const now = ctx.currentTime
    old.gain.setValueAtTime(old.gain.value, now)
    old.gain.linearRampToValueAtTime(0, now + FADE)
    // Disconnect on the audio clock, after the fade has actually played: a
    // wall-clock timer would fire early while the context is suspended.
    const timer = ctx.createOscillator()
    const silent = ctx.createGain()
    silent.gain.value = 0
    timer.connect(silent).connect(old)
    timer.onended = () => {
      timer.disconnect()
      silent.disconnect()
      old.disconnect()
    }
    timer.start(now)
    timer.stop(now + FADE + 0.03)
    this.sfxBus = this.newBus(ctx, this.master)
  }

  /** Follow the show: paused, held or ended means silent. */
  setPaused(paused: boolean): Promise<void> {
    this.paused = paused
    return this.sync()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.music?.stop()
      this.music = null
    } else void this.sync()
  }

  async close(): Promise<void> {
    this.music?.stop()
    this.music = null
    await this.ctx?.close()
    this.ctx = null
  }

  /**
   * Bring the context to the wanted state (suspended when paused, else
   * running), re-checking after each await so back-to-back calls converge on
   * the latest one, then make sure the music is playing. Starts at once when
   * idle, so resume() runs inside the user's gesture as WebKit requires.
   */
  private sync(): Promise<void> {
    const run = async () => {
      const ctx = this.ctx
      if (!ctx) return
      // Bounded: a context WebKit has interrupted may never report the state we ask for.
      for (let i = 0; i < 4; i++) {
        if (ctx.state === 'closed') return
        const want = this.paused ? 'suspended' : 'running'
        if (ctx.state === want) break
        await (want === 'running' ? ctx.resume() : ctx.suspend())
      }
      if (!this.paused && ctx.state === 'running' && !this.music && !this.muted && (this.o.music ?? true)) {
        await this.startMusic()
      }
    }
    const next: Promise<void> = (this.syncing ? this.syncing.then(run) : run())
      .catch(() => {}) // sound is optional: a failed resume just stays quiet
      .finally(() => {
        if (this.syncing === next) this.syncing = null
      })
    this.syncing = next
    return next
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx
    const create =
      this.o.createContext ??
      (typeof AudioContext === 'undefined' ? null : () => new AudioContext({ latencyHint: 'interactive' }))
    if (!create) return null
    this.ctx = create()
    this.master = masterChain(this.ctx)
    this.sfxBus = this.newBus(this.ctx, this.master)
    return this.ctx
  }

  private newBus(ctx: BaseAudioContext, dest: AudioNode): GainNode {
    const g = ctx.createGain()
    g.connect(dest)
    return g
  }

  private async startMusic(): Promise<void> {
    if (!this.ctx || !this.master) return
    if (!this.loop) {
      const off = new OfflineAudioContext(2, Math.ceil(MUSIC_LOOP_SECONDS * this.ctx.sampleRate), this.ctx.sampleRate)
      // Render a bit longer than one loop without the fade, then keep one loop.
      playMusicLoop(off)
      this.loop = await off.startRendering()
    }
    if (this.music || this.muted || this.paused) return
    const src = this.ctx.createBufferSource()
    src.buffer = this.loop
    src.loop = true
    const g = this.ctx.createGain()
    g.gain.value = 0.8
    src.connect(g).connect(this.master)
    src.start()
    this.music = src
  }
}

/** One seamless loop for the live show (no fade-out). */
function playMusicLoop(ctx: OfflineAudioContext): void {
  const bus = ctx.createGain()
  bus.connect(ctx.destination)
  playMusic(ctx, bus, 0, MUSIC_LOOP_SECONDS + 1)
}
