import { fmt } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildLaughReport, LAUGH_LABELS, laughRows, LENGTH, textLaughs } from './scene'

const SPOKEN = { crying: 'the crying-laughing emoji', skull: 'the skull emoji' } as const

function altText(s: WrappedStats): string {
  const l = s.laughs
  if (!l) return ''
  const say = (k: keyof typeof LAUGH_LABELS) => (k === 'crying' || k === 'skull' ? SPOKEN[k] : LAUGH_LABELS[k])
  const rows = laughRows(l).map((r) => `${say(r.kind)}, ${fmt(r.count)}.`)
  return `The laugh report. ${rows.join(' ')} ${say(l.winner)} wins. ${fmt(textLaughs(l))} laughs in text in all.`
}

export const laughReport: SlideDef = {
  id: 'laugh-report',
  title: 'The laugh report',
  section: 'main',
  isAvailable: (s) => s.laughs !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildLaughReport,
}
