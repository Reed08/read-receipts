import { describe, expect, it } from 'vitest'
import { isMac } from './platform'

const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15'
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36'

describe('isMac', () => {
  it('knows a Mac from a phone and a PC', () => {
    expect(isMac(mac, 0)).toBe(true)
    expect(isMac(iphone, 5)).toBe(false)
    expect(isMac(windows, 0)).toBe(false)
  })

  it('is not fooled by an iPad calling itself a Mac', () => {
    expect(isMac(mac, 5)).toBe(false)
  })
})
