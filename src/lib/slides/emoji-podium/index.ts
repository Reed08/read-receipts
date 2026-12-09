import { fmt } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildEmojiPodium, LENGTH } from './scene'

function altText(s: WrappedStats): string {
  const e = s.emoji
  if (!e) return ''
  // Count down like the slide, so #1 is announced last.
  const lines = e.top.map((x, i) => `Number ${i + 1}: ${x.emoji}, used ${fmt(x.count)} times.`).reverse()
  return `Your most-used emoji. ${lines.join(' ')} ${fmt(e.total)} emoji sent, ${fmt(e.distinct)} different ones.`
}

export const emojiPodium: SlideDef = {
  id: 'emoji-podium',
  title: 'The emoji podium',
  section: 'main',
  highlight: true,
  isAvailable: (s) => s.emoji !== null && s.emoji.top.length >= 3,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildEmojiPodium,
}
