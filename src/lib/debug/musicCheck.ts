// Dev-only: render the music the way the app does and measure it, so the mix
// can be checked without ears (Debug screen → "Check music"). Pure helpers
// at the top are unit-tested; `checkMusic` needs a real OfflineAudioContext.

import { renderMix } from '../engine/audio'
import { LOOP_TAIL, playMusic, renderMusicLoop, renderScore } from '../engine/music'
import { BPM, LOOP_SECONDS, loopNotes } from '../engine/score'
import type { SfxCue } from '../engine/timeline'

export const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9))

/** Peak and RMS (dBFS) of `channels` over frames [from, to). */
export function level(channels: Float32Array[], from = 0, to = channels[0].length): { peak: number; rms: number } {
  let peak = 0
  let sum = 0
  for (const d of channels) {
    for (let i = from; i < to; i++) {
      peak = Math.max(peak, Math.abs(d[i]))
      sum += d[i] * d[i]
    }
  }
  return { peak: db(peak), rms: db(Math.sqrt(sum / (channels.length * Math.max(1, to - from)))) }
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k)
        const wi = Math.sin(ang * k)
        const a = i + k
        const b = a + len / 2
        const vr = re[b] * wr - im[b] * wi
        const vi = re[b] * wi + im[b] * wr
        re[b] = re[a] - vr
        im[b] = im[a] - vi
        re[a] += vr
        im[a] += vi
      }
    }
  }
}

/**
 * Each band's share of the signal's energy, in dB (0 = all of it). `edges`
 * are the band boundaries in Hz; there is one more band than edges.
 */
export function bandShares(channels: Float32Array[], sampleRate: number, edges: number[]): number[] {
  const N = 4096
  const pow = new Array<number>(edges.length + 1).fill(0)
  const len = channels[0].length
  for (let s = 0; s + N <= len; s += N) {
    const re = new Float64Array(N)
    const im = new Float64Array(N)
    for (let i = 0; i < N; i++) {
      let v = 0
      for (const c of channels) v += c[s + i]
      re[i] = (v / channels.length) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
    }
    fft(re, im)
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sampleRate) / N
      let band = edges.findIndex((e) => f < e)
      if (band < 0) band = edges.length
      pow[band] += re[k] * re[k] + im[k] * im[k]
    }
  }
  const total = pow.reduce((a, b) => a + b, 0) || 1
  return pow.map((p) => 10 * Math.log10(Math.max(p / total, 1e-12)))
}

/**
 * The largest loudness difference (dB, 50 ms windows) between `a` and `b`
 * (starting at frame `bFrom`) over `a`'s windows in [from, to); quiet windows
 * (both under −50 dBFS) are skipped.
 */
export function envelopeDiff(a: Float32Array, b: Float32Array, bFrom: number, from: number, to: number, sampleRate: number): number {
  const W = Math.round(0.05 * sampleRate)
  const rms = (d: Float32Array, s: number) => {
    let e = 0
    for (let j = 0; j < W; j++) e += d[s + j] ** 2
    return Math.sqrt(e / W)
  }
  let worst = 0
  for (let s = from; s + W <= to; s += W) {
    const x = rms(a, s)
    const y = rms(b, bFrom + s)
    if (Math.max(x, y) < 0.003) continue
    worst = Math.max(worst, Math.abs(db(x) - db(y)))
  }
  return worst
}

export interface MusicCheck {
  name: string
  value: string
  pass: boolean
}

/** One of every SFX, including a drumroll (10–12 s) into a reveal, mid-way through a 20 s video. */
const ALL_CUES: SfxCue[] = [
  { at: 5.2, sound: 'pop' },
  { at: 6, sound: 'chime' },
  { at: 8, sound: 'tick' },
  { at: 8.12, sound: 'tick' },
  { at: 8.5, sound: 'whoosh' },
  { at: 9.5, sound: 'blip' },
  { at: 10, sound: 'drumroll', dur: 2 },
  { at: 12, sound: 'pop' },
  { at: 12.05, sound: 'chime' },
]
const MIX_SECONDS = 20

const channelsOf = (b: AudioBuffer) => Array.from({ length: b.numberOfChannels }, (_, ch) => b.getChannelData(ch))
const f1 = (x: number) => x.toFixed(1)

/** Render the live loop, two video lengths and a mix with every SFX, and check them. */
export async function checkMusic(sampleRate = 48_000): Promise<MusicCheck[]> {
  const out: MusicCheck[] = []
  const add = (name: string, value: string, pass: boolean) => out.push({ name, value, pass })

  const maker = new OfflineAudioContext(2, 1, sampleRate)
  let t0 = performance.now()
  const loop = channelsOf(await renderMusicLoop(maker))
  const ms = performance.now() - t0
  add('Live loop renders quickly (music starts after this)', `${Math.round(ms)} ms`, ms < 1000)
  const frames = loop[0].length
  const l = level(loop)
  add('Loop peak stays under the master compressor (≤ −12 dBFS)', `${f1(l.peak)} dBFS`, l.peak <= -12)
  add('Loop loudness is a bed, not a lead (RMS −32 to −25 dBFS)', `${f1(l.rms)} dBFS`, l.rms >= -32 && l.rms <= -25)
  const bar = (4 * 60 * sampleRate) / BPM
  const sections = ['Verse', 'Lift', 'Chorus', 'Breather'].map((s, i) => `${s} ${f1(level(loop, Math.round(i * 8 * bar), Math.round((i + 1) * 8 * bar)).rms)}`)
  add('Loudness by section (RMS dBFS)', sections.join(' · '), true)

  // Seam: the folded loop should sound like the middle of an endless run.
  const notes = loopNotes()
  const shift = frames / sampleRate
  const two = await renderScore([...notes, ...notes.map((n) => ({ ...n, at: n.at + shift }))], BPM, 2 * shift, sampleRate)
  let seam = 0
  for (let ch = 0; ch < 2; ch++) {
    seam = Math.max(
      seam,
      envelopeDiff(loop[ch], two[ch], frames, 0, Math.round(LOOP_TAIL * sampleRate), sampleRate),
      envelopeDiff(loop[ch], two[ch], frames, frames - sampleRate, frames, sampleRate),
    )
  }
  // The comparison render plays its hats and claps from different noise grains, so allow 2 dB.
  add('Loop point sounds like a continuous run (envelope within 2 dB)', `${seam.toFixed(2)} dB`, seam <= 2)
  let step = 0
  for (let i = 1; i < frames; i++) step = Math.max(step, Math.abs(loop[0][i] - loop[0][i - 1]))
  const jump = Math.max(...loop.map((d) => Math.abs(d[0] - d[frames - 1])))
  add('No click at the loop point (jump ≤ the largest normal step)', `${f1(db(jump))} vs ${f1(db(step))} dB`, jump <= step)

  const bands = bandShares(loop, sampleRate, [200, 1000, 1800, 2600, 6000])
  add(
    'Energy by band: <200 · 200–1k · 1k–1.8k · 1.8k–2.6k · 2.6k–6k · >6k Hz (dB of total)',
    bands.map(f1).join(' · '),
    true,
  )
  add('Room for the drumroll and ticks: music 1.8–2.6 kHz ≤ −30 dB', `${f1(bands[3])} dB`, bands[3] <= -30)
  add('Room for pops, blips and the chime: music 1–1.8 kHz ≤ −25 dB', `${f1(bands[2])} dB`, bands[2] <= -25)

  const again = channelsOf(await renderMusicLoop(maker))
  let diff = 0
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < frames; i++) diff = Math.max(diff, Math.abs(loop[ch][i] - again[ch][i]))
  add('Same render twice (WebKit float noise only, ≤ −90 dB)', `${f1(db(diff))} dB`, db(diff) <= -90)

  for (const d of [12, 58.8]) {
    const ctx = new OfflineAudioContext(2, Math.ceil(d * sampleRate), sampleRate)
    await playMusic(ctx, ctx.destination, d, [])
    const v = channelsOf(await ctx.startRendering())
    const lv = level(v)
    const end = level(v, v[0].length - Math.round(0.05 * sampleRate))
    add(`${d} s video: peak and ending silence (last 50 ms ≤ −60 dB)`, `${f1(lv.peak)} / ${f1(end.peak)} dBFS`, lv.peak <= -10 && end.peak <= -60)
  }

  const mix = channelsOf(await renderMix(ALL_CUES, MIX_SECONDS))
  const dry = channelsOf(await renderMix(ALL_CUES, MIX_SECONDS, { music: false }))
  const ctx = new OfflineAudioContext(2, MIX_SECONDS * sampleRate, sampleRate)
  await playMusic(ctx, ctx.destination, MIX_SECONDS, ALL_CUES)
  const bed = channelsOf(await ctx.startRendering())
  const m = level(mix)
  add('Mix with every SFX never clips (peak < −0.5 dBFS)', `${f1(m.peak)} dBFS (SFX alone ${f1(level(dry).peak)})`, m.peak < -0.5)
  // The last 0.8 s of the drumroll, where it's loudest.
  const [from, to] = [Math.round(11.2 * sampleRate), Math.round(12 * sampleRate)]
  const roll = level(dry, from, to).rms
  const under = level(bed, from, to).rms
  add('Music sits under the drumroll at its peak (≥ 3 dB below)', `music ${f1(under)} vs roll ${f1(roll)} dBFS`, roll - under >= 3)
  // In the roll's own band (1.6–2.8 kHz) the music should barely register.
  const inBand = (c: Float32Array[]) =>
    level(c, from, to).rms + bandShares(c.map((d) => d.slice(from, to)), sampleRate, [1600, 2800])[1]
  add(
    "Music is ≥ 15 dB under the drumroll in the roll's band (1.6–2.8 kHz)",
    `music ${f1(inBand(bed))} vs roll ${f1(inBand(dry))} dB`,
    inBand(dry) - inBand(bed) >= 15,
  )
  return out
}
