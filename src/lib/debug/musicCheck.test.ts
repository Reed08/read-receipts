import { describe, expect, it } from 'vitest'
import { bandShares, envelopeDiff, level } from './musicCheck'

const SR = 48_000
const sine = (hz: number, amp: number, seconds = 1) =>
  Float32Array.from({ length: seconds * SR }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR))

describe('music check helpers', () => {
  it('measures peak and RMS in dBFS', () => {
    const l = level([sine(440, 0.5)])
    expect(l.peak).toBeCloseTo(-6.02, 1)
    expect(l.rms).toBeCloseTo(-9.03, 1)
  })

  it('puts a tone’s energy in its own band', () => {
    const shares = bandShares([sine(2200, 0.5)], SR, [1800, 2600])
    expect(shares[1]).toBeGreaterThan(-0.1)
    expect(shares[0]).toBeLessThan(-40)
    expect(shares[2]).toBeLessThan(-40)
  })

  it('compares loudness envelopes, skipping silence', () => {
    const a = sine(300, 0.5)
    const b = a.map((v, i) => (i < SR / 2 ? v : v / 2))
    expect(envelopeDiff(a, a, 0, 0, SR, SR)).toBe(0)
    expect(envelopeDiff(a, b, 0, 0, SR, SR)).toBeCloseTo(6.02, 1)
    expect(envelopeDiff(new Float32Array(SR), new Float32Array(SR), 0, 0, SR, SR)).toBe(0)
  })
})
