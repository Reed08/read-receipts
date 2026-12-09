// The Summary Card: the year's headline numbers on one screenshot-ready slide.
// Everything is in by about 3 s, so the last frame is the shareable image.

import { Container, Graphics } from 'pixi.js'
import { popIn, riseIn } from '../../look/motion'
import { body, display, fitWidth, fmt, fmtDate } from '../../look/text'
import { CONTENT_W, CX, themes } from '../../look/tokens'
import { shortName } from '../../stats/privacy'
import type { WrappedStats } from '../../stats/types'
import { archetypes } from '../personality/archetypes'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 8, video: 6 }

const TILE = { w: 450, h: 230, gap: 24, y0: 700 }

interface Tile {
  label: string
  value: string
}

/** Up to six headline tiles; the always-present ones come last as fallbacks. */
export function summaryTiles(s: WrappedStats): Tile[] {
  const person = (id: number) => {
    const p = s.people.find((x) => x.id === id)
    return p ? shortName(p) : 'Someone'
  }
  const tiles: (Tile | null)[] = [
    { label: 'Messages', value: fmt(s.totals.sent + s.totals.received) },
    { label: 'Words typed', value: fmt(s.totals.words) },
    s.topPeople ? { label: 'Your #1', value: person(s.topPeople.ranked[0].personId) } : null,
    s.busiestDay ? { label: 'Busiest day', value: fmtDate(s.busiestDay.date) } : null,
    s.emoji && s.emoji.top.length > 0 ? { label: 'Top emoji', value: s.emoji.top[0].emoji } : null,
    s.streak ? { label: 'Longest streak', value: `${fmt(s.streak.days)} days` } : null,
    { label: 'Days texting', value: fmt(s.totals.activeDays) },
  ]
  return tiles.filter((t): t is Tile => t !== null).slice(0, 6)
}

export function buildSummary(ctx: SlideContext): SlideInstance {
  const stats = ctx.stats
  const arch = archetypes[stats.personality.primary]
  return buildSlide(ctx, themes.summary, LENGTH, (k) => {
    const { tl, live } = k
    const s = live ? 1 : 0.7
    k.kicker('Read Receipts', 230)
    const head = display(`My ${stats.meta.year} in texts`, { size: 120, wrap: CONTENT_W })
    head.position.set(CX, 390)
    fitWidth(head, CONTENT_W)
    k.add(head)
    riseIn(tl, head, { at: 0.4 * s })
    const sub = body(`${fmt(stats.totals.perDay)} messages a day, on average`, { size: 40, color: k.theme.muted })
    sub.position.set(CX, 520)
    k.add(sub)
    riseIn(tl, sub, { at: 0.6 * s })

    summaryTiles(stats).forEach((t, i) => {
      const col = i % 2
      const row = Math.floor(i / 2)
      const tile = new Container()
      tile.position.set(CX + (col === 0 ? -1 : 1) * (TILE.w / 2 + TILE.gap / 2), TILE.y0 + row * (TILE.h + TILE.gap))
      tile.addChild(new Graphics().roundRect(-TILE.w / 2, -TILE.h / 2, TILE.w, TILE.h, 44).fill({ color: k.theme.fg, alpha: 0.12 }))
      const label = body(t.label.toUpperCase(), { size: 26, weight: '700', letterSpacing: 5, color: k.theme.accent })
      label.position.set(0, -62)
      fitWidth(label, TILE.w - 60)
      const value = display(t.value, { size: 84, color: k.theme.fg })
      value.position.set(0, 24)
      fitWidth(value, TILE.w - 60)
      tile.addChild(label, value)
      k.add(tile)
      popIn(tl, tile, { at: (0.9 + i * 0.18) * s, from: 0.8, dur: 0.5 })
    })

    const bandAt = 2.4 * s
    const band = new Container()
    band.position.set(CX, 1590)
    band.addChild(new Graphics().roundRect(-CONTENT_W / 2, -150, CONTENT_W, 300, 56).fill({ color: arch.color, alpha: 0.2 }))
    const bl = body('MY TEXTING PERSONALITY', { size: 26, weight: '700', letterSpacing: 5, color: k.theme.accent })
    bl.position.set(0, -92)
    const bn = display(arch.name, { size: 100, color: arch.color })
    bn.position.set(0, -10)
    fitWidth(bn, CONTENT_W - 80)
    const bt = body(arch.tagline, { size: 34, color: k.theme.fg, wrap: CONTENT_W - 100 })
    bt.position.set(0, 80)
    band.addChild(bl, bn, bt)
    k.add(band)
    popIn(tl, band, { at: bandAt, from: 0.85, dur: 0.6 })
    tl.cue(bandAt, 'chime', { gain: 0.6 })

    tl.cue(0.9 * s, 'whoosh', { gain: 0.4 })
    const foot = body('Made on my Mac. Nothing left it.', { size: 30, color: k.theme.muted })
    foot.position.set(CX, 1800)
    k.add(foot)
    riseIn(tl, foot, { at: 3.0 * s })
  })
}
