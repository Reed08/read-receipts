// Pieces several slides share: the "person card" (avatar, tag, name, one line).

import { Container, Graphics } from 'pixi.js'
import { riseIn } from '../look/motion'
import { avatar, crown } from '../look/shapes'
import { body, display, fitWidth } from '../look/text'
import { CX, palette } from '../look/tokens'
import { shortName } from '../stats/privacy'
import type { Person } from '../stats/types'
import type { Kit } from './kit'

export interface CardOptions {
  person: Person
  /** Small caps label above the name. */
  tag: string
  tagColor: number
  /** One line (or two) under the name. */
  line: string
  y: number
  at: number
  h?: number
  /** A crown on the avatar. */
  crowned?: boolean
}

export const CARD_W = 900

/** A translucent card with the person's avatar, a tag, their name and a line. It rises in at `at`. */
export function personCard(k: Kit, o: CardOptions): Container {
  const h = o.h ?? 270
  const card = new Container()
  card.position.set(CX, o.y)
  const panel = new Graphics().roundRect(-CARD_W / 2, -h / 2, CARD_W, h, 48).fill({ color: k.theme.fg, alpha: 0.12 })
  const av = avatar(o.person, 78, palette.ink)
  av.position.set(-CARD_W / 2 + 120, 0)
  const x0 = -CARD_W / 2 + 240
  const maxW = CARD_W - 240 - 40
  const tagY = -h / 2 + 48
  const tag = body(o.tag.toUpperCase(), { size: 30, weight: '700', letterSpacing: 5, color: o.tagColor, anchor: { x: 0, y: 0.5 } })
  tag.position.set(x0, tagY)
  fitWidth(tag, maxW)
  const name = display(shortName(o.person), { size: 76, color: k.theme.fg, anchor: { x: 0, y: 0.5 } })
  name.position.set(x0, tagY + 64)
  fitWidth(name, maxW)
  const line = body(o.line, { size: 36, color: k.theme.muted, wrap: maxW, anchor: { x: 0, y: 0 }, align: 'left' })
  line.position.set(x0, tagY + 116)
  card.addChild(panel, av, tag, name, line)
  if (o.crowned) {
    const c = crown(76, palette.sun)
    c.position.set(av.x + 46, -92)
    c.rotation = 0.28
    card.addChild(c)
  }
  k.add(card)
  riseIn(k.tl, card, { at: o.at })
  return card
}
