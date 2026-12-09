// The texting-personality catalog: a name, a flattering line, and the evidence
// sentence for each archetype (PLAN.md §4, slide 14). Every one is kind.

import { fmt, fmtDuration } from '../../look/text'
import { palette } from '../../look/tokens'
import type { ArchetypeId, PersonalityEvidence, WrappedStats } from '../../stats/types'

export interface Archetype {
  name: string
  tagline: string
  color: number
  evidence(ev: PersonalityEvidence, s: WrappedStats): string
}

const pct = (n: number) => `${Math.round(n)}%`

export const archetypes: Record<ArchetypeId, Archetype> = {
  nightOwl: {
    name: 'Night Owl',
    tagline: 'The best conversations start after dark.',
    color: palette.violet,
    evidence: (ev) => `${pct(ev.lateNightPct)} of your messages go out between midnight and 5 AM.`,
  },
  earlyBird: {
    name: 'Early Bird',
    tagline: 'First one up, first one to say good morning.',
    color: palette.sun,
    evidence: (ev) => `${pct(ev.earlyBirdPct)} of your messages go out before 9 AM.`,
  },
  instantReplier: {
    name: 'Instant Replier',
    tagline: 'Nobody waits long for an answer from you.',
    color: palette.mint,
    evidence: (ev) =>
      ev.myMedianReplySec === null
        ? 'You reply fast.'
        : `Your typical reply takes ${fmtDuration(ev.myMedianReplySec)}.`,
  },
  paragraphWriter: {
    name: 'Paragraph Writer',
    tagline: 'You say the whole thing, and it is worth reading.',
    color: palette.sky,
    evidence: (ev) => `Your messages average ${ev.avgWordsPerMessage.toFixed(1)} words.`,
  },
  rapidFire: {
    name: 'Rapid Fire',
    tagline: 'One thought, send. Another thought, send.',
    color: palette.tangerine,
    evidence: (ev) => `You send about ${ev.avgBurstLength.toFixed(1)} messages in a row.`,
  },
  emojiArtist: {
    name: 'Emoji Artist',
    tagline: 'Why use words when a picture will do?',
    color: palette.pink,
    evidence: (ev) => `About ${fmt(ev.emojiPerMessage * 100)} emoji for every 100 messages.`,
  },
  conversationStarter: {
    name: 'Conversation Starter',
    tagline: 'You are the reason the chat is not quiet.',
    color: palette.lime,
    evidence: (ev) => (ev.startedPct === null ? 'You get things going.' : `You start ${pct(ev.startedPct)} of your conversations.`),
  },
  groupChatHero: {
    name: 'Group Chat Hero',
    tagline: 'The group chat runs on you.',
    color: palette.coral,
    evidence: (ev) => `${pct(ev.groupSharePct)} of your messages are in group chats.`,
  },
  hypeReactor: {
    name: 'Hype Reactor',
    tagline: 'Everyone feels seen when you react.',
    color: palette.pink,
    evidence: (ev) => `${fmt(ev.reactionsPer100)} tapbacks for every 100 messages you send.`,
  },
  steadyTexter: {
    name: 'Steady Texter',
    tagline: 'Always there, day after day.',
    color: palette.mint,
    evidence: (_, s) => `You texted on ${fmt(s.totals.activeDays)} different days.`,
  },
}
