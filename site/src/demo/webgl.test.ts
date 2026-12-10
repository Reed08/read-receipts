import { describe, expect, it } from 'vitest'
import { hasWebGL } from './webgl'

const canvas = (supported: string[]) => () =>
  ({ getContext: (id: string) => (supported.includes(id) ? {} : null) }) as unknown as HTMLCanvasElement

describe('hasWebGL', () => {
  it('accepts either version', () => {
    expect(hasWebGL(canvas(['webgl2']))).toBe(true)
    expect(hasWebGL(canvas(['webgl']))).toBe(true)
  })

  it('says no when there is none, or asking throws', () => {
    expect(hasWebGL(canvas([]))).toBe(false)
    expect(
      hasWebGL(() => {
        throw new Error('blocked')
      }),
    ).toBe(false)
  })
})
