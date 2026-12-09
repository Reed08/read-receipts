import { describe, expect, it } from 'vitest'
import { replaceFallback } from './mount'

/** A page element holding the fallback card. */
function page() {
  const children: { name: string; remove(): void }[] = []
  const element = (name: string) => ({
    name,
    remove() {
      children.splice(children.indexOf(this), 1)
    },
  })
  children.push(element('fallback'))
  const target = {
    get childNodes() {
      return children
    },
    ownerDocument: { createElement: () => element('demo') },
    append: (node: (typeof children)[number]) => children.push(node),
  } as unknown as HTMLElement
  return { target, names: () => children.map((c) => c.name) }
}

describe('replaceFallback', () => {
  it('replaces the card once the demo is up', () => {
    const { target, names } = page()
    replaceFallback(target, () => {})
    expect(names()).toEqual(['demo'])
  })

  it('leaves the card in place when the demo throws', () => {
    const { target, names } = page()
    expect(() =>
      replaceFallback(target, () => {
        throw new Error('structuredClone is not a function')
      }),
    ).toThrow('structuredClone')
    expect(names()).toEqual(['fallback'])
  })
})
