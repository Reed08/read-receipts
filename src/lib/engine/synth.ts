// Small WebAudio building blocks shared by the SFX (audio.ts) and the music
// (music.ts): seeded noise, envelopes, a one-oscillator tone and a filtered
// noise hit. Everything schedules onto a BaseAudioContext, so the live show
// and the export use the same code.

import { rng } from './rng'

export const NOISE_SECONDS = 2

/** Seeded white noise, one buffer per context. */
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()
export function noise(ctx: BaseAudioContext): AudioBuffer {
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
export function envelope(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  peak: number,
  attack: number,
  decay: number,
): GainNode {
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, when)
  g.gain.linearRampToValueAtTime(peak, when + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay)
  g.connect(dest)
  return g
}

export function tone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  o: { type?: OscillatorType; freq: number; to?: number; peak: number; attack?: number; decay: number },
): void {
  const osc = ctx.createOscillator()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.freq, when)
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, when + (o.attack ?? 0.005) + o.decay)
  const env = envelope(ctx, dest, when, o.peak, o.attack ?? 0.005, o.decay)
  osc.connect(env)
  osc.start(when)
  osc.stop(when + (o.attack ?? 0.005) + o.decay + 0.05)
}

export function noiseHit(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  o: {
    filter: BiquadFilterType
    freq: number
    to?: number
    q?: number
    peak: number
    attack?: number
    decay: number
    offset?: number
  },
): void {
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
