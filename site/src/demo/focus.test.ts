import { describe, expect, it } from 'vitest'
import { focusFirst } from './focus'

interface Control {
  name: string
  tag: 'a' | 'button'
  disabled?: boolean
}

/** A card that understands just enough of CSS selectors, and ignores focus on disabled buttons as browsers do. */
function focusedIn(controls: Control[]): string | null {
  let focused: string | null = null
  const matches = (c: Control, selector: string) => {
    const m = /^(a|button)(:not\(:disabled\))?(\[href\])?$/.exec(selector)
    if (!m) throw new Error(`selector not handled by this test: ${selector}`)
    return c.tag === m[1] && !(m[2] && c.disabled)
  }
  focusFirst({
    querySelector: ((selectors: string) => {
      const found = controls.find((c) => selectors.split(',').some((s) => matches(c, s.trim())))
      return found && { focus: () => (found.disabled ? undefined : (focused = found.name)) }
    }) as HTMLElement['querySelector'],
  })
  return focused
}

describe('focusFirst', () => {
  it('skips the disabled "coming soon" button on the end card', () => {
    expect(
      focusedIn([
        { name: 'coming soon', tag: 'button', disabled: true },
        { name: 'watch again', tag: 'button' },
      ]),
    ).toBe('watch again')
  })

  it('takes the first button or link otherwise', () => {
    expect(focusedIn([{ name: 'download', tag: 'a' }, { name: 'watch again', tag: 'button' }])).toBe('download')
  })
})
