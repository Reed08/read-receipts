// Regenerates the website's media from the demo data (made-up people only):
// the slide stills, the video poster and the demo video.
//
// Needs the dev server running (`pnpm dev`), ffmpeg, and Playwright's WebKit.
// Playwright isn't a project dependency; point at any folder that has it:
//   npm i --prefix /tmp/pw playwright && npx --prefix /tmp/pw playwright install webkit
//   PLAYWRIGHT_DIR=/tmp/pw node site/scripts/make-assets.mjs [stills|video]

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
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

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const work = mkdtempSync(join(tmpdir(), 'rr-site-'))
const browser = await webkit.launch()
try {
  mkdirSync(join(out, 'stills'), { recursive: true })

  if (only !== 'video') {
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

  if (only !== 'stills') {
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
} finally {
  await browser.close()
  rmSync(work, { recursive: true, force: true })
}
