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
  playing = false
  disconnected = false
  onended: (() => void) | null = null
  constructor(private sources?: FakeNode[]) {}
  connect<T>(n: T) {
    return n
  }
  disconnect() {
    this.disconnected = true
  }
  start() {
    this.playing = true
    this.sources?.push(this)
  }
  stop() {
    this.playing = false
  }
}

/** Like a real AudioContext, `state` only changes once suspend()/resume() finish. */
class FakeContext {
  state: AudioContextState = 'running'
  currentTime = 0
  sampleRate = 48_000
  destination = new FakeNode()
  gains: FakeNode[] = []
  sources: FakeNode[] = []
  oscillators = 0
  resume = () => this.settle('running')
  suspend = () => this.settle('suspended')
  async close() {}
  private settle(state: AudioContextState) {
    return new Promise<void>((r) =>
      setTimeout(() => {
        this.state = state
        r()
      }, 5),
    )
  }
  createGain = () => {
    const g = new FakeNode()
    this.gains.push(g)
    return g
  }
  createDynamicsCompressor = () => new FakeNode()
  createBiquadFilter = () => new FakeNode()
  createBufferSource = () => new FakeNode(this.sources)
  createOscillator = () => {
    this.oscillators++
    return new FakeNode(this.sources)
  }
  createBuffer = (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
  startRendering = async () => ({ length: 1 })
}

function setup(music = false) {
  const ctx = new FakeContext()
  const audio = new LiveAudio({ createContext: () => ctx as unknown as AudioContext, music })
  return { audio, ctx }
}

/** The looping music source, if one is playing. */
const musicPlaying = (ctx: FakeContext) => ctx.sources.some((s) => s.loop && s.playing)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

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
    await audio.setPaused(true)
    expect(ctx.state).toBe('suspended')
    await audio.setPaused(false)
    expect(ctx.state).toBe('running')
  })

  it('ends in the last requested state when calls overlap (state lags behind)', async () => {
    const { audio, ctx } = setup()
    await audio.unlock()
    await audio.setPaused(true)
    // Release a hold and close the show in the same moment.
    const a = audio.setPaused(false)
    const b = audio.setPaused(true)
    await Promise.all([a, b])
    expect(ctx.state).toBe('suspended')
    // And the other way round: a gesture resumes, then 'p' pauses at once.
    const { audio: audio2, ctx: ctx2 } = setup()
    await audio2.setPaused(true)
    await audio2.unlock()
    const c = audio2.setPaused(false)
    const d = audio2.setPaused(true)
    await Promise.all([c, d])
    expect(ctx2.state).toBe('suspended')
  })

  it('stays silent when the first gesture comes while paused (or ended)', async () => {
    const { audio, ctx } = setup()
    await audio.setPaused(true) // before any context exists
    await audio.unlock()
    expect(ctx.state).toBe('suspended')
  })

  it('brings the music back on resume after mute and unmute while paused', async () => {
    vi.stubGlobal('OfflineAudioContext', FakeContext)
    const { audio, ctx } = setup(true)
    await audio.unlock()
    expect(musicPlaying(ctx)).toBe(true)
    await audio.setPaused(true)
    audio.setMuted(true)
    expect(musicPlaying(ctx)).toBe(false)
    audio.setMuted(false)
    await audio.unlock() // the key press that unpauses calls unlock() first…
    expect(musicPlaying(ctx)).toBe(false)
    await audio.setPaused(false) // …then the show unpauses
    expect(musicPlaying(ctx)).toBe(true)
  })

  it('plays cues only when running, unmuted and not paused', async () => {
    const { audio, ctx } = setup()
    await audio.unlock()
    audio.play({ at: 0, sound: 'tick' })
    expect(ctx.oscillators).toBe(1)
    await audio.setPaused(true)
    audio.play({ at: 0, sound: 'tick' })
    await audio.setPaused(false)
    audio.setMuted(true)
    audio.play({ at: 0, sound: 'tick' })
    expect(ctx.oscillators).toBe(1)
  })

  it('fades out the old slide’s sounds, disconnecting on the audio clock', async () => {
    const { audio, ctx } = setup()
    await audio.unlock()
    const oldBus = ctx.gains[0] // the first SFX bus
    audio.play({ at: 0, sound: 'drumroll', dur: 2 })
    await audio.setPaused(true) // cut while paused: the fade must still play out later
    audio.cutSfx()
    expect(oldBus.gain.ramps).toEqual([0])
    expect(oldBus.disconnected).toBe(false) // no wall-clock timer
    const timer = ctx.sources.at(-1)!
    timer.onended?.() // the audio clock reaches the end of the fade
    expect(oldBus.disconnected).toBe(true)
    await audio.setPaused(false)
    const before = ctx.gains.length
    audio.play({ at: 0, sound: 'pop' })
    expect(ctx.gains.length).toBeGreaterThan(before) // still plays, on the new bus
  })
})
