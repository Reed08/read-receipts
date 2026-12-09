// Checks the built site (part of `pnpm build:site`):
//  1. every internal link, file and #anchor resolves;
//  2. pages load nothing from other sites: the only off-site addresses are
//     plain links to GitHub (and the site's own address in link previews);
//  3. scripts and styles contain no web address beyond a few that are only
//     ever text (error-message links and the like).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SITE = 'https://readreceipts.reed920.xyz/'
const LINKABLE = 'https://github.com/'
/**
 * Strings in the bundles that are never fetched. Same list as the app's CI
 * check, plus the project's own repo and site. Each must end where the allowed
 * part ends, so a look-alike (`…reed920.xyz.example.com`) doesn't pass.
 */
const TEXT_ONLY =
  /^https?:\/\/(svelte\.dev\/e\/|www\.pixijs\.com\/|www\.w3\.org\/|aomediacodec\.github\.io\/|rolldown\.rs\/|www\.webmproject\.org\/|(github\.com\/Reed08\/read-receipts|readreceipts\.reed920\.xyz)(?=[/?#]|$))/

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )

const idsIn = (html) => new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]))

/** Returns a list of problems; empty means the site is fine. */
export function checkSite(root) {
  const problems = []
  for (const file of walk(root)) {
    const name = relative(root, file)
    if (/\.(js|css)$/.test(file)) {
      for (const [url] of readFileSync(file, 'utf8').matchAll(/https?:\/\/[^"'` )<>\\]+/g)) {
        if (!TEXT_ONLY.test(url)) problems.push(`${name}: unexpected address ${url}`)
      }
      for (const [, url] of readFileSync(file, 'utf8').matchAll(/url\(\s*["']?(\/\/[^"')]+)/g)) {
        problems.push(`${name}: loads from another site: ${url}`)
      }
    }
    if (!file.endsWith('.html')) continue

    const html = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    for (const [tag, element] of html.matchAll(/<([a-z]+)\b[^>]*>/g)) {
      for (const [, attr, value] of tag.matchAll(/\s(href|src|poster|content)="([^"]*)"/g)) {
        // `content` is only an address on link-preview tags.
        if (attr === 'content' && !value.startsWith(SITE)) {
          if (/^(https?:)?\/\//.test(value)) problems.push(`${name}: off-site address ${value}`)
          continue
        }
        if (value.startsWith(SITE)) {
          check(value.slice(SITE.length), root, value)
        } else if (/^(https?:)?\/\//.test(value)) {
          const plainLink = element === 'a' && attr === 'href' && value.startsWith(LINKABLE)
          if (!plainLink) problems.push(`${name}: <${element} ${attr}> points off-site: ${value}`)
        } else if (value.startsWith('/')) {
          problems.push(`${name}: root-relative address breaks under a subfolder: ${value}`)
        } else if (!/^(data|mailto):/.test(value)) {
          check(value, dirname(file), value)
        }
      }
    }

    function check(address, from, shown) {
      const [path, anchor] = address.split('#')
      let target = path ? resolve(from, path.split('?')[0]) : from === root ? join(root, 'index.html') : file
      if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html')
      if (!existsSync(target)) problems.push(`${name}: broken link ${shown}`)
      else if (anchor && !idsIn(readFileSync(target, 'utf8')).has(anchor))
        problems.push(`${name}: no #${anchor} for link ${shown}`)
    }
  }
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const problems = checkSite(fileURLToPath(new URL('../dist/', import.meta.url)))
  if (problems.length) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log('site check: links resolve, nothing loads from other sites')
}
