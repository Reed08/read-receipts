// Where the user is, and where Back goes. Pure, so the flow is easy to test;
// `App.svelte` holds one `Nav` and renders `current(nav)`.
//
// Back is a history of the screens that were actually shown. A screen that was
// skipped never enters it, so Back can't land somewhere that would skip itself
// forward again. Crunching and Error are transient: they sit on top of the
// stack without changing it, so dismissing one (Cancel, Esc) returns to the
// screen that started the work.

import type { ContactsStatus } from '../stats/types'

export type Screen =
  | 'welcome'
  | 'access'
  | 'contacts'
  | 'backupGuide'
  | 'backupAccess'
  | 'pickBackup'
  | 'backupPassword'
  | 'setup'
  | 'people'
  | 'home'
  | 'show'
  | 'notEnough'
  | 'export'
  | 'debug'

export type Overlay = 'crunching' | 'error'

export interface Nav {
  /** Oldest first; the last entry is the screen underneath any overlay. */
  readonly stack: readonly Screen[]
  readonly overlay: Overlay | null
}

/** A fresh history with `screen` as its only entry (also how the history is reset). */
export const start = (screen: Screen = 'welcome'): Nav => ({ stack: [screen], overlay: null })

export const current = (nav: Nav): Screen | Overlay => nav.overlay ?? nav.stack[nav.stack.length - 1]

/** The screen underneath any overlay. */
export const top = (nav: Nav): Screen => nav.stack[nav.stack.length - 1]

/**
 * Go forward to a screen. One already in the history is returned to rather
 * than stacked again (so "How do I make a backup?" then Continue lands back on
 * Pick a backup, not on a second copy of it).
 */
export function push(nav: Nav, screen: Screen): Nav {
  const at = nav.stack.lastIndexOf(screen)
  const stack = at >= 0 ? nav.stack.slice(0, at + 1) : [...nav.stack, screen]
  return { stack, overlay: null }
}

/** Swap the current screen for another, for a screen that shouldn't be a Back target afterwards. */
export function replace(nav: Nav, screen: Screen): Nav {
  return push({ stack: nav.stack.slice(0, -1), overlay: null }, screen)
}

/** Show Crunching or Error on top of the current screen. */
export const cover = (nav: Nav, overlay: Overlay): Nav => ({ ...nav, overlay })

/**
 * One step back: an overlay is dismissed first, then the stack pops. The first
 * screen has nothing behind it, so Back there goes to Welcome.
 */
export function back(nav: Nav): Nav {
  if (nav.overlay) return { ...nav, overlay: null }
  if (nav.stack.length <= 1) return nav.stack[0] === 'welcome' ? nav : start('welcome')
  return { stack: nav.stack.slice(0, -1), overlay: null }
}

/** Screens that belong to the setup flow: Esc goes back on these. */
export const escGoesBack = (screen: Screen | Overlay): boolean =>
  screen !== 'welcome' && screen !== 'home' && screen !== 'show' && screen !== 'export' && screen !== 'debug'

/** Where an open backup or the session's choices are given up: the start of either path. */
export const leavesSession = (screen: Screen | Overlay): boolean =>
  screen === 'welcome' || screen === 'backupGuide' || screen === 'backupAccess' || screen === 'pickBackup'

// ---------------------------------------------------------------------------
// Entry points: which screen a path starts on, given what macOS already allows.

export type Path = 'mac' | 'iphone'

/** What the checks found. `null` for a fact means the check itself failed. */
export interface Facts {
  fullDiskAccess: boolean
  /** `false` only when this Mac has no Messages database at all (`mac` path). */
  messagesFound: boolean
  /** `unknown`: we couldn't find out, which isn't the same as the user saying no. */
  contacts: ContactsStatus | 'unknown'
  /** Backups found in the default folder (`iphone` path). */
  backups: number
}

/**
 * The first screen after Welcome. Screens that have nothing to ask are
 * skipped; with no facts (a check failed) it falls back to the full walk.
 */
export function entryFor(path: Path, facts: Facts | null): Screen {
  if (path === 'mac') {
    if (!facts) return 'access'
    if (!facts.fullDiskAccess || !facts.messagesFound) return 'access'
    return afterAccess(path, facts)
  }
  if (!facts || !facts.fullDiskAccess || facts.backups === 0) return 'backupGuide'
  return 'pickBackup'
}

/** The screen after Access (or the guide), once access works. */
export function afterAccess(path: Path, facts: Facts | null): Screen {
  if (path === 'iphone') return 'pickBackup'
  // Only ask while macOS hasn't been asked. "Denied" is handled on Setup.
  return facts?.contacts === 'notDetermined' ? 'contacts' : 'setup'
}

/** The screen after "How do I make a backup?": Access is skipped when it already works. */
export function afterGuide(facts: Facts | null): Screen {
  return facts?.fullDiskAccess ? 'pickBackup' : 'backupAccess'
}
