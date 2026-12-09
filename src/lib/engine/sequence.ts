// Laying slides end to end for the export: which slide, and what time within
// it, each video frame shows. Pure, so it's unit-tested.

import type { SfxCue } from './timeline'

export interface Segment {
  start: number
  duration: number
}

export interface Sequence {
  segments: Segment[]
  duration: number
  frames: number
}

export function sequence(durations: number[], fps: number): Sequence {
  let start = 0
  const segments = durations.map((duration) => {
    const s = { start, duration }
    start += duration
    return s
  })
  return { segments, duration: start, frames: Math.ceil(start * fps - 1e-9) }
}

/** The segment and local time for frame `i` (time i / fps). */
export function frameAt(seq: Sequence, i: number, fps: number): { index: number; t: number } {
  const time = i / fps
  for (let index = seq.segments.length - 1; index >= 0; index--) {
    const s = seq.segments[index]
    if (time >= s.start) return { index, t: Math.min(time - s.start, s.duration) }
  }
  return { index: 0, t: 0 }
}

/** Every slide's cues, shifted to video time. */
export function sequenceCues(seq: Sequence, cues: SfxCue[][]): SfxCue[] {
  return cues
    .flatMap((list, i) =>
      list.filter((c) => c.at < seq.segments[i].duration).map((c) => ({ ...c, at: c.at + seq.segments[i].start })),
    )
    .sort((a, b) => a.at - b.at)
}
