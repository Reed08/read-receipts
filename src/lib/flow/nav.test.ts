import { describe, expect, it } from 'vitest'
import {
  afterAccess,
  afterGuide,
  back,
  cover,
  current,
  entryFor,
  escGoesBack,
  leavesSession,
  push,
  replace,
  start,
  top,
  type Facts,
  type Nav,
  type Screen,
} from './nav'

const facts = (over: Partial<Facts> = {}): Facts => ({
  fullDiskAccess: true,
  messagesFound: true,
  contacts: 'granted',
  backups: 1,
  ...over,
})

describe('history', () => {
  it('pushes, replaces and goes back', () => {
    let n: Nav = start()
    n = push(n, 'access')
    n = replace(n, 'setup')
    expect(n.stack).toEqual(['welcome', 'setup'])
    n = push(n, 'people')
    expect(back(n).stack).toEqual(['welcome', 'setup'])
  })

  it('returns to a screen already in the history instead of stacking a second copy', () => {
    let n = push(push(start(), 'pickBackup'), 'backupGuide')
    n = push(n, 'pickBackup')
    expect(n.stack).toEqual(['welcome', 'pickBackup'])
  })

  it('covers a screen with Crunching or Error without changing the history', () => {
    const n = cover(push(start(), 'setup'), 'crunching')
    expect(current(n)).toBe('crunching')
    expect(top(n)).toBe('setup')
    // Cancel / Esc dismisses the overlay and lands back where the work started.
    expect(current(back(n))).toBe('setup')
    expect(back(n).stack).toEqual(n.stack)
  })

  it('a push clears the overlay (a finished compute moves on)', () => {
    const n = push(cover(push(start(), 'setup'), 'crunching'), 'people')
    expect(n.overlay).toBeNull()
    expect(current(n)).toBe('people')
  })

  it('goes to Welcome from a lone first screen, and stays there', () => {
    expect(back(start('home')).stack).toEqual(['welcome'])
    expect(back(start()).stack).toEqual(['welcome'])
  })

  it('Esc goes back on setup screens only', () => {
    for (const s of ['access', 'setup', 'people', 'crunching', 'error', 'notEnough', 'backupPassword'] as const) {
      expect(escGoesBack(s), s).toBe(true)
    }
    for (const s of ['welcome', 'home', 'show', 'export'] as const) expect(escGoesBack(s), s).toBe(false)
  })
})

describe('entryFor', () => {
  it('this Mac: straight to Setup when access works and Contacts is decided', () => {
    for (const contacts of ['granted', 'denied', 'unknown'] as const) {
      expect(entryFor('mac', facts({ contacts }))).toBe('setup')
    }
  })

  it('this Mac: Contacts only while macOS hasn’t been asked', () => {
    expect(entryFor('mac', facts({ contacts: 'notDetermined' }))).toBe('contacts')
  })

  it('this Mac: Access when Full Disk Access or the Messages history is missing', () => {
    for (const contacts of ['granted', 'denied', 'notDetermined', 'unknown'] as const) {
      expect(entryFor('mac', facts({ fullDiskAccess: false, contacts }))).toBe('access')
      expect(entryFor('mac', facts({ messagesFound: false, contacts }))).toBe('access')
      expect(entryFor('mac', facts({ fullDiskAccess: false, messagesFound: false, contacts }))).toBe('access')
    }
  })

  it('this Mac: a failed check falls back to the full walk', () => {
    expect(entryFor('mac', null)).toBe('access')
  })

  it('iPhone: Pick when access works and a backup exists', () => {
    expect(entryFor('iphone', facts({ backups: 1 }))).toBe('pickBackup')
    expect(entryFor('iphone', facts({ backups: 4 }))).toBe('pickBackup')
  })

  it('iPhone: the guide with no access, no backups, or a failed check', () => {
    expect(entryFor('iphone', facts({ fullDiskAccess: false }))).toBe('backupGuide')
    expect(entryFor('iphone', facts({ fullDiskAccess: false, backups: 0 }))).toBe('backupGuide')
    expect(entryFor('iphone', facts({ backups: 0 }))).toBe('backupGuide')
    expect(entryFor('iphone', null)).toBe('backupGuide')
  })

  it('what follows Access and the guide', () => {
    expect(afterAccess('mac', facts({ contacts: 'notDetermined' }))).toBe('contacts')
    expect(afterAccess('mac', facts({ contacts: 'denied' }))).toBe('setup')
    expect(afterAccess('mac', null)).toBe('setup')
    expect(afterAccess('iphone', facts())).toBe('pickBackup')
    expect(afterGuide(facts())).toBe('pickBackup')
    expect(afterGuide(facts({ fullDiskAccess: false }))).toBe('backupAccess')
    expect(afterGuide(null)).toBe('backupAccess')
  })
})

/**
 * Walk a path the way `App.svelte` does, with each screen's "next" taken as
 * soon as it's shown, and return the history it leaves behind.
 */
function walk(path: 'mac' | 'iphone', f: Facts): Nav {
  let n = push(start(), entryFor(path, f))
  for (let guard = 0; guard < 10; guard++) {
    const here = top(n)
    if (here === 'access') n = replace(n, afterAccess(path, f))
    else if (here === 'contacts') n = replace(n, 'setup')
    else if (here === 'backupGuide') n = push(n, afterGuide(f))
    else if (here === 'backupAccess') n = replace(n, 'pickBackup')
    else if (here === 'pickBackup') n = push(n, 'setup')
    else break
  }
  return n
}

describe('Back never lands on a screen that would skip itself forward', () => {
  const combos: Facts[] = []
  for (const fullDiskAccess of [true, false])
    for (const messagesFound of [true, false])
      for (const contacts of ['granted', 'denied', 'notDetermined', 'unknown'] as const)
        for (const backups of [0, 1, 3]) combos.push({ fullDiskAccess, messagesFound, contacts, backups })

  it('every screen before the show reaches Welcome by Back', () => {
    for (const path of ['mac', 'iphone'] as const) {
      for (const f of combos) {
        let n = walk(path, f)
        n = push(push(n, 'people'), 'home')
        for (let i = 0; i < 12 && top(n) !== 'welcome'; i++) n = back(n)
        expect(top(n), `${path} ${JSON.stringify(f)}`).toBe('welcome')
      }
    }
  })

  it('on this Mac, Back from Setup is Welcome: Access and Contacts are replaced once passed', () => {
    for (const f of combos) {
      const n = walk('mac', f)
      expect(top(n)).toBe('setup')
      expect(back(n).stack).toEqual(['welcome'])
    }
  })

  it('on an iPhone, Back from Setup is the picker, then whatever led there', () => {
    for (const f of combos) {
      const n = walk('iphone', f)
      expect(top(n)).toBe('setup')
      const picker = back(n)
      expect(top(picker)).toBe('pickBackup')
      const before = top(back(picker))
      // With the guide in the way it's the guide (never Access); otherwise Welcome.
      expect(before === 'backupGuide' || before === 'welcome').toBe(true)
      if (!f.fullDiskAccess || f.backups === 0) expect(before).toBe('backupGuide')
      else expect(before).toBe('welcome')
    }
  })

  it('a randomized walk never gets stuck', () => {
    // A small seeded generator: no Math.random, so a failure reproduces.
    let seed = 12345
    const rnd = (n: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed % n
    }
    const screens: Screen[] = ['access', 'contacts', 'backupGuide', 'backupAccess', 'pickBackup', 'backupPassword', 'setup', 'people', 'home']
    for (let run = 0; run < 200; run++) {
      let n = start()
      for (let step = 0; step < 30; step++) {
        const action = rnd(5)
        const s = screens[rnd(screens.length)]
        if (action === 0) n = push(n, s)
        else if (action === 1) n = replace(n, s)
        else if (action === 2) n = cover(n, rnd(2) ? 'crunching' : 'error')
        else if (action === 3) n = back(n)
        else n = start(s)
        expect(n.stack.length).toBeGreaterThan(0)
        expect(new Set(n.stack).size, 'no screen appears twice').toBe(n.stack.length)
      }
      let guard = 0
      while (!(top(n) === 'welcome' && !n.overlay) && guard++ < 100) n = back(n)
      expect(top(n)).toBe('welcome')
      expect(guard).toBeLessThanOrEqual(32)
    }
  })

  it('the path starts forget what carried over', () => {
    expect(leavesSession('welcome')).toBe(true)
    expect(leavesSession('pickBackup')).toBe(true)
    expect(leavesSession('home')).toBe(false)
    expect(leavesSession('setup')).toBe(false)
    expect(leavesSession('backupPassword')).toBe(false)
  })
})
