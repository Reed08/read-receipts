import { plural } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildRace, LENGTH, raceSeries } from './scene'

function altText(s: WrappedStats): string {
  if (!s.monthlyRace) return ''
  const { ids, series, n } = raceSeries(s.monthlyRace)
  const top = ids.slice(0, 3).map((id, i) => `${nameOf(s, id)}, ${plural(series[i][n], 'message')}`)
  return `Race to the top, month by month. The year ends with ${top.join('; then ')}.`
}

export const race: SlideDef = {
  id: 'race',
  title: 'Race to the top',
  section: 'bonus',
  isAvailable: (s) => s.monthlyRace !== null && s.monthlyRace.months.length >= 3 && s.monthlyRace.months.every((m) => m.length > 0),
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildRace,
}
