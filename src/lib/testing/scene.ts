// Test-only: a plain snapshot of everything visible in a Pixi scene graph,
// so two renders can be compared without a GPU. Hidden or fully transparent
// subtrees aren't drawn, so they're recorded as hidden without their
// (possibly stale) transforms.

import { Text, type Container } from 'pixi.js'

// `+ 0` turns −0 into 0.
const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0

export function snapshotScene(root: Container): unknown[] {
  const out: unknown[] = []
  const walk = (c: Container, path: string) => {
    if (!c.visible || c.alpha === 0) {
      out.push([path, 'hidden'])
      return
    }
    out.push([
      path,
      round(c.x),
      round(c.y),
      round(c.scale.x),
      round(c.scale.y),
      round(c.rotation),
      round(c.alpha),
      c instanceof Text ? c.text : null,
    ])
    c.children.forEach((child, i) => walk(child, `${path}/${i}`))
  }
  walk(root, root.label || 'root')
  return out
}

/** The first few differing rows between two snapshots, for readable failures. */
export function sceneDiff(a: unknown[], b: unknown[], max = 3): string[] {
  const out: string[] = []
  const n = Math.max(a.length, b.length)
  for (let i = 0; i < n && out.length < max; i++) {
    const x = JSON.stringify(a[i])
    const y = JSON.stringify(b[i])
    if (x !== y) out.push(`${x} ≠ ${y}`)
  }
  return out
}
