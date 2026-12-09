import { describe, expect, it } from 'vitest'
import { frameAt, sequence, sequenceCues } from './sequence'

describe('sequence', () => {
  it('lays slides end to end and counts frames', () => {
    const seq = sequence([2, 1.5], 30)
    expect(seq.segments).toEqual([
      { start: 0, duration: 2 },
      { start: 2, duration: 1.5 },
    ])
    expect(seq.duration).toBe(3.5)
    expect(seq.frames).toBe(105)
    expect(sequence([13.75], 30).frames).toBe(413) // a partial last frame still gets drawn
  })

  it('maps frames to a slide and local time', () => {
    const seq = sequence([2, 1.5], 30)
    expect(frameAt(seq, 0, 30)).toEqual({ index: 0, t: 0 })
    expect(frameAt(seq, 59, 30).index).toBe(0)
    expect(frameAt(seq, 60, 30)).toEqual({ index: 1, t: 0 })
    expect(frameAt(seq, 75, 30).t).toBeCloseTo(0.5)
    expect(frameAt(seq, 104, 30).index).toBe(1)
  })

  it('shifts cues to video time and drops ones past their slide', () => {
    const seq = sequence([2, 3], 30)
    const cues = sequenceCues(seq, [
      [
        { at: 1, sound: 'pop' },
        { at: 2.5, sound: 'tick' }, // past the slide's end
      ],
      [{ at: 0.5, sound: 'chime', gain: 0.5 }],
    ])
    expect(cues).toEqual([
      { at: 1, sound: 'pop' },
      { at: 2.5, sound: 'chime', gain: 0.5 },
    ])
  })
})
