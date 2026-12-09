import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildColdOpen, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const when = s.meta.isPartialYear ? `${s.meta.year} so far` : String(s.meta.year)
  return `${when}. You had a lot to say.`
}

export const coldOpen: SlideDef = {
  id: 'cold-open',
  title: 'Cold open',
  section: 'main',
  highlight: true,
  isAvailable: () => true,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildColdOpen,
}
