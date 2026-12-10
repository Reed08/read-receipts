// CSS custom properties generated from the app's design tokens, so the site
// and the slides can't drift apart.

import { palette, themes, type Theme } from '../../src/lib/look/tokens.ts'

export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
const kebab = (s: string) => s.replace(/[A-Z0-9]+/g, (m) => `-${m.toLowerCase()}`)

/** `:root` gets the palette; each slide theme becomes a `.theme-<name>` class. */
export function tokensCss(): string {
  const root = Object.entries(palette).map(([k, v]) => `  --c-${kebab(k)}: ${hex(v)};`)
  const classes = Object.entries(themes as Record<string, Theme>).map(([name, t]) =>
    [
      `.theme-${kebab(name)} {`,
      `  --bg-top: ${hex(t.bg[0])};`,
      `  --bg-bottom: ${hex(t.bg[1])};`,
      `  --fg: ${hex(t.fg)};`,
      `  --muted: ${hex(t.muted)};`,
      `  --accent: ${hex(t.accent)};`,
      ...t.glows.map((g, i) => `  --glow-${i + 1}: ${hex(g)};`),
      `}`,
    ].join('\n'),
  )
  return `/* Generated from src/lib/look/tokens.ts. Do not edit. */\n:root {\n${root.join('\n')}\n}\n${classes.join('\n')}\n`
}
