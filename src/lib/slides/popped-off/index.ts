import { fmt, fmtDate } from '../../look/text'
import { shortName } from '../../stats/privacy'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildPoppedOff, LENGTH, ratio } from './scene'

function altText(s: WrappedStats): string {
  const b = s.busiestDay
  if (!b) return ''
  const who = b.topPersonId === null ? undefined : s.people.find((p) => p.id === b.topPersonId)
  return `The day it popped off. Your busiest day was ${fmtDate(b.date)}, with ${fmt(b.count)} messages: ${ratio(b)} times a normal day${who ? `, mostly with ${shortName(who)}` : ''}.`
}

export const poppedOff: SlideDef = {
  id: 'popped-off',
  title: 'The day it popped off',
  section: 'main',
  highlight: true,
  isAvailable: (s) => s.busiestDay !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildPoppedOff,
}
