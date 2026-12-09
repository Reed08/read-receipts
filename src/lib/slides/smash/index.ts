import { plural } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildSmash, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const sm = s.smashes
  if (!sm || sm.length === 0) return ''
  const list = sm.slice(0, 5).map((x) => `${x.text}, ${plural(x.length, 'letter')}`)
  return `Keyboard smash hall of fame. Your finest: ${list.join('; ')}.`
}

export const smash: SlideDef = {
  id: 'smash',
  title: 'Keyboard smash hall of fame',
  section: 'bonus',
  needsText: true,
  isAvailable: (s) => s.smashes !== null && s.smashes.length >= 2,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildSmash,
}
