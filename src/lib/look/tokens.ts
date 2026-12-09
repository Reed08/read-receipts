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
  coldOpen: {
    bg: [0x3a1c8c, 0x120c26],
    glows: [palette.violet, palette.pink, palette.cobalt],
    fg: palette.cream,
    muted: 0xc9bff0,
    accent: palette.sun,
  },
  yearInTexts: {
    bg: [0x0e3a8c, 0x07102e],
    glows: [palette.sky, palette.cobalt, palette.mint],
    fg: palette.cream,
    muted: 0xa9c4f0,
    accent: palette.mint,
  },
  thumbMarathon: {
    bg: [0x8a3410, 0x2a0d0a],
    glows: [palette.tangerine, palette.coral, palette.sun],
    fg: palette.cream,
    muted: 0xf0c9a9,
    accent: palette.sun,
  },
  poppedOff: {
    bg: [0x7a1238, 0x1a0512],
    glows: [palette.coral, palette.pink, palette.tangerine],
    fg: palette.cream,
    muted: 0xf0b3c6,
    accent: palette.sun,
  },
  lateNight: {
    bg: [0x141b5c, 0x04061a],
    glows: [palette.cobalt, palette.violet, palette.sky],
    fg: palette.cream,
    muted: 0x9fa8e0,
    accent: palette.sun,
  },
  speedDemon: {
    bg: [0x0c5a48, 0x04201c],
    glows: [palette.mint, palette.lime, palette.sky],
    fg: palette.cream,
    muted: 0xa6e6d2,
    accent: palette.lime,
  },
  laughReport: {
    bg: [0x6a1a96, 0x1a0a33],
    glows: [palette.pink, palette.violet, palette.sun],
    fg: palette.cream,
    muted: 0xdcb8f0,
    accent: palette.sun,
  },
  emojiPodium: {
    bg: [0x1c4aa0, 0x0a1230],
    glows: [palette.sky, palette.sun, palette.cobalt],
    fg: palette.cream,
    muted: 0xb0c8f0,
    accent: palette.sun,
  },
  toughCrowd: {
    bg: [0x0a5a6e, 0x03212b],
    glows: [palette.sky, palette.mint, palette.cobalt],
    fg: palette.cream,
    muted: 0xa6dbe6,
    accent: palette.tangerine,
  },
  carrying: {
    bg: [0x8c1a5a, 0x2a0620],
    glows: [palette.pink, palette.coral, palette.violet],
    fg: palette.cream,
    muted: 0xf0b3d6,
    accent: palette.mint,
  },
  groupMvp: {
    bg: [0x5a3ac0, 0x160a40],
    glows: [palette.pink, palette.sky, palette.sun],
    fg: palette.cream,
    muted: 0xc9bff0,
    accent: palette.sun,
  },
  glowUp: {
    bg: [0x8a6a0a, 0x2a1e04],
    glows: [palette.sun, palette.tangerine, palette.lime],
    fg: palette.cream,
    muted: 0xf0e0a0,
    accent: palette.mint,
  },
  personality: {
    bg: [0x4a1c9c, 0x120a2e],
    glows: [palette.violet, palette.pink, palette.sky],
    fg: palette.cream,
    muted: 0xcfc2f5,
    accent: palette.sun,
  },
  summary: {
    bg: [0x2a1470, 0x0a0520],
    glows: [palette.violet, palette.pink, palette.cobalt],
    fg: palette.cream,
    muted: 0xb9addf,
    accent: palette.sun,
  },
  race: {
    bg: [0x143a7a, 0x050c24],
    glows: [palette.cobalt, palette.sky, palette.mint],
    fg: palette.cream,
    muted: 0xa9c4f0,
    accent: palette.lime,
  },
  streak: {
    bg: [0xa8220a, 0x2a0805],
    glows: [palette.coral, palette.tangerine, palette.sun],
    fg: palette.cream,
    muted: 0xf5c0a8,
    accent: palette.sun,
  },
  signature: {
    bg: [0x6a1a6a, 0x1c0620],
    glows: [palette.pink, palette.violet, palette.coral],
    fg: palette.cream,
    muted: 0xe6b8e6,
    accent: palette.sun,
  },
  smash: {
    bg: [0x0a6a8c, 0x04202e],
    glows: [palette.sky, palette.mint, palette.cobalt],
    fg: palette.cream,
    muted: 0xa6dbe6,
    accent: palette.sun,
  },
  whoSaidIt: {
    bg: [0x2a2a8c, 0x0a0a30],
    glows: [palette.cobalt, palette.violet, palette.pink],
    fg: palette.cream,
    muted: 0xb3b3f0,
    accent: palette.lime,
  },
} satisfies Record<string, Theme>
