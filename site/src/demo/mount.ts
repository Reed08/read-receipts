/**
 * Swap the page's fallback card for the demo. The card is removed only once
 * mounting has worked, so a browser that can't run the demo still sees it.
 */
export function replaceFallback(target: HTMLElement, mountInto: (host: HTMLElement) => void): void {
  const fallback = Array.from(target.childNodes)
  const host = target.ownerDocument.createElement('div')
  target.append(host)
  try {
    mountInto(host)
  } catch (error) {
    host.remove()
    throw error
  }
  for (const node of fallback) node.remove()
}
