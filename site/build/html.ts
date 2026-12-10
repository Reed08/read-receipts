// A very small template step for the static pages:
//   <!--@if name--> … <!--@else--> … <!--@end-->    (also `!name`; no nesting)
//   {{name}}
// Unknown names and unbalanced blocks fail the build instead of shipping.

export function renderHtml(html: string, flags: Record<string, boolean>, values: Record<string, string>): string {
  const blocks = /<!--@if (!?)(\w+)-->([\s\S]*?)<!--@end-->/g
  const out = html.replace(blocks, (_, not: string, name: string, body: string) => {
    if (!(name in flags)) throw new Error(`Unknown flag in HTML: ${name}`)
    if (body.includes('<!--@if')) throw new Error(`Nested block inside @if ${name}`)
    const [yes, no = ''] = body.split('<!--@else-->')
    return flags[name] !== (not === '!') ? yes : no
  })
  const stray = out.match(/<!--@\w+/)
  if (stray) throw new Error(`Unbalanced template block: ${stray[0]}`)
  return out.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!(name in values)) throw new Error(`Unknown value in HTML: ${name}`)
    return values[name]
  })
}

/** `7_340_000` → `7 MB` (decimal, as macOS shows file sizes). */
export function megabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`
}
