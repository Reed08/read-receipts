/** What can take focus. A disabled button matches `button` but ignores `focus()`. */
export const FOCUSABLE = 'button:not(:disabled), a[href]'

/** The card that just appeared takes focus, so the keyboard carries on. */
export function focusFirst(node: Pick<HTMLElement, 'querySelector'>): void {
  node.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true })
}
