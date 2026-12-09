// Group Chat MVP: your busiest group, its MVP, its silent legend, and where
// you landed.

import { popIn, riseIn } from '../../look/motion'
import { body, display, fitWidth, fmt, plural } from '../../look/text'
import { CONTENT_W, CX, palette, themes } from '../../look/tokens'
import type { GroupMvp, WrappedStats } from '../../stats/types'
import { buildSlide } from '../kit'
import { personCard } from '../parts'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 9, video: 6 }

/** The group's name, or a stand-in for an unnamed chat. */
export function groupTitle(s: WrappedStats, g: GroupMvp): string {
  return s.groups.find((x) => x.id === g.groupId)?.name ?? 'Your busiest group chat'
}

export function quietLine(count: number): string {
  return count === 0 ? 'Not one message. Pure mystery.' : `Just ${plural(count, 'message')}. Every word lands.`
}

export function buildGroupMvp(ctx: SlideContext): SlideInstance {
  const g = ctx.stats.groupMvp as GroupMvp
  return buildSlide(ctx, themes.groupMvp, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.65
    k.kicker('Group chat MVP')
    const name = display(groupTitle(ctx.stats, g), { size: 104, wrap: CONTENT_W })
    name.position.set(CX, 450)
    fitWidth(name, CONTENT_W)
    k.add(name)
    popIn(tl, name, { at: 0.5 * s, from: 0.7, dur: 0.7 })
    const sub = body(`${plural(g.total, 'message')} from ${g.members} people`, { size: 42, color: k.theme.muted })
    sub.position.set(CX, 590)
    k.add(sub)
    riseIn(tl, sub, { at: 0.9 * s })

    const a = 1.8 * s
    const b = 3.3 * s
    personCard(k, {
      person: ctx.person(g.mvp.personId),
      tag: 'MVP',
      tagColor: palette.sun,
      line: `${plural(g.mvp.count, 'message')}. The engine of the chat.`,
      y: 880,
      at: a,
      crowned: true,
    })
    tl.cue(a, 'chime', { gain: 0.6 })
    personCard(k, {
      person: ctx.person(g.quietest.personId),
      tag: 'Silent legend',
      tagColor: palette.sky,
      line: quietLine(g.quietest.count),
      y: 1200,
      at: b,
    })
    tl.cue(b, 'pop', { gain: 0.6 })

    const c = 5.0 * s
    const rank = display(`#${g.meRank}`, { size: 200, color: k.theme.accent })
    rank.position.set(CX, 1520)
    k.add(rank)
    popIn(tl, rank, { at: c, from: 0.5, dur: 0.7 })
    tl.cue(c, 'pop')
    const you = body(`You ranked #${g.meRank} of ${g.members}, with ${plural(g.meCount, 'message')}.`, {
      size: 42,
      weight: '600',
      color: k.theme.fg,
      wrap: 860,
    })
    you.position.set(CX, 1690)
    k.add(you)
    riseIn(tl, you, { at: c + 0.3 })
    const foot = body(g.meRank === 1 ? 'Top of the chat, by the numbers.' : `${fmt(g.members - g.meRank)} people sent fewer.`, {
      size: 36,
      color: k.theme.muted,
    })
    foot.position.set(CX, 1790)
    k.add(foot)
    riseIn(tl, foot, { at: c + 0.6 })
  })
}
