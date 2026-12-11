import { describe, expect, it } from 'vitest'
import { palette, themes } from '../../src/lib/look/tokens'
import { hasIphoneBackup, isSigned, releaseFrom } from './config'
import { megabytes, renderHtml } from './html'
import { hex, tokensCss } from './tokens-css'

describe('renderHtml', () => {
  const page = 'a<!--@if released-->B<!--@else-->C<!--@end-->d<!--@if !signed-->E<!--@end-->{{version}}'

  it('picks the branch for each flag', () => {
    expect(renderHtml(page, { released: true, signed: false }, { version: '1' })).toBe('aBdE1')
    expect(renderHtml(page, { released: false, signed: true }, { version: '' })).toBe('aCd')
  })

  it('fails the build on unknown names and unbalanced or nested blocks', () => {
    expect(() => renderHtml('<!--@if nope-->x<!--@end-->', {}, {})).toThrow('nope')
    expect(() => renderHtml('{{nope}}', {}, {})).toThrow('nope')
    expect(() => renderHtml('<!--@if a-->x', { a: true }, {})).toThrow('Unbalanced')
    expect(() => renderHtml('x<!--@end-->', {}, {})).toThrow('Unbalanced')
    expect(() => renderHtml('<!--@if a--><!--@if a-->x<!--@end--><!--@end-->', { a: true }, {})).toThrow('Nested')
  })
})

describe('releaseFrom', () => {
  it('is "coming soon" when nothing is set', () => {
    expect(releaseFrom({})).toBeNull()
    expect(releaseFrom({ SITE_VERSION: '', SITE_DMG_BYTES: '' })).toBeNull()
  })

  it('reads a tag and a size', () => {
    expect(releaseFrom({ SITE_VERSION: 'v0.1.0', SITE_DMG_BYTES: '7340000' })).toEqual({ version: '0.1.0', bytes: 7340000 })
    expect(megabytes(7_340_000)).toBe('7 MB')
  })

  it('refuses half or odd data instead of showing a broken button', () => {
    expect(() => releaseFrom({ SITE_VERSION: 'v0.1.0' })).toThrow()
    expect(() => releaseFrom({ SITE_DMG_BYTES: '10' })).toThrow()
    expect(() => releaseFrom({ SITE_VERSION: 'v0.1.0-rc.1', SITE_DMG_BYTES: '10' })).toThrow()
  })
})

describe('hasIphoneBackup', () => {
  const at = (version: string) => hasIphoneBackup({ version, bytes: 1 })

  it('waits for the first release that has it', () => {
    expect(hasIphoneBackup(null)).toBe(false)
    expect(at('0.1.0')).toBe(false)
    expect(at('0.1.9')).toBe(false)
    expect(at('0.2.0')).toBe(true)
    expect(at('0.10.0')).toBe(true)
    expect(at('1.0.0')).toBe(true)
  })
})

describe('isSigned', () => {
  const at = (version: string) => isSigned({ version, bytes: 1 })

  it('keeps the "Open Anyway" step until a signed release is the download', () => {
    expect(isSigned(null)).toBe(false)
    expect(at('0.1.0')).toBe(false)
    expect(at('0.1.9')).toBe(false)
    expect(at('0.2.0')).toBe(true)
    expect(at('0.10.0')).toBe(true)
    expect(at('1.0.0')).toBe(true)
  })
})

describe('tokensCss', () => {
  const css = tokensCss()

  it('carries the palette and every slide theme from the app', () => {
    expect(css).toContain(`--c-cream: ${hex(palette.cream)};`)
    expect(css).toContain('.theme-cold-open {')
    expect(css).toContain(`--bg-top: ${hex(themes.yearInTexts.bg[0])};`)
    expect(css.match(/^\.theme-/gm)).toHaveLength(Object.keys(themes).length)
  })

  it('pads dark colours to six digits', () => {
    expect(hex(0x04061a)).toBe('#04061a')
  })
})
