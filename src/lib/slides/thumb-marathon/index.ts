import { fmt } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { booksLine, buildThumbMarathon, LENGTH, thumbTime } from './scene'

function altText(s: WrappedStats): string {
  const t = s.typing
  if (!t) return ''
  return `Thumb marathon. You typed ${fmt(t.wordsSent)} words. ${booksLine(t.novels)} ${t.novelRef.title} by ${t.novelRef.author}. About ${thumbTime(t.typingMinutes)} of thumb time, estimated at 36 words a minute.`
}

export const thumbMarathon: SlideDef = {
  id: 'thumb-marathon',
  title: 'Thumb marathon',
  section: 'main',
  highlight: true,
  isAvailable: (s) => s.typing !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildThumbMarathon,
}
