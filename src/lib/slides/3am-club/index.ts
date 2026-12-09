import { fmt, fmtClock } from '../../look/text'
import { shortName } from '../../stats/privacy'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildLateNight, LENGTH, pctText } from './scene'

function altText(s: WrappedStats): string {
  const ln = s.lateNight
  if (!ln) return ''
  const who = ln.topPersonId === null ? undefined : s.people.find((p) => p.id === ln.topPersonId)
  return [
    `The 3 AM Club. ${fmt(ln.count)} messages between midnight and 5 AM, ${pctText(ln.pct)} of everything.`,
    who ? `Most of them with ${shortName(who)}.` : '',
    ln.latestLocalTime ? `Your latest night: ${fmtClock(ln.latestLocalTime)}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export const lateNight: SlideDef = {
  id: '3am-club',
  title: 'The 3 AM Club',
  section: 'main',
  highlight: true,
  isAvailable: (s) => s.lateNight !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildLateNight,
}
