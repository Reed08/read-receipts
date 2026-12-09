import { fmtDate, plural } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildStreak, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const st = s.streak
  if (!st) return ''
  return `Longest streak. You and ${nameOf(s, st.personId)} texted both ways for ${plural(st.days, 'day')} in a row, from ${fmtDate(st.start)} to ${fmtDate(st.end)}.`
}

export const streak: SlideDef = {
  id: 'streak',
  title: 'Longest streak',
  section: 'bonus',
  isAvailable: (s) => s.streak !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildStreak,
}
