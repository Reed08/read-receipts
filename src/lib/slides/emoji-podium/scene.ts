// Emoji Podium: emoji rain down, then the top three land on a podium.

import { Graphics, Text } from 'pixi.js'
import { easings } from '../../engine/easing'
import { progress } from '../../engine/timeline'
import { popIn, riseIn } from '../../look/motion'
import { burst } from '../../look/particles'
import { crown } from '../../look/shapes'
import { body, display, fmt, setText } from '../../look/text'
import { CX, H, palette, themes } from '../../look/tokens'
import type { EmojiStats } from '../../stats/types'
import { buildSlide } from '../kit'
import type { SlideContext, SlideInstance } from '../types'

export const LENGTH = { live: 10, video: 6 }

const BASE_Y = 1520
/** Podium spots by rank: x offset, block height, colour. */
const SPOTS = [
  { dx: 0, h: 420, color: palette.sun },
  { dx: -300, h: 310, color: palette.cream },
  { dx: 300, h: 230, color: palette.tangerine },
]
const BLOCK_W = 280

export function buildEmojiPodium(ctx: SlideContext): SlideInstance {
  const e = ctx.stats.emoji as EmojiStats
  return buildSlide(ctx, themes.emojiPodium, LENGTH, (k) => {
    const { tl, live, rm } = k
    const s = live ? 1 : 0.6
    const rng = ctx.rng('rain')
    k.kicker('The emoji podium')
    const head = display('Your most-used emoji', { size: 92, wrap: 880 })
    head.position.set(CX, 410)
    k.add(head)
    riseIn(tl, head, { at: 0.5 * s })

    // The rain: small emoji falling past, each on its own straight path.
    const rain = Array.from({ length: rm ? 6 : 18 }, () => {
      const t = new Text({ text: rng.pick(e.top).emoji, anchor: 0.5, style: { fontSize: rng.range(56, 96) } })
      const drop = { t, x: rng.range(60, 1020), start: rng.range(0.4, 2.0) * s, speed: rng.range(900, 1300), spin: rng.range(-3, 3) }
      k.add(t)
      return drop
    })
    tl.after((time) => {
      for (const d of rain) {
        const dt = time - d.start
        const y = -100 + dt * d.speed
        d.t.visible = dt >= 0 && y < H + 100
        d.t.position.set(d.x, y)
        d.t.rotation = d.spin * dt
        d.t.alpha = 0.8
      }
    })
    tl.cue(0.4 * s, 'whoosh', { gain: 0.4 })

    // Third, second, then first. Each block rises, then its emoji bounces on.
    const order = [2, 1, 0]
    order.forEach((rank, i) => {
      const spot = SPOTS[rank]
      const item = e.top[rank]
      const x = CX + spot.dx
      const at = (2.3 + i * 0.7) * s

      const block = new Graphics()
      block.position.set(x, BASE_Y)
      k.add(block)
      // Redrawn at its height each frame, so the rounded corners never stretch.
      tl.after((t) => {
        const h = spot.h * easings.quartOut(progress(t, at, 0.5))
        block.clear()
        if (h >= 1) block.roundRect(-BLOCK_W / 2, -h, BLOCK_W, h, Math.min(28, h / 2)).fill({ color: spot.color })
      })
      tl.cue(at, 'whoosh', { gain: 0.35 })

      const num = display(String(rank + 1), { size: 110, color: palette.ink })
      num.position.set(x, BASE_Y - spot.h + 78)
      const count = body('0', { size: 44, weight: '700', color: palette.ink })
      count.position.set(x, BASE_Y - 44)
      k.add(num)
      k.add(count)
      tl.to([num, count], { alpha: [0, 1] }, { at: at + 0.3, dur: 0.25, ease: 'linear' })
      tl.after((t) => setText(count, `${fmt(item.count * easings.quartOut(progress(t, at + 0.35, 0.9)))}×`))

      const topY = BASE_Y - spot.h
      const em = new Text({ text: item.emoji, anchor: 0.5, style: { fontSize: rank === 0 ? 200 : 160, padding: 20 } })
      em.position.set(x, topY - (rank === 0 ? 130 : 110))
      k.add(em)
      tl.to(em, { y: [-200, em.y] }, { at: at + 0.25, dur: 0.8, ease: 'bounceOut' })
      tl.to(em, { alpha: [0, 1] }, { at: at + 0.25, dur: 0.05, ease: 'linear' })
      tl.cue(at + 0.55, 'pop', { gain: 0.7 })

      if (rank === 0) {
        const c = crown(120, k.theme.accent)
        c.position.set(x + 70, em.y - 130)
        k.add(c)
        tl.to(c, { y: [em.y - 380, em.y - 130], rotation: [-0.5, 0.25] }, { at: at + 0.9, dur: 0.6, ease: 'bounceOut' })
        tl.to(c, { alpha: [0, 1] }, { at: at + 0.9, dur: 0.1, ease: 'linear' })
        const confetti = burst(ctx.rng('confetti'), {
          at: at + 0.9,
          x,
          y: em.y,
          count: rm ? 20 : 90,
          colors: [palette.sun, palette.pink, palette.mint, palette.sky, palette.cream],
          speed: [500, 1500],
          life: [1.4, 2.8],
        })
        k.add(confetti.view)
        tl.after(confetti.update)
        tl.cue(at + 0.9, 'chime', { gain: 0.8 })
      }
    })

    const doneAt = (2.3 + 2 * 0.7 + 1.6) * s
    const foot = body(`${fmt(e.total)} emoji sent, ${fmt(e.distinct)} different ones.`, { size: 42, color: k.theme.fg, wrap: 880 })
    foot.position.set(CX, 1735)
    k.add(foot)
    popIn(tl, foot, { at: doneAt, from: 0.8, dur: 0.5 })
  })
}
