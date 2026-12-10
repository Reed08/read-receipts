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
