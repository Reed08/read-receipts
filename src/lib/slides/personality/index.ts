import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { archetypes } from './archetypes'
import { buildPersonality, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const p = s.personality
  const a = archetypes[p.primary]
  const traits = p.traits.map((id) => archetypes[id].name)
  return [
    `Your texting personality: ${a.name}. ${a.tagline} ${a.evidence(p.evidence, s)}`,
    traits.length ? `Also: ${traits.join(' and ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export const personality: SlideDef = {
  id: 'personality',
  title: 'Your texting personality',
  section: 'main',
  highlight: true,
  isAvailable: () => true,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildPersonality,
}
