import { afterEach, describe, expect, it, vi } from 'vitest'
import { LiveAudio } from './audio'

/** Just enough of the Web Audio API for LiveAudio's control logic. */
class FakeParam {
  value = 1
  ramps: number[] = []
  setValueAtTime() {
    return this
  }
  /** Records the target as `value`, so tests see where a fade is heading. */
  setTargetAtTime(v: number) {
    this.value = v
    return this
  }
  cancelScheduledValues() {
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
  startOffset = 0
  disconnected = false
  outputs: FakeNode[] = []
  onended: (() => void) | null = null
  constructor(private sources?: FakeNode[]) {}
  connect<T>(n: T) {
    this.outputs.push(n as FakeNode)
    return n
  }
  disconnect() {
    this.disconnected = true
    this.outputs = []
  }
  start(_when = 0, offset = 0) {
    this.playing = true
    this.startOffset = offset
    this.sources?.push(this)
  }
  stop() {
    this.playing = false
  }
}

const LOOP_SECONDS = 9.23

/**
 * Like WebKit's AudioContext: starts suspended, and `state` only changes once
 * resume() settles. With `resume: 'never'` the promise never settles.
 */
class FakeContext {
  state: AudioContextState = 'suspended'
  currentTime = 0
  sampleRate = 48_000
  destination = new FakeNode()
  gains: FakeNode[] = []
  sources: FakeNode[] = []
  resumeCalls = 0
  suspendCalls = 0
  constructor(private resumeMode: 'settles' | 'never' = 'settles') {}
  resume = () => {
    this.resumeCalls++
    if (this.resumeMode === 'never') return new Promise<void>(() => {})
    return Promise.resolve().then(() => {
      this.state = 'running'
    })
  }
  suspend = () => {
    this.suspendCalls++
    return Promise.resolve().then(() => {
      this.state = 'suspended'
    })
  }
  async close() {}
  createGain = () => {
    const g = new FakeNode()
    this.gains.push(g)
    return g
  }
  createDynamicsCompressor = () => new FakeNode()
  createBiquadFilter = () => new FakeNode()
  createBufferSource = () => new FakeNode(this.sources)
  createOscillator = () => new FakeNode(this.sources)
  createBuffer = (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) })
}

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

function setup(o: { music?: boolean; resume?: 'settles' | 'never' } = {}) {
  const ctx = new FakeContext(o.resume)
  // The music loop renders on an OfflineAudioContext; the test decides when it finishes.
  const render = deferred<{ duration: number }>()
  vi.stubGlobal(
    'OfflineAudioContext',
    class extends FakeContext {
      startRendering = () => render.promise
    },
  )
  const audio = new LiveAudio({ createContext: () => ctx as unknown as AudioContext, music: o.music ?? false })
  /** The show-level gain: the first gain LiveAudio creates. */
  const out = () => ctx.gains[0]
  /** SFX buses (and the music's gain) still connected to the show gain. */
  const connected = () => ctx.gains.filter((g) => g !== out() && g.outputs.includes(out()))
  const finishRender = async () => {
    render.resolve({ duration: LOOP_SECONDS })
    await flush()
  }
  return { audio, ctx, out, connected, finishRender }
}

/** The looping music source, if one is playing. */
const music = (ctx: FakeContext) => ctx.sources.find((s) => s.loop && s.playing)

/** Tick sounds played (a tick is one triangle oscillator; fade timers aren't). */
const ticks = (ctx: FakeContext) => ctx.sources.filter((s) => s.type === 'triangle').length

/** Let the audio clock reach the end of every scheduled fade. */
const endFades = (ctx: FakeContext) => {
  for (const s of [...ctx.sources]) if (!s.loop) s.onended?.()
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('LiveAudio', () => {
  it('a resume() that never settles blocks nothing', async () => {
    const { audio, ctx, out } = setup({ resume: 'never', music: true })
    expect(audio.unlock()).toBeUndefined() // nothing to await
    expect(ctx.resumeCalls).toBe(1)
    audio.setPaused(false)
    expect(out().gain.value).toBe(1)
    audio.setPaused(true) // pausing
    expect(out().gain.value).toBe(0)
    audio.setMuted(true)
    audio.setMuted(false) // unmuting
    audio.unlock() // the next tap asks again, at once
    expect(ctx.resumeCalls).toBe(2)
    audio.setPaused(false)
    expect(out().gain.value).toBe(1)
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(0) // not running yet: no sounds pile up
    // When the context does start, cues play with no further calls.
    ctx.state = 'running'
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(1)
    expect(ctx.suspendCalls).toBe(0)
  })

  it('pause, hold and leaving silence the show at once, even while the music is rendering', async () => {
    const { audio, ctx, out, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    expect(out().gain.value).toBe(1)
    audio.setPaused(true) // pause or hold: no await, already fading out
    expect(out().gain.value).toBe(0)
    await finishRender()
    expect(music(ctx)).toBeUndefined() // the render finishing doesn't start it while paused
    audio.setPaused(false)
    expect(music(ctx)).toBeDefined()
    audio.stop() // Escape
    expect(out().gain.value).toBe(0)
    expect(ctx.sources.every((s) => !s.playing)).toBe(true)

    // Escape before the render finishes: the music never starts.
    const second = setup({ music: true })
    second.audio.unlock()
    await flush()
    second.audio.setPaused(false)
    second.audio.stop()
    await second.finishRender()
    expect(music(second.ctx)).toBeUndefined()
  })

  it('mute and unmute while paused, then resume: the music comes back where it was', async () => {
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    expect(music(ctx)?.startOffset).toBe(0)
    ctx.currentTime = 3
    audio.setPaused(true)
    expect(music(ctx)).toBeUndefined()
    audio.setMuted(true)
    audio.setMuted(false)
    expect(music(ctx)).toBeUndefined() // still paused
    ctx.currentTime = 10
    audio.setPaused(false)
    expect(music(ctx)?.startOffset).toBeCloseTo(3)
    // Mute and unmute while playing, too.
    ctx.currentTime = 12
    audio.setMuted(true)
    expect(music(ctx)).toBeUndefined()
    audio.setMuted(false)
    expect(music(ctx)?.startOffset).toBeCloseTo(5)
  })

  it('a second visit has sound', async () => {
    const { audio, ctx, out, connected, finishRender } = setup({ music: true })
    audio.unlock() // the Play click
    await flush()
    audio.setPaused(false) // the show starts
    await finishRender()
    audio.play({ at: 0, sound: 'tick' })
    ctx.currentTime = 4
    audio.stop() // Escape
    expect(connected()).toEqual([])

    audio.unlock() // Play demo again
    audio.setPaused(false) // from the new Show's first state, outside a gesture
    expect(out().gain.value).toBe(1)
    expect(music(ctx)?.startOffset).toBe(0) // from the top, like the show
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(2)

    // If the system interrupted the context in between, the Play click resumes it.
    audio.stop()
    ctx.state = 'suspended'
    const before = ctx.resumeCalls
    audio.unlock()
    expect(ctx.resumeCalls).toBe(before + 1)
    await flush()
    audio.setPaused(false)
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(3)
  })

  it('changing slides while paused leaves no old buses connected; leaving disconnects everything', async () => {
    const { audio, ctx, connected } = setup()
    audio.unlock()
    await flush()
    audio.setPaused(false)
    audio.play({ at: 0, sound: 'drumroll', dur: 2 })
    expect(connected()).toHaveLength(1)
    audio.setPaused(true) // the drumroll's bus fades out on the (running) audio clock
    for (let i = 0; i < 3; i++) audio.cutSfx() // slides change while paused
    audio.play({ at: 0, sound: 'pop' }) // ignored while paused
    endFades(ctx)
    expect(connected()).toEqual([])

    audio.setPaused(false)
    audio.play({ at: 0, sound: 'pop' })
    const bus = connected()[0]
    audio.cutSfx() // a slide change while playing fades the old bus
    expect(bus.gain.ramps).toEqual([0])
    expect(bus.disconnected).toBe(false)
    audio.play({ at: 0, sound: 'pop' })
    expect(connected()).toHaveLength(2)
    audio.stop() // leaving: no waiting for the audio clock
    expect(connected()).toEqual([])
    expect(bus.disconnected).toBe(true)
  })

  it('drops buses at once when the context is not running', async () => {
    const { audio, ctx, connected } = setup()
    audio.unlock()
    await flush()
    audio.setPaused(false)
    audio.play({ at: 0, sound: 'drumroll', dur: 2 })
    ctx.state = 'suspended' // interrupted by the system: its clock stops
    audio.cutSfx()
    expect(connected()).toEqual([])
  })

  it('plays cues only when unlocked, unmuted and not paused', async () => {
    const { audio, ctx } = setup()
    audio.play({ at: 0, sound: 'tick' }) // no context yet
    audio.unlock()
    await flush()
    audio.play({ at: 0, sound: 'tick' }) // the show hasn't started
    audio.setPaused(false)
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(1)
    audio.setPaused(true)
    audio.play({ at: 0, sound: 'tick' })
    audio.setPaused(false)
    audio.setMuted(true)
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(1)
  })

  it('only unlock() asks the context to resume, and nothing suspends it', async () => {
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    ctx.state = 'suspended'
    const calls = ctx.resumeCalls
    audio.setPaused(false)
    audio.setMuted(true)
    audio.setMuted(false)
    audio.cutSfx()
    audio.play({ at: 0, sound: 'pop' })
    await finishRender()
    audio.setPaused(true)
    audio.stop()
    audio.setPaused(false)
    expect(ctx.resumeCalls).toBe(calls)
    expect(ctx.suspendCalls).toBe(0)
  })
})
