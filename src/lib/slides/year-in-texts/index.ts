import { daysInRange, fmt } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildYearInTexts, LENGTH, peopleLine, perDayLine } from './scene'

function altText(s: WrappedStats): string {
  const { sent, received, people, activeDays } = s.totals
  const total = sent + received
  const days = daysInRange(s.meta.rangeStart, s.meta.rangeEnd)
  return `Your year in texts. ${fmt(total)} messages: you sent ${fmt(sent)} and received ${fmt(received)}. ${perDayLine(total / days)} ${peopleLine(people, activeDays, days)}`
}

export const yearInTexts: SlideDef = {
  id: 'year-in-texts',
  title: 'Your year in texts',
  section: 'main',
  highlight: true,
  isAvailable: () => true,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildYearInTexts,
}
