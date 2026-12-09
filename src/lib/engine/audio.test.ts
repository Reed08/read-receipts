import { afterEach, describe, expect, it, vi } from 'vitest'
import { LiveAudio } from './audio'

/** Just enough of the Web Audio API for LiveAudio's control logic. */
class FakeParam {
  value = 1
  ramps: number[] = []
  /** Every setTargetAtTime target, in call order. */
  targets: number[] = []
  setValueAtTime() {
    return this
  }
  /** Records the target as `value`, so tests see where a fade is heading. */
  setTargetAtTime(v: number) {
    this.value = v
    this.targets.push(v)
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
  pan = new FakeParam()
  delayTime = new FakeParam()
  normalize = true
  type = ''
  buffer: unknown = null
  loop = false
  playing = false
  startOffset = 0
  /** When a scheduled stop() takes effect (the last call wins, like Web Audio). */
  stopAt: number | undefined = undefined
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
  stop(when = 0) {
    if (restopThrows && this.stopAt !== undefined) throw new Error('InvalidStateError')
    this.playing = false
    this.stopAt = when
  }
}

const LOOP_SECONDS = 9.23

/** Like older WebKit: a second stop() on a source throws InvalidStateError. */
let restopThrows = false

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
  createConvolver = () => new FakeNode()
  createDelay = () => new FakeNode()
  createStereoPanner = () => new FakeNode()
  createBuffer = (_c: number, length: number) => ({
    length,
    duration: length / this.sampleRate,
    getChannelData: () => new Float32Array(length),
  })
}

/** A rendered buffer, as `startRendering()` would give (silent: the tests only follow the control logic). */
const rendered = (seconds: number) => {
  const length = Math.round(seconds * 48_000)
  return { numberOfChannels: 2, length, duration: seconds, getChannelData: () => new Float32Array(length) }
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
  const render = deferred<ReturnType<typeof rendered>>()
  vi.stubGlobal(
    'OfflineAudioContext',
    class extends FakeContext {
      startRendering = () => render.promise
    },
  )
  const audio = new LiveAudio({ createContext: () => ctx as unknown as AudioContext, music: o.music ?? false })
  /** The show-level gain: the first gain LiveAudio creates. */
  const out = () => ctx.gains[0]
  /** Gains carrying sound (SFX buses, the music's gain) still connected to the show gain. */
  const connected = () => ctx.gains.filter((g) => g !== out() && g.gain.value !== 0 && g.outputs.includes(out()))
  const finishRender = async () => {
    render.resolve(rendered(LOOP_SECONDS))
    await flush()
  }
  return { audio, ctx, out, connected, finishRender }
}

/** The looping music source, if one is playing with no stop scheduled. */
const music = (ctx: FakeContext) => ctx.sources.find((s) => s.loop && s.playing)

/** Music sources still sounding at the context's current time (including ones fading out). */
const sounding = (ctx: FakeContext) =>
  ctx.sources.filter((s) => s.loop && !s.disconnected && (s.stopAt === undefined || s.stopAt > ctx.currentTime))

/** Tick sounds played (a tick is one triangle oscillator; fade timers aren't). */
const ticks = (ctx: FakeContext) => ctx.sources.filter((s) => s.type === 'triangle').length

/** Let the audio clock reach the end of every scheduled fade. */
const endFades = (ctx: FakeContext) => {
  for (const s of [...ctx.sources]) if (s.stopAt !== undefined) s.onended?.()
}

/** Music sources sounding now through a gain above 0. */
const audibleMusic = (ctx: FakeContext) => sounding(ctx).filter((s) => (s.outputs[0]?.gain.value ?? 0) > 0)

afterEach(() => {
  vi.unstubAllGlobals()
  restopThrows = false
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
    endFades(ctx) // the fade plays out; the context idles
    expect(connected()).toEqual([])
    expect(ctx.suspendCalls).toBe(1)
    await flush()

    const resumes = ctx.resumeCalls
    audio.unlock() // Play demo again: resumes the idle context inside the click
    expect(ctx.resumeCalls).toBe(resumes + 1)
    await flush()
    audio.setPaused(false) // from the new Show's first state, outside a gesture
    expect(out().gain.value).toBe(1)
    expect(music(ctx)?.startOffset).toBe(0) // from the top, like the show
    audio.play({ at: 0, sound: 'tick' })
    expect(ticks(ctx)).toBe(2)

    // If the system interrupted the context in between, the Play click resumes it.
    ctx.state = 'suspended' // interrupted mid-show: its clock may not move…
    audio.stop()
    expect(connected()).toEqual([]) // …so leaving disconnects everything at once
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
    audio.stop() // leaving: fades out, then disconnects everything on the audio clock
    expect(bus.disconnected).toBe(false)
    endFades(ctx)
    expect(connected()).toEqual([])
    expect(bus.disconnected).toBe(true)
  })

  it('a quick pause and resume never plays two copies of the music', async () => {
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    ctx.currentTime = 2
    audio.setPaused(true) // `p`…
    ctx.currentTime = 2.02
    audio.setPaused(false) // …`p` again, before the old source has stopped
    expect(sounding(ctx)).toHaveLength(1)
    expect(music(ctx)?.startOffset).toBeCloseTo(2.02) // in phase with the source it replaces
    ctx.currentTime = 2.03
    audio.setPaused(true)
    ctx.currentTime = 2.5 // a normal pause: resumes where it stopped
    audio.setPaused(false)
    expect(sounding(ctx)).toHaveLength(1)
    expect(music(ctx)?.startOffset).toBeCloseTo(2.03)
  })

  it('hands over cleanly even if a second stop() throws', async () => {
    restopThrows = true
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    ctx.currentTime = 2
    audio.setPaused(true)
    ctx.currentTime = 2.02
    audio.setPaused(false) // the in-phase hand-over's stop(now) throws
    const loops = ctx.sources.filter((s) => s.loop)
    expect(loops.filter((s) => !s.disconnected)).toHaveLength(1)
    expect(sounding(ctx)).toHaveLength(1)
    expect(music(ctx)?.startOffset).toBeCloseTo(2.02)
  })

  it('re-entering right after leaving never brings the old music back', async () => {
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    ctx.currentTime = 3
    audio.stop() // Escape…
    ctx.currentTime = 3.02
    audio.unlock() // …and Play demo within the exit fade
    audio.setPaused(false)
    expect(audibleMusic(ctx)).toHaveLength(1)
    expect(audibleMusic(ctx)[0].startOffset).toBe(0) // the new visit, from the top
  })

  it('leaving right after a pause still disconnects the faded music', async () => {
    const { audio, ctx, connected, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    audio.setPaused(true)
    audio.stop()
    endFades(ctx)
    expect(connected()).toEqual([])
    expect(ctx.sources.filter((s) => s.loop).every((s) => s.disconnected)).toBe(true)
  })

  it('stays awake if the show comes back before the exit fade ends', async () => {
    const { audio, ctx, out } = setup()
    audio.unlock()
    await flush()
    audio.setPaused(false)
    audio.stop() // Escape…
    audio.unlock() // …and Play demo again at once
    audio.setPaused(false)
    endFades(ctx) // the old exit fade ends now
    expect(ctx.suspendCalls).toBe(0)
    expect(out().gain.value).toBe(1)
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

  it('only unlock() asks the context to resume, and only leaving the show suspends it', async () => {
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
    expect(ctx.suspendCalls).toBe(0)
    audio.stop()
    endFades(ctx)
    audio.setPaused(false)
    expect(ctx.resumeCalls).toBe(calls)
    expect(ctx.suspendCalls).toBe(1)
  })

  it('dips the music under cues, never under ticks, and a new slide lifts a dip that was cut off', async () => {
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    const gain = () => music(ctx)!.outputs[0].gain
    audio.play({ at: 0, sound: 'tick' })
    expect(gain().targets).toEqual([])
    audio.play({ at: 0, sound: 'drumroll', dur: 2 })
    expect(gain().targets).toEqual([0.3, 1]) // down as the roll builds, back up after it
    audio.play({ at: 0, sound: 'pop', gain: 0.5 }) // shallower and shorter: the roll's dip stands
    expect(gain().targets).toEqual([0.3, 1])
    audio.cutSfx() // the slide changed before the reveal
    expect(gain().targets.at(-1)).toBe(1)
    expect(gain().value).toBe(1)
  })

  it('a dip never outlives a pause', async () => {
    const { audio, ctx, finishRender } = setup({ music: true })
    audio.unlock()
    await flush()
    audio.setPaused(false)
    await finishRender()
    audio.play({ at: 0, sound: 'drumroll', dur: 2 })
    ctx.currentTime = 1
    audio.setPaused(true)
    ctx.currentTime = 5
    audio.setPaused(false)
    const g = music(ctx)!.outputs[0].gain
    expect(g.value).toBe(1)
    expect(g.targets).toEqual([])
  })
})
