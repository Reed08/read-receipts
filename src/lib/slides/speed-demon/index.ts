import { fmtDuration } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildSpeedDemon, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const rs = s.replySpeed
  if (!rs) return ''
  return [
    `Reply speed. ${nameOf(s, rs.fastest.personId)} replies fastest, in about ${fmtDuration(rs.fastest.medianSec)}.`,
    `${nameOf(s, rs.slowest.personId)} is playing it cool, at about ${fmtDuration(rs.slowest.medianSec)}.`,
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
