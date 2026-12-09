import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { archetypes } from '../personality/archetypes'
import { buildSummary, LENGTH, summaryTiles } from './scene'

function altText(s: WrappedStats): string {
  const tiles = summaryTiles(s).map((t) => `${t.label}: ${t.value}.`)
  return `Your summary card for ${s.meta.year}. ${tiles.join(' ')} Texting personality: ${archetypes[s.personality.primary].name}.`
}

export const summary: SlideDef = {
  id: 'summary',
  title: 'Summary card',
  section: 'main',
  highlight: true,
  isAvailable: () => true,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildSummary,
}
