import { afterEach, describe, expect, it, vi } from 'vitest'
import { LiveAudio } from './audio'

/** Just enough of the Web Audio API for LiveAudio's control logic. */
class FakeParam {
  value = 1
  ramps: number[] = []
  setValueAtTime() {
    return this
  }
  linearRampToValueAtTime(v: number) {
    this.ramps.push(v)
    return this
  }
  exponentialRampToValueAtTime() {
    return this
  }
}

class FakeNode {
  gain = new FakeParam()
  frequency = new FakeParam()
  detune = new FakeParam()
  Q = new FakeParam()
  threshold = new FakeParam()
  knee = new FakeParam()
  ratio = new FakeParam()
  attack = new FakeParam()
  release = new FakeParam()
  type = ''
  buffer: unknown = null
  loop = false
  disconnected = false
  connect<T>(n: T) {
    return n
  }
  disconnect() {
    this.disconnected = true
  }
  start() {}
  stop() {}
}

function fakeContext() {
  const gains: FakeNode[] = []
  let oscillators = 0
  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    sampleRate: 48_000,
    destination: new FakeNode(),
    async resume() {
      ctx.state = 'running'
    },
    async suspend() {
      ctx.state = 'suspended'
    },
    async close() {},
    createGain: () => {
      const g = new FakeNode()
      gains.push(g)
      return g
    },
    createDynamicsCompressor: () => new FakeNode(),
    createBiquadFilter: () => new FakeNode(),
    createBufferSource: () => new FakeNode(),
    createOscillator: () => {
      oscillators++
      return new FakeNode()
    },
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  }
  return { ctx, gains, oscillators: () => oscillators }
}

function setup() {
  const fake = fakeContext()
  const audio = new LiveAudio({ createContext: () => fake.ctx as unknown as AudioContext, music: false })
  return { audio, ...fake }
}

afterEach(() => vi.useRealTimers())

describe('LiveAudio', () => {
  it('never resumes sound while the show is paused, whatever the gesture', async () => {
    const { audio, ctx } = setup()
    await audio.unlock()
    expect(ctx.state).toBe('running')
    await audio.setPaused(true)
    expect(ctx.state).toBe('suspended')
    await audio.unlock() // a tap or key press while paused
    expect(ctx.state).toBe('suspended')
    audio.setMuted(true)
    audio.setMuted(false) // unmuting while paused
    await Promise.resolve()
    expect(ctx.state).toBe('suspended')
    await audio.setPaused(false)
    expect(ctx.state).toBe('running')
  })

  it('stays silent when the first gesture comes while paused (or ended)', async () => {
    const { audio, ctx } = setup()
    await audio.setPaused(true) // before any context exists
    await audio.unlock()
    expect(ctx.state).toBe('suspended')
  })

  it('plays cues only when running, unmuted and not paused', async () => {
    const { audio, oscillators } = setup()
    await audio.unlock()
    audio.play({ at: 0, sound: 'tick' })
    expect(oscillators()).toBe(1)
    await audio.setPaused(true)
    audio.play({ at: 0, sound: 'tick' })
    await audio.setPaused(false)
    audio.setMuted(true)
    audio.play({ at: 0, sound: 'tick' })
    expect(oscillators()).toBe(1)
  })

  it('fades out the old slide’s sounds when the slide changes', async () => {
    vi.useFakeTimers()
    const { audio, gains } = setup()
    await audio.unlock()
    const oldBus = gains[0] // the first SFX bus
    audio.play({ at: 0, sound: 'drumroll', dur: 2 })
    audio.cutSfx()
    expect(oldBus.gain.ramps).toEqual([0])
    vi.advanceTimersByTime(250)
    expect(oldBus.disconnected).toBe(true)
    const before = gains.length
    audio.play({ at: 0, sound: 'pop' })
    expect(gains.length).toBeGreaterThan(before) // still plays, on the new bus
  })
})
