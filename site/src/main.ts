// Small extras only: the page reads and works without any of this.
import { isMac } from './platform'

// ── Not on a Mac: offer to send the link to one ─────────────────────────────

if (!isMac(navigator.userAgent, navigator.maxTouchPoints)) {
  document.documentElement.classList.add('not-mac')
  for (const box of document.querySelectorAll<HTMLElement>('[data-send]')) box.hidden = false
}

const pageUrl = () => location.href.split('#')[0]

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-share]')) {
  if (typeof navigator.share !== 'function') continue
  button.hidden = false
  button.addEventListener('click', () => {
    // Closing the share sheet rejects; that isn't an error.
    navigator.share({ title: 'Read Receipts', text: 'Your year in texts, wrapped up.', url: pageUrl() }).catch(() => {})
  })
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  const label = button.textContent
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pageUrl())
      button.textContent = 'Copied!'
    } catch {
      button.textContent = pageUrl()
    }
    setTimeout(() => (button.textContent = label), 4000)
  })
}

// ── Links to a question open it ─────────────────────────────────────────────

function openLinked() {
  const target = document.getElementById(location.hash.slice(1))
  if (target instanceof HTMLDetailsElement && !target.open) {
    target.open = true
    target.scrollIntoView()
  }
}
addEventListener('hashchange', openLinked)
openLinked()

// ── After Download: point at the install guide ───────────────────────────────
// The file downloads and the page stays put, so nothing else tells people what
// to do next. Scrolling doesn't navigate, so it can't cancel the download.

const note = document.querySelector<HTMLElement>('[data-download-note]')
const installTitle = document.getElementById('install-title')

for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-download]')) {
  link.addEventListener('click', (e) => {
    // Opening in a new tab or saving the link: leave the page alone.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (!note || !installTitle) return
    setTimeout(() => {
      note.hidden = false
      const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
      document.getElementById('install')?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' })
      // Keyboard and screen-reader users land on the guide too.
      installTitle.tabIndex = -1
      installTitle.focus({ preventScroll: true })
    }, 300)
  })
}

// ── Demo video: custom pause and sound buttons ──────────────────────────────

const video = document.querySelector<HTMLVideoElement>('[data-demo-video]')
const play = document.querySelector<HTMLButtonElement>('[data-video-play]')
const sound = document.querySelector<HTMLButtonElement>('[data-video-sound]')

if (video && play && sound) {
  video.controls = false
  play.parentElement!.hidden = false

  const sync = () => {
    play.textContent = video.paused ? 'Play' : 'Pause'
    sound.textContent = video.muted ? 'Sound on' : 'Sound off'
  }
  video.addEventListener('play', sync)
  video.addEventListener('pause', sync)
  video.addEventListener('volumechange', sync)

  play.addEventListener('click', () => {
    if (video.paused) void video.play()
    else video.pause()
  })
  sound.addEventListener('click', () => {
    video.muted = !video.muted
    if (!video.muted) void video.play()
  })

  // Reduced motion: show the poster and wait to be asked.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    video.autoplay = false
    video.pause()
  }
  sync()
}
