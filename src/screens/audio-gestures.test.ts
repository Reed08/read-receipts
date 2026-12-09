import { describe, expect, it } from 'vitest'
import appSource from '../App.svelte?raw'
import showSource from './Show.svelte?raw'

// WebKit only lets an AudioContext resume inside a user gesture. LiveAudio
// resumes only from unlock(), so these screens may call unlock() only directly
// in their tap, key and click handlers (named functions in the script, not
// arrow callbacks, effects or template expressions), and must never resume or
// suspend the context themselves. There's no component test setup, so this
// reads the source.

const SCREENS: [file: string, source: string, gestureHandlers: string[]][] = [
  ['App.svelte', appSource, ['play']],
  ['Show.svelte', showSource, ['down', 'key', 'chooseButton', 'moreYes', 'toggleMute']],
]

/** Split a .svelte file into its script and its markup. */
function parts(source: string): { script: string; markup: string } {
  const m = /<script[^>]*>([\s\S]*?)<\/script>/.exec(source)
  if (!m) return { script: '', markup: source }
  return { script: m[1], markup: source.slice(0, m.index) + source.slice(m.index + m[0].length) }
}

/** Blank out comments and string contents (keeping newlines), so only code is scanned. */
function codeOnly(src: string): string {
  let out = ''
  let i = 0
  while (i < src.length) {
    let end = i
    if (src.startsWith('//', i)) {
      end = src.indexOf('\n', i)
      if (end === -1) end = src.length
    } else if (src.startsWith('/*', i)) {
      end = src.indexOf('*/', i + 2)
      end = end === -1 ? src.length : end + 2
    } else if (src[i] === "'" || src[i] === '"' || src[i] === '`') {
      const quote = src[i]
      end = i + 1
      while (end < src.length && src[end] !== quote) end += src[end] === '\\' ? 2 : 1
      end = Math.min(end + 1, src.length)
    }
    if (end === i) {
      out += src[i++]
      continue
    }
    out += src.slice(i, end).replace(/[^\n]/g, ' ')
    i = end
  }
  return out
}

type Scope = { kind: 'named'; name: string } | { kind: 'anonymous' } | { kind: 'block' }

/**
 * For each `unlock(` call in `code`, the named function it runs in directly,
 * or null when it sits in an arrow function, an anonymous function or no
 * function at all (top level, `$derived`, `$effect`, a timer callback…).
 * Expression-bodied arrows (`=> expr`) are taken to cover the rest of their
 * line, and the next line when `=>` ends one.
 */
function unlockCallers(code: string): (string | null)[] {
  const src = codeOnly(code)
  const out: (string | null)[] = []
  const stack: Scope[] = []
  /** Start offsets of lines that continue an expression arrow from the line above. */
  const arrowContinues = new Set<number>()
  const lineStart = (pos: number) => src.lastIndexOf('\n', pos - 1) + 1
  const token =
    /\bfunction\s+(\w+)\s*\([^)]*\)[^{;]*\{|\bfunction\s*\([^)]*\)[^{;]*\{|=>\s*\{|=>|\{|\}|\bunlock\s*\(/g
  for (let m = token.exec(src); m; m = token.exec(src)) {
    const t = m[0]
    if (m[1]) stack.push({ kind: 'named', name: m[1] })
    else if (t.startsWith('function') || (t.startsWith('=>') && t.endsWith('{'))) stack.push({ kind: 'anonymous' })
    else if (t === '=>') {
      const eol = src.indexOf('\n', m.index)
      if (eol !== -1 && src.slice(m.index + 2, eol).trim() === '') arrowContinues.add(eol + 1)
    } else if (t === '{') stack.push({ kind: 'block' })
    else if (t === '}') stack.pop()
    else {
      // An unlock( call.
      const start = lineStart(m.index)
      const inArrow = src.slice(start, m.index).includes('=>') || arrowContinues.has(start)
      const scope = [...stack].reverse().find((s) => s.kind !== 'block')
      out.push(scope?.kind === 'named' && !inArrow ? scope.name : null)
    }
  }
  return out
}

describe('unlockCallers', () => {
  it('finds a direct call in a named function', () => {
    expect(unlockCallers('function key(e: KeyboardEvent) {\n  if (x) audio?.unlock()\n}')).toEqual(['key'])
    expect(unlockCallers('function play(): void {\n  audio.unlock()\n}')).toEqual(['play'])
  })

  it('rejects calls in arrow callbacks, effects, anonymous functions and the top level', () => {
    expect(unlockCallers('function key() {\n  setTimeout(() => audio.unlock())\n}')).toEqual([null])
    expect(unlockCallers('function key() {\n  setTimeout(() =>\n    audio.unlock())\n}')).toEqual([null])
    expect(unlockCallers('function key() {\n  setTimeout(() => {\n    audio.unlock()\n  })\n}')).toEqual([null])
    expect(unlockCallers('function key() {}\n$effect(() => {\n  audio.unlock()\n})')).toEqual([null])
    expect(unlockCallers('function key() {}\nconst x = $derived(audio.unlock())')).toEqual([null])
    expect(unlockCallers('function key() {\n  run(function () {\n    audio.unlock()\n  })\n}')).toEqual([null])
    expect(unlockCallers('function key() {\n  if (a) {\n    b()\n  }\n}\naudio.unlock()')).toEqual([null])
  })

  it('ignores comments and strings', () => {
    expect(unlockCallers("// audio.unlock()\nconst s = 'unlock()'\nfunction key() {}")).toEqual([])
  })
})

describe('audio gestures', () => {
  for (const [file, source, handlers] of SCREENS) {
    const { script, markup } = parts(source)

    it(`${file} unlocks audio only directly in gesture handlers`, () => {
      const callers = unlockCallers(script)
      expect(callers.length).toBeGreaterThan(0)
      for (const c of callers) expect(handlers).toContain(c)
      expect(markup).not.toMatch(/unlock\s*\(/) // template handlers must be named script functions
    })

    it(`${file} never resumes, suspends or awaits the audio`, () => {
      expect(source).not.toMatch(/\.(resume|suspend)\(/)
      expect(source).not.toMatch(/await\s+audio/)
      expect(source).not.toMatch(/void\s+audio/)
    })
  }
})
