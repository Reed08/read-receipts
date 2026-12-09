import { plural } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import type { SlideDef } from '../types'
import { buildSignature, LENGTH, timesMore } from './scene'

function altText(s: WrappedStats): string {
  const sp = s.signaturePhrase
  if (!sp) return ''
  return `Your signature phrase: “${sp.phrase}”. You said it ${plural(sp.count, 'time')}, ${timesMore(sp)}.`
}

export const signature: SlideDef = {
  id: 'signature',
  title: 'Signature phrase',
  section: 'bonus',
  needsText: true,
  isAvailable: (s) => s.signaturePhrase !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildSignature,
}
