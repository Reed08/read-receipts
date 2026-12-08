// Design tokens for the 1080×1920 slide canvas. Slides use these instead of
// literal values so the show looks like one piece.

/** Logical canvas size (9:16). The video is exported at exactly this size. */
export const W = 1080
export const H = 1920
export const CX = W / 2

export const space = {
  /** Side margin for text and cards. */
  gutter: 80,
  xs: 12,
  sm: 24,
  md: 40,
  lg: 64,
  xl: 96,
} as const

/** Usable content width inside the gutters. */
export const CONTENT_W = W - 2 * space.gutter

export const palette = {
  ink: 0x120c26,
  night: 0x1d1147,
  plum: 0x3a1c8c,
  cream: 0xfff4e4,
  white: 0xffffff,
  coral: 0xff5d5d,
  tangerine: 0xff9a3c,
  sun: 0xffd23f,
  lime: 0xc5f73b,
  mint: 0x3fe0b5,
  sky: 0x4cc3ff,
  cobalt: 0x3b5bff,
  violet: 0x8a5cff,
  pink: 0xff6fcf,
} as const

/** Avatar colours, indexed by `Person.colorIndex` (0–7). */
export const personColors = [
  palette.sun,
  palette.mint,
  palette.pink,
  palette.sky,
  palette.tangerine,
  palette.lime,
  palette.violet,
  palette.coral,
] as const

export function personColor(colorIndex: number): number {
  return personColors[((colorIndex % 8) + 8) % 8]
}

export const fonts = {
  /** Bricolage Grotesque (OFL), bundled. Display numbers and headlines. */
  display: ['Bricolage Grotesque', 'system-ui', 'sans-serif'],
  /** Inter (OFL), bundled. Captions and small print. */
  body: ['Inter', 'system-ui', 'sans-serif'],
}

/** Font sizes in canvas pixels. */
export const type = {
  mega: 230,
  display: 160,
  title: 120,
  headline: 84,
  big: 64,
  body: 46,
  caption: 36,
  micro: 28,
} as const

/** A slide's colour scheme. */
export interface Theme {
  /** Background gradient, top → bottom. */
  bg: [number, number]
  /** Soft glows that drift behind the content. */
  glows: number[]
  fg: number
  muted: number
  accent: number
}

export const themes = {
  top5: {
    bg: [0x2a1470, 0x0e0829],
    glows: [palette.pink, palette.cobalt, palette.violet],
    fg: palette.cream,
    muted: 0xb9addf,
    accent: palette.sun,
  },
} satisfies Record<string, Theme>
