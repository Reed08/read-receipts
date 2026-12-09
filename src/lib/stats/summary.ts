import type { WrappedStats } from './types'

export interface SummaryRow {
  label: string
  value: string
}

const fmt = (n: number) => n.toLocaleString('en-US')

/**
 * A counts-only overview of a stats object: no names, no numbers that
 * identify anyone, no message text. Used by the debug screen.
 */
export function countsSummary(s: WrappedStats): SummaryRow[] {
  const shown = (x: unknown) => (x === null ? 'hidden' : 'shown')
  return [
    { label: 'Year', value: `${s.meta.year}${s.meta.isPartialYear ? ' (so far)' : ''}` },
    { label: 'Time zone', value: s.meta.tz },
    { label: 'Messages sent', value: fmt(s.totals.sent) },
    { label: 'Messages received', value: fmt(s.totals.received) },
    { label: 'Words sent', value: fmt(s.totals.words) },
    { label: 'Per day', value: String(s.totals.perDay) },
    { label: 'Active days', value: fmt(s.totals.activeDays) },
    { label: 'People texted', value: fmt(s.totals.people) },
    { label: 'People in table', value: fmt(s.people.length) },
    { label: 'Group chats', value: fmt(s.groups.length) },
    { label: 'Busiest day count', value: s.busiestDay ? fmt(s.busiestDay.count) : 'hidden' },
    { label: 'Late-night messages', value: s.lateNight ? fmt(s.lateNight.count) : 'hidden' },
    { label: 'Conversations', value: s.carrying ? fmt(s.carrying.conversations) : 'hidden' },
    { label: 'Reactions received', value: s.reactions ? fmt(s.reactions.received) : 'hidden' },
    { label: 'Personality', value: s.personality.primary },
    { label: 'Top 5', value: shown(s.topPeople) },
    { label: 'Glow up', value: shown(s.glowUp) },
    { label: 'Group MVP', value: shown(s.groupMvp) },
    { label: 'Streak', value: shown(s.streak) },
    { label: 'Text slides', value: s.meta.includeText ? 'on' : 'off' },
  ]
}
