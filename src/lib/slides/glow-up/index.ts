import type { WrappedStats } from '../../stats/types'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildGlowUp, LENGTH, perMonth } from './scene'

function altText(s: WrappedStats): string {
  const g = s.glowUp
  if (!g) return ''
  return `Glow up. ${nameOf(s, g.personId)} is your new favorite: from ${perMonth(g.before)} to ${perMonth(g.after)}.`
}

export const glowUp: SlideDef = {
  id: 'glow-up',
  title: 'Glow up',
  section: 'main',
  isAvailable: (s) => s.glowUp !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildGlowUp,
}
