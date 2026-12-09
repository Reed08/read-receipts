// "You texted N people": the Year in Texts closing line and the Summary tile.

import { describe, expect, it } from 'vitest'
import { demoStats } from '../stats/demo'
import type { WrappedStats } from '../stats/types'
import { summary } from './summary'
import { summaryTiles } from './summary/scene'
import { yearInTexts } from './year-in-texts'
import { peopleLine } from './year-in-texts/scene'

const labels = (s: WrappedStats) => summaryTiles(s).map((t) => t.label)

describe('Year in Texts closing line', () => {
  it('carries the people count', () => {
    expect(peopleLine(87, 312, 365)).toBe('With 87 people, on 312 different days.')
    expect(peopleLine(1284, 312, 365)).toBe('With 1,284 people, on 312 different days.')
  })

  it('keeps "every single day" when it applies', () => {
    expect(peopleLine(87, 365, 365)).toBe('With 87 people, every single day.')
  })

  it('uses the singular for one person', () => {
    expect(peopleLine(1, 312, 365)).toBe('With 1 person, on 312 different days.')
  })

  it('leaves people out when there is nobody to count', () => {
    expect(peopleLine(0, 312, 365)).toBe('You texted on 312 different days.')
  })

  it('is read out in the alt text', () => {
    const s = demoStats()
    expect(yearInTexts.altText(s)).toContain(`With ${s.totals.people} people, every single day.`)
  })
})

describe('Summary card People tile', () => {
  it('comes third, ahead of the optional tiles', () => {
    expect(labels(demoStats())).toEqual(['Messages', 'Words typed', 'People', 'Your #1', 'Busiest day', 'Top emoji'])
  })

  it('lets the later tiles in, in order, when earlier sections are missing', () => {
    const s = { ...demoStats(), topPeople: null, busiestDay: null }
    expect(labels(s)).toEqual(['Messages', 'Words typed', 'People', 'Top emoji', 'Longest streak', 'Days texting'])
  })

  it('is left off when there is nobody to count', () => {
    const s = demoStats()
    s.totals.people = 0
    expect(labels(s)).toEqual(['Messages', 'Words typed', 'Your #1', 'Busiest day', 'Top emoji', 'Longest streak'])
    expect(summary.altText(s)).not.toContain('People:')
  })

  it('is read out in the alt text', () => {
    const s = demoStats()
    expect(summary.altText(s)).toContain(`People: ${s.totals.people}.`)
  })
})
