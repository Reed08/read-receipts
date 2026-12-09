import { describe, expect, it } from 'vitest'
import { availableSlides, enoughToWrap, highlightSlides, mainShow } from '../slides/registry'
import type { SlideDef, SlideInput } from '../slides/types'
import { demoStats } from '../stats/demo'
import { Player, type PlayerOptions, type PlayerState } from './player'
import type { SfxCue } from './timeline'

/** A fake slide: records seeks, has cues at `firstCue` (0.5) and 3, and optionally a gate at [2, 3]. */
function fakeSlide(id: string, withGate = false, firstCue = 0.5): SlideDef & { seeks: number[]; ambients: number[] } {
  const seeks: number[] = []
  const ambients: number[] = []
  return {
    id,
    title: id,
    section: 'main',
    isAvailable: () => true,
    duration: 5,
    altText: () => id,
    seeks,
    ambients,
    build: () => {
      let open = withGate
      return {
        duration: 5,
        seek: (t, ambient = t) => {
          seeks.push(t)
          ambients.push(ambient)
        },
        sfx: [
          { at: firstCue, sound: 'tick' },
          { at: 3, sound: 'pop' },
        ],
        gate: withGate
          ? { opensAt: 1.5, loopStart: 2, loopEnd: 3, prompt: 'Pick', choices: ['a', 'b'], isOpen: () => open }
          : undefined,
        onInput: (e: SlideInput) => {
          if (!open) return false
          if (e.type === 'choose' && e.index > 1) return false
          if (e.type === 'tap' && e.y > 100) return false
          open = false
          return true
        },
        destroy: () => {},
      }
    },
  }
}

function setup(slides: SlideDef[], extra: Partial<PlayerOptions> = {}) {
  const cues: SfxCue[] = []
  const starts: number[] = []
  let state: PlayerState | null = null
  const player = new Player(null, {
    stats: demoStats(),
    slides,
    reducedMotion: false,
    ...extra,
    onState: (s) => (state = s),
    onCue: (c) => cues.push(c),
    onSlideStart: (i) => starts.push(i),
  })
  player.load(0)
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / 0.05); i++) player.tick(0.05)
  }
  return { player, cues, starts, run, state: () => state! }
}

describe('Player', () => {
  it('plays through slides and fires cues once each', () => {
    const { cues, run, state } = setup([fakeSlide('a'), fakeSlide('b')])
    run(4)
    expect(cues.map((c) => c.sound)).toEqual(['tick', 'pop'])
    run(1.5)
    expect(state().index).toBe(1)
    expect(state().t).toBeLessThan(1)
    run(10)
    expect(state().ended).toBe(true)
    expect(state().t).toBe(5)
    expect(cues.map((c) => c.sound)).toEqual(['tick', 'pop', 'tick', 'pop'])
  })

  it('reports every slide start, including restarts', () => {
    const { player, starts, run } = setup([fakeSlide('a'), fakeSlide('b')])
    run(5.5) // a → b
    run(2)
    player.prev() // > 1.5 s in: restart b
    expect(starts).toEqual([0, 1, 1])
  })

  it('reports a slide’s state before firing its t = 0 cues', () => {
    // The live audio is silent until the state says the show is playing (and
    // after it ended), so a cue fired before that state would be dropped.
    const log: string[] = []
    const player = new Player(null, {
      stats: demoStats(),
      slides: [fakeSlide('a', false, 0), fakeSlide('b', false, 0)],
      reducedMotion: false,
      onState: (s) => log.push(`state ${s.index}${s.ended ? ' ended' : ''}`),
      onCue: (c) => log.push(`cue ${c.sound}`),
    })
    player.load(0)
    expect(log.slice(0, 2)).toEqual(['state 0', 'cue tick'])
    for (let i = 0; i < 300; i++) player.tick(0.05) // to the end
    expect(log.at(-1)).toBe('state 1 ended')
    log.length = 0
    player.prev() // ← on an ended show restarts the last slide
    expect(log.slice(0, 2)).toEqual(['state 1', 'cue tick'])
  })

  it('caps a long frame so a slide is never skipped', () => {
    const { player, state } = setup([fakeSlide('a'), fakeSlide('b')])
    player.tick(30)
    expect(state().index).toBe(0)
    expect(state().t).toBeCloseTo(0.1)
  })

  it('loops inside an open gate until it is answered, then carries on', () => {
    const { player, cues, run, state } = setup([fakeSlide('g', true)])
    run(1)
    expect(state().gate).toBeNull() // choices not on screen yet
    run(6)
    expect(state().gate?.choices).toEqual(['a', 'b'])
    expect(state().t).toBeGreaterThanOrEqual(2)
    expect(state().t).toBeLessThan(3)
    expect(cues.map((c) => c.sound)).toEqual(['tick']) // the cue at 3 hasn't played
    player.choose(5) // not a valid choice
    expect(state().gate).not.toBeNull()
    player.choose(0)
    expect(state().t).toBe(3)
    expect(state().gate).toBeNull()
    expect(cues.map((c) => c.sound)).toEqual(['tick', 'pop'])
    run(1)
    expect(state().t).toBeCloseTo(4)
  })

  it('keeps the ambient clock running while the gate loops t', () => {
    const slide = fakeSlide('g', true)
    const { player, run } = setup([slide])
    run(8) // well past loopEnd: t has wrapped several times
    expect(Math.min(...slide.seeks.slice(-40))).toBeLessThan(2.2) // t wrapped back
    const amb = slide.ambients
    for (let i = 1; i < amb.length; i++) expect(amb[i]).toBeGreaterThanOrEqual(amb[i - 1])
    expect(amb.at(-1)).toBeCloseTo(8)
    player.choose(0) // t jumps to loopEnd; ambient carries on
    expect(slide.seeks.at(-1)).toBe(3)
    expect(slide.ambients.at(-1)).toBeCloseTo(8)
  })

  it('routes taps: gate choices first, right side skips the guess, left goes back', () => {
    const { player, run, state } = setup([fakeSlide('x'), fakeSlide('g', true)])
    player.load(1)
    run(2.5)
    player.tap(900, 1000) // right side, not a choice: skip the guess
    expect(state().index).toBe(1)
    expect(state().t).toBe(3)

    player.load(1)
    run(2.5)
    player.tap(100, 1000) // left third, not a choice: back (the slide is > 1.5 s in: restarts it)
    expect(state().index).toBe(1)
    expect(state().t).toBe(0)

    player.load(1)
    run(2.5)
    player.tap(500, 50) // a choice
    expect(state().t).toBe(3)

    player.tap(900, 1000) // gate closed: next (last slide → ended)
    expect(state().ended).toBe(true)

    player.load(1)
    player.tap(100, 1000) // left third, early in the slide: previous slide
    expect(state().index).toBe(0)
  })

  it('ignores choices before the gate opens', () => {
    const { player, state } = setup([fakeSlide('g', true)])
    player.choose(0)
    player.tick(0.05)
    expect(state().t).toBeCloseTo(0.05)
    expect(player.current?.gate?.isOpen()).toBe(true)
  })

  it('pauses while held or paused', () => {
    const { player, run, state } = setup([fakeSlide('a')])
    player.setHeld(true)
    run(1)
    expect(state().t).toBe(0)
    expect(state().paused).toBe(true)
    player.setHeld(false)
    player.togglePaused()
    run(1)
    expect(state().t).toBe(0)
    player.togglePaused()
    run(1)
    expect(state().t).toBeCloseTo(1)
  })

  describe('bonus round', () => {
    const bonus = (id: string): SlideDef => ({ ...fakeSlide(id), section: 'bonus' })
    const show = () => setup([fakeSlide('a'), fakeSlide('b'), bonus('x'), bonus('y')])

    it('stops after the last main slide and asks', () => {
      const { run, state } = show()
      run(5.5)
      expect(state().index).toBe(1)
      run(10)
      expect(state()).toMatchObject({ index: 1, ended: true, bonusPrompt: true })
    })

    it('ignores taps and next while asking; only "yes" goes on', () => {
      const { player, run, state } = show()
      run(15)
      player.tap(900, 1000)
      player.next()
      expect(state()).toMatchObject({ index: 1, bonusPrompt: true })
      player.enterBonus()
      expect(state()).toMatchObject({ index: 2, ended: false, bonusPrompt: false })
      run(10)
      expect(state().index).toBe(3) // the bonus slides play on to the end
      run(10)
      expect(state()).toMatchObject({ index: 3, ended: true, bonusPrompt: false })
    })

    it('asks when stepping forward too, and ← from the prompt restarts the slide', () => {
      const { player, state } = show()
      player.next()
      player.next()
      expect(state()).toMatchObject({ index: 1, bonusPrompt: true })
      player.prev()
      expect(state()).toMatchObject({ index: 1, ended: false, bonusPrompt: false })
    })

    it('shows progress for the current section only', () => {
      const { player, state } = show()
      expect(state().section).toEqual({ start: 0, count: 2 })
      player.load(2)
      expect(state().section).toEqual({ start: 2, count: 2 })
    })

    it('does nothing special without a bonus round', () => {
      const { run, state, player } = setup([fakeSlide('a')])
      run(10)
      expect(state()).toMatchObject({ ended: true, bonusPrompt: false })
      player.enterBonus()
      expect(state().index).toBe(0)
    })
  })

  it('freezes on a given time', () => {
    const slide = fakeSlide('a')
    const { player, state } = setup([slide])
    player.freeze(2.5)
    player.tick(0.5)
    expect(state().t).toBe(2.5)
    expect(slide.seeks.at(-1)).toBe(2.5)
  })
})

describe('registry', () => {
  it('gates the show on having enough messages', () => {
    const s = demoStats()
    expect(enoughToWrap(s)).toBe(true)
    expect(enoughToWrap({ ...s, totals: { ...s.totals, sent: 90, received: 109 } })).toBe(false)
    expect(enoughToWrap({ ...s, totals: { ...s.totals, sent: 90, received: 110 } })).toBe(true)
  })

  it('lists available slides only', () => {
    const s = demoStats()
    expect(availableSlides(mainShow, s).map((d) => d.id)).toContain('top-5')
    expect(availableSlides(mainShow, { ...s, topPeople: null }).map((d) => d.id)).not.toContain('top-5')
  })

  it('drops text slides unless text is on', () => {
    const textSlide = { ...fakeSlide('words'), needsText: true }
    const s = demoStats()
    expect(availableSlides([textSlide], { ...s, meta: { ...s.meta, includeText: false } })).toEqual([])
    expect(availableSlides([textSlide], { ...s, meta: { ...s.meta, includeText: true } })).toHaveLength(1)
  })

  it('has unique ids and puts Top 5 in the highlight video', () => {
    const ids = mainShow.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(highlightSlides(demoStats()).map((d) => d.id)).toContain('top-5')
  })
})
