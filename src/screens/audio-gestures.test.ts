import { describe, expect, it } from 'vitest'
import appSource from '../App.svelte?raw'
import showSource from './Show.svelte?raw'

// WebKit only lets an AudioContext resume inside a user gesture. LiveAudio
// resumes only from unlock(), so these screens may call unlock() only from
// their tap, key and click handlers, and must never resume or suspend the
// context themselves. (There's no component test setup; this reads the source.)

const SCREENS: [file: string, source: string, gestureHandlers: string[]][] = [
  ['App.svelte', appSource, ['play']],
  ['Show.svelte', showSource, ['down', 'key', 'chooseButton']],
]

/** The function each `unlock(` call sits in (the nearest `function name(` above it). */
function unlockCallers(source: string): (string | null)[] {
  const lines = source.split('\n')
  const out: (string | null)[] = []
  lines.forEach((line, i) => {
    if (!line.includes('unlock(')) return
    let name: string | null = null
    for (let j = i; j >= 0 && name === null; j--) {
      const m = /^\s*(?:async\s+)?function\s+(\w+)\s*\(/.exec(lines[j])
      if (m) name = m[1]
      else if (j < i && /^\S/.test(lines[j])) break // left the script's indented body
    }
    out.push(name)
  })
  return out
}

describe('audio gestures', () => {
  for (const [file, source, handlers] of SCREENS) {
    it(`${file} unlocks audio only from gesture handlers`, () => {
      const callers = unlockCallers(source)
      expect(callers.length).toBeGreaterThan(0)
      for (const c of callers) expect(handlers).toContain(c)
    })

    it(`${file} never resumes, suspends or awaits the audio`, () => {
      expect(source).not.toMatch(/\.(resume|suspend)\(/)
      expect(source).not.toMatch(/await\s+audio/)
      expect(source).not.toMatch(/void\s+audio/)
    })
  }
})
