import { fmtDuration } from '../../look/text'
import { shortName } from '../../stats/privacy'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildSpeedDemon, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const rs = s.replySpeed
  if (!rs) return ''
  const name = (id: number) => {
    const p = s.people.find((x) => x.id === id)
    return p ? shortName(p) : 'Someone'
  }
  return [
    `Reply speed. ${name(rs.fastest.personId)} replies fastest, in about ${fmtDuration(rs.fastest.medianSec)}.`,
    `${name(rs.slowest.personId)} is playing it cool, at about ${fmtDuration(rs.slowest.medianSec)}.`,
    rs.myMedianSec !== null ? `Your own typical reply: ${fmtDuration(rs.myMedianSec)}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export const speedDemon: SlideDef = {
  id: 'speed-demon',
  title: 'Speed demon vs. playing it cool',
  section: 'main',
  isAvailable: (s) => s.replySpeed !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildSpeedDemon,
}
