import { fmt } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import { nameOf, pct } from '../alt'
import type { SlideDef } from '../types'
import { buildToughCrowd, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const r = s.reactions
  if (!r) return ''
  return [
    'Tough crowd.',
    `${nameOf(s, r.mostReactive.personId)} is your biggest fan, reacting to ${pct(r.mostReactive.rate)} of your messages.`,
    `${nameOf(s, r.toughCrowd.personId)} is the hardest to impress, reacting to ${pct(r.toughCrowd.rate)}.`,
    `${fmt(r.received)} tapbacks on your messages, and you gave ${fmt(r.given)}.`,
  ].join(' ')
}

export const toughCrowd: SlideDef = {
  id: 'tough-crowd',
  title: 'Tough crowd',
  section: 'main',
  isAvailable: (s) => s.reactions !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildToughCrowd,
}
