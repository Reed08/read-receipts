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

/** Time constant of the pause/mute fade (≈ 50 ms to silence). */
const FADE_TC = 0.01
/** When sources cut by a pause or mute actually stop, after the fade. */
const STOP_AFTER = 0.06
/** Fade for the old slide's sounds when a new slide starts. */
const CUT_FADE = 0.12
const MUSIC_LEVEL = 0.8

interface MusicSource {
  src: AudioBufferSourceNode
  gain: GainNode
  /** Context time at which the loop was at offset 0. */
  t0: number
}

const noop = () => {}

/** Wrap a clean-up so running it twice is harmless. */
function once(fn: () => void): () => void {
  let done = false
  return () => {
    if (done) return
    done = true
    fn()
  }
}

/**
 * The live show's sound: SFX as cues fire, plus the music loop.
 *
 * Pausing never touches the AudioContext's own state. The context is resumed
 * only by `unlock()`, which is called inside taps and key presses, fires
 * `resume()` and waits for nothing. Pause, mute and leaving the show are
 * synchronous changes to the audio graph: a show-level gain fades to 0, the
 * music source stops (its loop position is kept) and the current slide's SFX
 * bus is dropped. Nothing in here awaits `resume()`, `suspend()` or the music
 * render, so a promise that never settles can't block anything. The only
 * `suspend()` is a fire-and-forget one a moment after leaving the show, so
 * the context idles on Home; the next Play click's `unlock()` resumes it.
 */
export class LiveAudio {
  private ctx: AudioContext | null = null
  /** Everything the show plays goes through this gain; pause and mute fade it. */
  private out: GainNode | null = null
  /** The current slide's SFX, created when the first cue plays. */
  private sfxBus: GainNode | null = null
  /** Clean-ups for old SFX buses and music sources still fading out. */
  private fading = new Set<() => void>()
  private loop: AudioBuffer | null = null
  private music: MusicSource | null = null
  /** The music source a pause or mute is fading out, until it stops. */
  private fadingMusic: (MusicSource & { stopAt: number; done: () => void }) | null = null
  /** Where in the loop the music was when it last stopped. */
  private musicOffset = 0
  /** The show's state: paused, held, ended, hidden or not on screen. Silent until the show says otherwise. */
  private paused = true
  /** Whether the graph is currently set up to be heard. */
  private live = false
  /** Set by `stop()`: the context may go idle once the fade has played, unless the show comes back first. */
  private idle: object | null = null
  /** A `suspend()` was issued, so the next `unlock()` must resume even if `state` still says running. */
  private suspendIssued = false
  muted = false

  constructor(private o: LiveAudioOptions = {}) {}

  /**
   * Call from inside a user gesture (click, tap, key press). Creates the
   * context on first use and, if it isn't running (not yet unlocked, idled
   * after the last visit, or interrupted by the system), asks it to resume.
   * Never awaited: if the resume never settles, the show is silent until a
   * later gesture's works.
   */
  unlock(): void {
    const ctx = this.context()
    if (!ctx || ctx.state === 'closed') return
    this.idle = null // the show is back: don't idle
    if (ctx.state === 'running' && !this.suspendIssued) return
    this.suspendIssued = false
    try {
      ctx.resume().catch(noop)
    } catch {
      // Sound is optional: a refused resume just stays quiet.
    }
  }

  play(cue: SfxCue): void {
    const ctx = this.ctx
    if (!ctx || !this.out || !this.live || ctx.state !== 'running') return
    this.sfxBus ??= this.bus(ctx, this.out)
    playSfx(ctx, this.sfxBus, ctx.currentTime + 0.01, cue)
  }

  /**
   * A new slide started (or the slide restarted): drop sounds still
   * scheduled for the old one, such as the rest of a drumroll.
   */
  cutSfx(): void {
    // While silent, the current bus holds nothing that can be heard.
    this.dropSfx(this.live ? CUT_FADE : 0)
  }

  /** Follow the show: paused, held, ended or hidden means silent. Takes effect at once. */
  setPaused(paused: boolean): void {
    this.paused = paused
    if (!paused) this.idle = null
    this.apply()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.apply()
  }

  /**
   * Leaving the show: fade it out now, then, on the audio clock once the
   * fade has played, disconnect every sound and let the context idle. If the
   * context isn't running (so its clock may not move), all of that happens
   * at once. The next visit starts the music from the top.
   */
  stop(): void {
    this.paused = true
    this.apply()
    this.musicOffset = 0
    const ctx = this.ctx
    if (!ctx || !this.out) return
    const faded = this.fadingMusic
    if (faded) {
      // The next visit starts from the top, not from this source. Fade the
      // source's own gain too: a new visit within the fade raises the show
      // gain again, which would otherwise bring this one back.
      this.fadingMusic = null
      faded.gain.gain.cancelScheduledValues(ctx.currentTime)
      faded.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE_TC)
    }
    this.sfxBus?.disconnect() // only ever set while live, so empty here
    this.sfxBus = null
    const pending = [...this.fading]
    const token = {}
    this.idle = token
    const finish = () => {
      for (const done of pending) done()
      if (this.idle !== token || this.ctx !== ctx || ctx.state === 'closed') return
      this.idle = null
      this.suspendIssued = true
      try {
        ctx.suspend().catch(noop)
      } catch {
        // Idling is only a saving; a running context is fine.
      }
    }
    if (ctx.state !== 'running') return finish()
    this.onAudioClock(ctx, ctx.currentTime + STOP_AFTER, finish)
  }

  close(): void {
    this.paused = true
    this.apply()
    for (const done of [...this.fading]) done()
    const ctx = this.ctx
    this.ctx = null
    this.out = null
    this.loop = null
    ctx?.close().catch(noop)
  }

  private audible(): boolean {
    return !this.paused && !this.muted
  }

  /** Make the graph match the wanted state. Synchronous; safe to call any time. */
  private apply(): void {
    const ctx = this.ctx
    const out = this.out
    const on = this.audible()
    if (!ctx || !out || on === this.live) return
    this.live = on
    const now = ctx.currentTime
    out.gain.cancelScheduledValues(now)
    out.gain.setTargetAtTime(on ? 1 : 0, now, FADE_TC)
    if (on) {
      this.startMusic()
    } else {
      this.stopMusic()
      // Sounds scheduled for after this moment (the rest of a drumroll) are
      // dropped, so nothing runs ahead of paused visuals when it comes back.
      this.dropSfx(STOP_AFTER)
    }
  }

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx
    const create =
      this.o.createContext ??
      (typeof AudioContext === 'undefined' ? null : () => new AudioContext({ latencyHint: 'interactive' }))
    if (!create) return null
    const ctx = create()
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(masterChain(ctx))
    this.live = false
    this.renderLoop(ctx)
    this.apply()
    return ctx
  }

  private bus(ctx: BaseAudioContext, dest: AudioNode): GainNode {
    const g = ctx.createGain()
    g.connect(dest)
    return g
  }

  /**
   * Run `fn` when the audio clock reaches `at` (a silent source's `onended`).
   * A wall-clock timer could fire before a fade has actually played.
   */
  private onAudioClock(ctx: AudioContext, at: number, fn: () => void): void {
    const timer = ctx.createOscillator()
    const silent = ctx.createGain()
    silent.gain.value = 0
    timer.connect(silent).connect(this.out ?? ctx.destination)
    timer.onended = () => {
      timer.onended = null
      timer.disconnect()
      silent.disconnect()
      fn()
    }
    timer.start(ctx.currentTime)
    timer.stop(at)
  }

  /**
   * Retire the current SFX bus: fade it over `fade` seconds, then disconnect
   * it on the audio clock. With no fade, or when the context isn't running
   * (so its clock may not move), it is disconnected at once.
   */
  private dropSfx(fade: number): void {
    const ctx = this.ctx
    const old = this.sfxBus
    if (!ctx || !old) return
    this.sfxBus = null
    if (fade <= 0 || ctx.state !== 'running') return old.disconnect()
    const now = ctx.currentTime
    old.gain.setValueAtTime(old.gain.value, now)
    old.gain.linearRampToValueAtTime(0, now + fade)
    const done = once(() => {
      this.fading.delete(done)
      old.disconnect()
    })
    this.fading.add(done)
    this.onAudioClock(ctx, now + fade + 0.03, done)
  }

  /** Render the music loop once, in the background; nothing waits for it. */
  private renderLoop(ctx: AudioContext): void {
    if (!(this.o.music ?? true) || typeof OfflineAudioContext === 'undefined') return
    try {
      const off = new OfflineAudioContext(2, Math.ceil(MUSIC_LOOP_SECONDS * ctx.sampleRate), ctx.sampleRate)
      playMusicLoop(off)
      off.startRendering().then(
        (buf) => {
          if (this.ctx !== ctx) return
          this.loop = buf
          this.startMusic() // only if the show is audible by now
        },
        noop, // no music, SFX still work
      )
    } catch {
      // No music, SFX still work.
    }
  }

  /** Where the loop is at context time `at`. */
  private position(m: MusicSource, at: number): number {
    const len = this.loop?.duration ?? 0
    return len > 0 ? (((at - m.t0) % len) + len) % len : 0
  }

  private startMusic(): void {
    const ctx = this.ctx
    if (!ctx || !this.out || !this.loop || this.music || !this.live) return
    const now = ctx.currentTime
    let offset = this.musicOffset
    const old = this.fadingMusic
    this.fadingMusic = null
    if (old && now < old.stopAt) {
      // Resumed before the faded source stopped: take over from it in phase
      // (the same loop at the same point), so there is never a second copy.
      offset = this.position(old, now)
      try {
        old.src.stop(now) // the last stop() call wins
      } catch {
        old.done()
      }
    }
    const src = ctx.createBufferSource()
    src.buffer = this.loop
    src.loop = true
    const gain = ctx.createGain()
    gain.gain.value = MUSIC_LEVEL
    src.connect(gain).connect(this.out)
    src.start(now, offset)
    this.music = { src, gain, t0: now - offset }
  }

  /** Stop the music after the fade, remembering where the loop was. */
  private stopMusic(): void {
    const m = this.music
    const ctx = this.ctx
    if (!m || !ctx) return
    this.music = null
    const now = ctx.currentTime
    this.musicOffset = this.position(m, now)
    const stopAt = now + STOP_AFTER
    const done = once(() => {
      this.fading.delete(done)
      if (this.fadingMusic?.done === done) this.fadingMusic = null
      m.src.onended = null
      try {
        m.src.stop()
      } catch {
        // already stopped
      }
      m.src.disconnect()
      m.gain.disconnect()
    })
    m.src.onended = done
    this.fading.add(done)
    this.fadingMusic = { ...m, stopAt, done }
    m.src.stop(stopAt)
  }
}

/** One seamless loop for the live show (no fade-out). */
function playMusicLoop(ctx: OfflineAudioContext): void {
  const bus = ctx.createGain()
  bus.connect(ctx.destination)
  playMusic(ctx, bus, 0, MUSIC_LOOP_SECONDS + 1)
}
