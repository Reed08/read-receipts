// Live-show input, kept out of the Svelte component so it can be tested:
// which key does what, and telling taps from holds.

export type KeyAction =
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'exit' }
  | { type: 'pause' }
  | { type: 'mute' }
  | { type: 'choose'; index: number }

export interface KeyLike {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  target: EventTarget | null
}

/** Focused controls that act on Space: buttons, form fields, editable text, ARIA widgets. */
export const SPACE_CONTROLS = [
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
].join(', ')

/** Enter also follows links. */
export const ENTER_CONTROLS = `${SPACE_CONTROLS}, a[href], [role="link"]`

/**
 * Does the focused element itself handle this key? Checked with `matches`,
 * not `closest`: a focusable wrapper (a frame or dialog with tabindex) must
 * not swallow Space for the show.
 */
function handlesOwnKey(target: EventTarget | null, key: string): boolean {
  const el = target as Element | null
  if (typeof el?.matches !== 'function') return false
  return el.matches(key === ' ' ? SPACE_CONTROLS : ENTER_CONTROLS)
}

/** What a key press means in the show, or null to leave it alone. */
export function keyAction(e: KeyLike): KeyAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null
  // Always available, even if the show failed to start.
  if (e.key === 'Escape') return { type: 'exit' }
  // Space and Enter activate a focused button (e.g. a screen-reader guess
  // button); turning them into "next" would skip the guess instead.
  if ((e.key === ' ' || e.key === 'Enter') && handlesOwnKey(e.target, e.key)) return null
  if (e.key === 'ArrowRight' || e.key === ' ') return { type: 'next' }
  if (e.key === 'ArrowLeft') return { type: 'prev' }
  if (e.key === 'p' || e.key === 'k') return { type: 'pause' }
  if (e.key === 'm') return { type: 'mute' }
  if (/^[1-9]$/.test(e.key)) return { type: 'choose', index: Number(e.key) - 1 }
  return null
}

export interface PressOptions {
  /** A press longer than this pauses (hold) instead of tapping. */
  holdMs: number
  onHold(held: boolean): void
  onTap(e: PointerLike): void
  setTimer?: (fn: () => void, ms: number) => number
  clearTimer?: (id: number) => void
}

export interface PointerLike {
  button: number
  clientX: number
  clientY: number
  pointerId: number
  /** False for a second finger while another touch is down. */
  isPrimary: boolean
}

/**
 * Tap vs hold for the primary button. A release only counts if a primary
 * press started on the canvas, so right/middle clicks never navigate. Only
 * the first pointer down is followed: a second finger (not `isPrimary`) can't
 * end a hold or turn its release into a tap. A new primary pointer means the
 * old press's release was lost (touches get new ids), so it starts over.
 */
export class Presses {
  private pressed = false
  private pointerId = -1
  private holding = false
  private timer = 0
  private setTimer: (fn: () => void, ms: number) => number
  private clearTimer: (id: number) => void

  constructor(private o: PressOptions) {
    this.setTimer = o.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms))
    this.clearTimer = o.clearTimer ?? ((id) => window.clearTimeout(id))
  }

  down(e: PointerLike): void {
    if (e.button !== 0) return
    if (this.pressed && e.pointerId !== this.pointerId && !e.isPrimary) return // a second finger
    // Otherwise any earlier press's release was missed: start over.
    this.cancel()
    this.pressed = true
    this.pointerId = e.pointerId
    this.timer = this.setTimer(() => {
      this.holding = true
      this.o.onHold(true)
    }, this.o.holdMs)
  }

  up(e: PointerLike): void {
    if (e.button !== 0 || !this.pressed || e.pointerId !== this.pointerId) return
    const wasHolding = this.holding
    this.cancel()
    if (!wasHolding) this.o.onTap(e)
  }

  /**
   * The followed pointer left or was cancelled (or, with no argument, the
   * screen is going away): end any hold, no tap.
   */
  cancel(e?: Pick<PointerLike, 'pointerId'>): void {
    if (e && e.pointerId !== this.pointerId) return
    this.clearTimer(this.timer)
    if (this.holding) this.o.onHold(false)
    this.holding = false
    this.pressed = false
  }
}
