import { fmt } from '../../look/text'
import { shortName } from '../../stats/privacy'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { beats } from './beats'
import { buildTop5 } from './scene'

function altText(s: WrappedStats): string {
  const top = s.topPeople
  if (!top) return ''
  const byId = new Map(s.people.map((p) => [p.id, p]))
  const name = (id: number) => {
    const p = byId.get(id)
    return p ? shortName(p) : 'Someone'
  }
  // Count down like the slide, so #1 is still the last thing announced.
  const lines = top.ranked
    .map((r, i) => `Number ${i + 1}: ${name(r.personId)}, ${fmt(r.total)} messages.`)
    .reverse()
  return `Your top ${top.ranked.length} people. ${lines.join(' ')}`
}

export const top5: SlideDef = {
  id: 'top-5',
  title: 'Your Top 5',
  section: 'main',
  highlight: true,
  interactive: true,
  isAvailable: (s) => s.topPeople !== null,
  duration: beats('live', 4).end,
  videoDuration: beats('video', 4).end,
  // Shorter for a Top 3: one countdown row per person before #1.
  videoLength: (s) => beats('video', (s.topPeople?.ranked.length ?? 5) - 1).end,
  altText,
  build: buildTop5,
}
