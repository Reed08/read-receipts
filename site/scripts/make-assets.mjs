// Regenerates the website's media from the demo data (made-up people only):
// the slide stills, the video poster, the demo video and the link preview
// image (og.jpg, built from the stills).
//
// Needs the dev server running (`pnpm dev`), ffmpeg, and Playwright's WebKit.
// Playwright isn't a project dependency; point at any folder that has it:
//   npm i --prefix /tmp/pw playwright && npx --prefix /tmp/pw playwright install webkit
//   PLAYWRIGHT_DIR=/tmp/pw node site/scripts/make-assets.mjs [stills|video|og]
// `og` alone needs no dev server.

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (!process.env.PLAYWRIGHT_DIR) throw new Error('Set PLAYWRIGHT_DIR (see the top of this file)')
const { webkit } = createRequire(join(process.env.PLAYWRIGHT_DIR, 'package.json'))('playwright')

const APP = process.env.APP_URL ?? 'http://localhost:1420'
const out = fileURLToPath(new URL('../public/', import.meta.url))
const only = process.argv[2]
const MAX_VIDEO_BYTES = 8_000_000

/** slide id → the moment (seconds into its video cut) that makes the best still. */
const STILLS = {
  'year-in-texts': 30,
  'popped-off': 30,
  'laugh-report': 30,
  'emoji-podium': 30,
  'top-5': 30,
  summary: 30,
}

/** The 1200×630 image chat apps show for a link to the site. Everything is inlined. */
function ogPage() {
  const data = (path, type) =>
    `data:${type};base64,${readFileSync(fileURLToPath(new URL(path, import.meta.url))).toString('base64')}`
  const font = (name, file) =>
    `@font-face { font-family: ${name}; src: url(${data(`../../src/assets/fonts/${file}`, 'font/ttf')}); font-weight: 100 900 }`
  const still = (id, css) => `<img src="${data(`../public/stills/${id}.jpg`, 'image/jpeg')}" style="${css}">`
  return `<style>
    ${font('Display', 'BricolageGrotesque-Variable.ttf')}
    ${font('Body', 'Inter-Variable.ttf')}
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; position: relative; color: #fff4e4;
      background: radial-gradient(600px 420px at 85% 15%, #ff6fcf66, transparent 70%),
        radial-gradient(520px 420px at 0% 90%, #3b5bff77, transparent 70%), linear-gradient(#3a1c8c, #120c26) }
    h1 { position: absolute; left: 72px; top: 150px; margin: 0; font: 800 124px/0.9 Display; letter-spacing: -4px }
    p { position: absolute; left: 72px; top: 414px; margin: 0; padding: 18px 28px; background: #ffd23f; color: #120c26;
      border-radius: 34px 34px 34px 6px; font: 700 34px/1.2 Display; transform: rotate(-1.5deg) }
    small { position: absolute; left: 74px; top: 530px; font: 600 24px Body; color: #c9bff0 }
    .icon { position: absolute; left: 72px; top: 52px; width: 72px }
    img:not(.icon) { position: absolute; width: 250px; border-radius: 26px; box-shadow: 0 24px 50px #0008 }
  </style>
  <img class="icon" src="${data('../../assets/icon.svg', 'image/svg+xml')}">
  <h1>Read<br>Receipts</h1>
  <p>Your year in texts, wrapped up.</p>
  <small>A free Mac app. Nothing leaves your Mac.</small>
  ${still('popped-off', 'left:650px; top:150px; transform:rotate(-9deg)')}
  ${still('emoji-podium', 'left:910px; top:170px; transform:rotate(9deg)')}
  ${still('year-in-texts', 'left:780px; top:95px')}`
}

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const work = mkdtempSync(join(tmpdir(), 'rr-site-'))
const browser = await webkit.launch()
try {
  mkdirSync(join(out, 'stills'), { recursive: true })

  if (!only || only === 'stills') {
    const page = await browser.newPage({ viewport: { width: 540, height: 960 } })
    for (const [id, t] of Object.entries(STILLS)) {
      await page.goto(`${APP}/?slide=${id}&mode=video&t=${t}`)
      await page.waitForTimeout(1500)
      // The progress bars are part of the live show, not the slide.
      await page.addStyleTag({ content: '.bars, .more { display: none !important }' })
      const png = join(work, `${id}.png`)
      await page.screenshot({ path: png })
      ffmpeg('-i', png, '-q:v', '4', join(out, 'stills', `${id}.jpg`))
      console.log(`still ${id}`)
    }
    await page.close()
  }

  if (!only || only === 'video') {
    const page = await browser.newPage({ viewport: { width: 900, height: 1000 }, acceptDownloads: true })
    await page.goto(`${APP}/?screen=export`)
    const download = page.waitForEvent('download', { timeout: 240_000 })
    await page.getByRole('button', { name: /save video|export video/i }).first().click()
    const raw = join(work, 'raw.mp4')
    await (await download).saveAs(raw)

    const video = join(out, 'demo.mp4')
    // The export is ~10 Mb/s; this brings a minute of video under the limit.
    ffmpeg(
      '-i', raw,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-maxrate', '900k', '-bufsize', '2M',
      '-pix_fmt', 'yuv420p', '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart',
      video,
    )
    const bytes = statSync(video).size
    console.log(`demo.mp4: ${(bytes / 1e6).toFixed(1)} MB`)
    if (bytes > MAX_VIDEO_BYTES) throw new Error('demo.mp4 is over 8 MB')
    // The poster is a frame from the opening, once the year is on screen.
    ffmpeg('-ss', '2.4', '-i', video, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '4', join(out, 'poster.jpg'))
  }

  if (!only || only === 'og') {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
    await page.setContent(ogPage())
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(500)
    const png = join(work, 'og.png')
    await page.screenshot({ path: png })
    ffmpeg('-i', png, '-q:v', '3', join(out, 'og.jpg'))
    console.log('og.jpg')
  }
} finally {
  await browser.close()
  rmSync(work, { recursive: true, force: true })
}
