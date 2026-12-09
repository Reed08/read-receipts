import { plural } from '../../look/text'
import type { WrappedStats } from '../../stats/types'
import { nameOf } from '../alt'
import type { SlideDef } from '../types'
import { buildGroupMvp, groupTitle, LENGTH, quietLine } from './scene'

function altText(s: WrappedStats): string {
  const g = s.groupMvp
  if (!g) return ''
  return [
    `Group chat MVP. ${groupTitle(s, g)}: ${plural(g.total, 'message')} from ${g.members} people.`,
    `${nameOf(s, g.mvp.personId)} is the MVP with ${plural(g.mvp.count, 'message')}.`,
    `${nameOf(s, g.quietest.personId)} is the silent legend. ${quietLine(g.quietest.count)}`,
    `You ranked number ${g.meRank} of ${g.members}, with ${plural(g.meCount, 'message')}.`,
  ].join(' ')
}

export const groupMvp: SlideDef = {
  id: 'group-mvp',
  title: 'Group chat MVP',
  section: 'main',
  isAvailable: (s) => s.groupMvp !== null,
  duration: LENGTH.live,
  videoDuration: LENGTH.video,
  altText,
  build: buildGroupMvp,
}
