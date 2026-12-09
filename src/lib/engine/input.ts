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

const INTERACTIVE = 'button, a[href], input, select, textarea, [contenteditable="true"]'

/** Is the event's target a control that handles its own keys (a focused button, a field)? */
function isInteractive(target: EventTarget | null): boolean {
  const el = target as Element | null
  return typeof el?.closest === 'function' && el.closest(INTERACTIVE) !== null
}

/** What a key press means in the show, or null to leave it alone. */
export function keyAction(e: KeyLike): KeyAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null
  // Always available, even if the show failed to start.
  if (e.key === 'Escape') return { type: 'exit' }
  // Space and Enter activate a focused button (e.g. a screen-reader guess
  // button); turning them into "next" would skip the guess instead.
  if ((e.key === ' ' || e.key === 'Enter') && isInteractive(e.target)) return null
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
}

/**
 * Tap vs hold for the primary button. A release only counts if a primary
 * press started on the canvas, so right/middle clicks never navigate.
 */
export class Presses {
  private pressed = false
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
    this.cancel()
    this.pressed = true
    this.timer = this.setTimer(() => {
      this.holding = true
      this.o.onHold(true)
    }, this.o.holdMs)
  }

  up(e: PointerLike): void {
    if (e.button !== 0 || !this.pressed) return
    const wasHolding = this.holding
    this.cancel()
    if (!wasHolding) this.o.onTap(e)
  }

  /** Pointer left or was cancelled: end any hold, no tap. */
  cancel(): void {
    this.clearTimer(this.timer)
    if (this.holding) this.o.onHold(false)
    this.holding = false
    this.pressed = false
  }
}
