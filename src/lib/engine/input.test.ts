import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ENTER_CONTROLS, keyAction, Presses, SPACE_CONTROLS, type KeyLike, type PointerLike } from './input'

const press = (key: string, target: EventTarget | null = null, mods: Partial<KeyLike> = {}): KeyLike => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  target,
  ...mods,
})

/** Stands in for a DOM element: `matches` checks the selector list for `tag`. */
const element = (tag: string) =>
  ({ matches: (sel: string) => sel.split(', ').includes(tag) }) as unknown as EventTarget

describe('keyAction', () => {
  it('maps the show keys', () => {
    expect(keyAction(press('ArrowRight'))).toEqual({ type: 'next' })
    expect(keyAction(press(' '))).toEqual({ type: 'next' })
    expect(keyAction(press('ArrowLeft'))).toEqual({ type: 'prev' })
    expect(keyAction(press('p'))).toEqual({ type: 'pause' })
    expect(keyAction(press('k'))).toEqual({ type: 'pause' })
    expect(keyAction(press('m'))).toEqual({ type: 'mute' })
    expect(keyAction(press('2'))).toEqual({ type: 'choose', index: 1 })
    expect(keyAction(press('x'))).toBeNull()
  })

  it('leaves Space and Enter to a focused button (screen-reader guess buttons)', () => {
    expect(keyAction(press(' ', element('button')))).toBeNull()
    expect(keyAction(press('Enter', element('button')))).toBeNull()
    expect(keyAction(press(' ', element('div')))).toEqual({ type: 'next' })
    // Arrows still navigate from a focused button.
    expect(keyAction(press('ArrowRight', element('button')))).toEqual({ type: 'next' })
  })

  it('lets links take Enter but not Space, and ignores plain tab stops', () => {
    expect(keyAction(press('Enter', element('a[href]')))).toBeNull()
    expect(keyAction(press(' ', element('a[href]')))).toEqual({ type: 'next' })
    expect(SPACE_CONTROLS).not.toContain('tabindex')
    expect(ENTER_CONTROLS).not.toContain('tabindex')
    for (const sel of ['summary', '[role="button"]', '[contenteditable]:not([contenteditable="false"])']) {
      expect(SPACE_CONTROLS.split(', ')).toContain(sel)
    }
  })

  it('always allows Escape, and ignores shortcuts with modifiers', () => {
    expect(keyAction(press('Escape', element('button')))).toEqual({ type: 'exit' })
    expect(keyAction(press('ArrowRight', null, { metaKey: true }))).toBeNull()
    expect(keyAction(press('m', null, { ctrlKey: true }))).toBeNull()
  })
})

describe('Presses', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const ptr = (button = 0, pointerId = 1, isPrimary = true): PointerLike => ({
    button,
    clientX: 10,
    clientY: 20,
    pointerId,
    isPrimary,
  })

  function setup() {
    const events: string[] = []
    const p = new Presses({
      holdMs: 200,
      onHold: (h) => events.push(h ? 'hold' : 'release'),
      onTap: () => events.push('tap'),
      setTimer: (fn, ms) => setTimeout(fn, ms) as unknown as number,
      clearTimer: (id) => clearTimeout(id),
    })
    return { p, events }
  }

  it('taps on a quick primary press', () => {
    const { p, events } = setup()
    p.down(ptr())
    vi.advanceTimersByTime(100)
    p.up(ptr())
    expect(events).toEqual(['tap'])
  })

  it('holds instead of tapping on a long press', () => {
    const { p, events } = setup()
    p.down(ptr())
    vi.advanceTimersByTime(250)
    p.up(ptr())
    expect(events).toEqual(['hold', 'release'])
  })

  it('ignores right and middle clicks entirely', () => {
    const { p, events } = setup()
    for (const b of [1, 2]) {
      p.down(ptr(b))
      p.up(ptr(b))
    }
    p.up(ptr(0)) // a release with no press on the canvas
    vi.advanceTimersByTime(500)
    expect(events).toEqual([])
  })

  it('follows only the first finger: a second one neither ends a hold nor taps', () => {
    const { p, events } = setup()
    p.down(ptr(0, 1)) // finger A holds
    vi.advanceTimersByTime(250)
    p.down(ptr(0, 2, false)) // finger B touches while A is down: not primary
    p.up(ptr(0, 2, false))
    p.cancel({ pointerId: 2 })
    expect(events).toEqual(['hold'])
    p.up(ptr(0, 1)) // finger A lifts: the hold ends, no tap
    expect(events).toEqual(['hold', 'release'])
    p.down(ptr(0, 2)) // a fresh press with another finger works again
    p.up(ptr(0, 2))
    expect(events).toEqual(['hold', 'release', 'tap'])
  })

  it('recovers when a release was missed (the same pointer presses again)', () => {
    const { p, events } = setup()
    p.down(ptr(0, 1)) // its pointerup never arrives
    p.down(ptr(0, 1))
    p.up(ptr(0, 1))
    expect(events).toEqual(['tap'])
  })

  it('recovers when a touch hold was lost: the next touch (new id, primary) starts over', () => {
    const { p, events } = setup()
    p.down(ptr(0, 7)) // finger holds…
    vi.advanceTimersByTime(250)
    // …and the system takes the touch: no pointerup or pointercancel arrives.
    p.down(ptr(0, 8)) // the next touch has a new id and is primary
    expect(events).toEqual(['hold', 'release']) // the stuck hold is released
    p.up(ptr(0, 8))
    expect(events).toEqual(['hold', 'release', 'tap'])
  })

  it('cancels without a tap when the pointer leaves', () => {
    const { p, events } = setup()
    p.down(ptr())
    vi.advanceTimersByTime(250)
    p.cancel()
    p.up(ptr())
    expect(events).toEqual(['hold', 'release'])
  })
})
