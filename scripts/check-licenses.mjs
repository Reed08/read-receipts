// Fails if a production JS dependency has a license that isn't on the
// GPL-compatible allow-list (PLAN.md R1). Run: pnpm check:licenses
import { execFileSync } from 'node:child_process'

const ALLOWED = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'MPL-2.0', 'OFL-1.1', 'CC0-1.0', '0BSD', 'Unlicense'])

const out = JSON.parse(execFileSync('pnpm', ['licenses', 'list', '--prod', '--json'], { encoding: 'utf8', maxBuffer: 1 << 26 }))
const bad = []
for (const [license, pkgs] of Object.entries(out)) {
  // "(MIT OR Apache-2.0)" is fine if any alternative is allowed.
  const parts = license.replace(/[()]/g, '').split(/\s+(?:OR|AND)\s+/)
  const ok = license.includes(' AND ') ? parts.every((p) => ALLOWED.has(p)) : parts.some((p) => ALLOWED.has(p))
  if (!ok) for (const p of pkgs) bad.push(`${p.name}@${p.versions.join(',')}: ${license}`)
}
if (bad.length) {
  console.error('Disallowed or unknown licenses:\n' + bad.join('\n'))
  process.exit(1)
}
console.log(`licenses ok (${Object.keys(out).join(', ')})`)
