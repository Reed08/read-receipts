// Synthesized audio: SFX built from oscillators and seeded noise (the music
// is in music.ts and score.ts), so they're original and sound the same live
// and in the export. Everything schedules onto a BaseAudioContext, so the live show (an
// AudioContext) and the exporter (an OfflineAudioContext) share one code path.

import { playMusic, renderMusicLoop } from './music'
import { duckFor } from './score'
import type { SfxName } from './sfx'
import { noiseHit, tone } from './synth'
import type { SfxCue } from './timeline'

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

// ── Export mix ───────────────────────────────────────────────────────────────

export const SAMPLE_RATE = 48_000

/** Render music plus every cue (absolute times) into one stereo buffer. */
export async function renderMix(cues: SfxCue[], duration: number, o: { music?: boolean } = {}): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE)
  const master = masterChain(ctx)
  if (o.music ?? true) await playMusic(ctx, master, duration, cues)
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
/** The music source's gain. 1, so the live show's music matches the export's level. */
const MUSIC_LEVEL = 1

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
  /** The music's current dip under a cue (`duckFor`), on the source's own gain. */
  private duck: { gain: GainNode; depth: number; until: number } | null = null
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
    const when = ctx.currentTime + 0.01
    playSfx(ctx, this.sfxBus, when, cue)
    this.duckMusic(cue, when)
  }

  /**
   * A new slide started (or the slide restarted): drop sounds still
   * scheduled for the old one, such as the rest of a drumroll.
   */
  cutSfx(): void {
    // While silent, the current bus holds nothing that can be heard.
    this.dropSfx(this.live ? CUT_FADE : 0)
    this.releaseDuck()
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

  /**
   * Dip the music under a cue so it reads clearly, like the export's
   * `duckCurve`. Only the playing source's own gain moves; a pause or mute
   * replaces that source (and its gain) and drops the SFX, so a dip can't
   * outlive its sounds. A dip already deeper and longer is left alone.
   */
  private duckMusic(cue: SfxCue, when: number): void {
    const m = this.music
    const d = duckFor(cue)
    if (!m || !d) return
    const prev = this.duck?.gain === m.gain && when < this.duck.until ? this.duck : null
    const until = Math.max(when + d.hold, prev?.until ?? 0)
    const depth = Math.min(d.depth, prev?.depth ?? 1)
    if (prev && prev.depth <= d.depth && prev.until >= when + d.hold) return
    const g = m.gain.gain
    g.cancelScheduledValues(when)
    g.setTargetAtTime(MUSIC_LEVEL * depth, when, d.attack / 3)
    g.setTargetAtTime(MUSIC_LEVEL, until, d.release / 3)
    this.duck = { gain: m.gain, depth, until }
  }

  /** A new slide: bring the music back up if a dip (say, a cut-off drumroll) is still holding it down. */
  private releaseDuck(): void {
    const ctx = this.ctx
    const duck = this.duck
    this.duck = null
    if (!ctx || !duck || duck.gain !== this.music?.gain) return
    const now = ctx.currentTime
    duck.gain.gain.cancelScheduledValues(now)
    duck.gain.gain.setTargetAtTime(MUSIC_LEVEL, now, 0.03)
  }

  /** Render the music loop once, in the background; nothing waits for it. */
  private renderLoop(ctx: AudioContext): void {
    if (!(this.o.music ?? true) || typeof OfflineAudioContext === 'undefined') return
    renderMusicLoop(ctx).then(
      (buf) => {
        if (this.ctx !== ctx) return
        this.loop = buf
        this.startMusic() // only if the show is audible by now
      },
      noop, // no music, SFX still work
    )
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
