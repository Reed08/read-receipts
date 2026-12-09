import type { WrappedStats } from '../../stats/types'
import { plural } from '../../look/text'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildCarrying, LENGTH, verdict } from './scene'

function altText(s: WrappedStats): string {
  const c = s.carrying
  if (!c) return ''
  return [
    `Carrying the convo. You start ${Math.round(c.startedPct)}% of your conversations. ${verdict(c.startedPct)}`,
    c.chaseYou !== null ? `${nameOf(s, c.chaseYou)} texts you first the most.` : '',
    c.youChase !== null ? `You go first the most with ${nameOf(s, c.youChase)}.` : '',
    `${plural(c.doubleTexts, 'double text')}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

export const carrying: SlideDef = {
  id: 'carrying',
  title: 'Carrying the convo',
  section: 'main',
  isAvailable: (s) => s.carrying !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildCarrying,
}
