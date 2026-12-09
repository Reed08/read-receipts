<script lang="ts">
  // Start card → the app's real show → end card. Nothing here talks to Tauri
  // or the network.
  import { LiveAudio } from '../../../src/lib/engine/audio'
  import { availableSlides, bonusRound, mainShow } from '../../../src/lib/slides/registry'
  import { demoStats } from '../../../src/lib/stats/demo'
  import { applyPrivacy } from '../../../src/lib/stats/privacy'
  import Show from '../../../src/screens/Show.svelte'
  import { isMac } from '../platform'
  import { hasWebGL } from './webgl'

  interface Props {
    /** The DMG link, or null before the first release. */
    download: string | null
  }
  let { download }: Props = $props()

  const stats = applyPrivacy(demoStats(), { names: 'full' })
  const slides = [...availableSlides(mainShow, stats), ...availableSlides(bonusRound, stats)]
  const audio = new LiveAudio()
  const onMac = isMac(navigator.userAgent, navigator.maxTouchPoints)

  type Screen = 'start' | 'show' | 'end' | 'unsupported'
  let screen = $state<Screen>(hasWebGL(() => document.createElement('canvas')) ? 'start' : 'unsupported')
  let copied = $state('')

  function play(sound: boolean) {
    audio.setMuted(!sound)
    // Inside the click, so the browser lets sound start (even if muted for now).
    audio.unlock()
    screen = 'show'
  }

  async function copyLink() {
    const url = new URL('../', location.href).href
    try {
      await navigator.clipboard.writeText(url)
      copied = 'Link copied.'
    } catch {
      copied = url
    }
  }

  /** The card that just appeared takes focus, so the keyboard carries on. */
  function focusFirst(node: HTMLElement) {
    node.querySelector<HTMLElement>('button, a')?.focus({ preventScroll: true })
  }
</script>

{#if screen === 'show'}
  <div class="theatre">
    <div class="top">
      <a href="../">← Read Receipts</a>
      <span class="tag">Demo · made-up data</span>
    </div>
    <div class="stage">
      <Show {stats} {slides} {audio} onExit={() => (screen = 'end')} />
    </div>
    <p class="hint">Tap or use the arrow keys · hold to pause</p>
  </div>
{:else if screen === 'start'}
  <div class="demo-card" use:focusFirst>
    <h1>Peek at a sample year</h1>
    <p class="tag">This is fake data, made up for the demo.</p>
    <p>Tap or use the arrow keys · hold to pause</p>
    <div class="buttons">
      <button class="btn btn-primary" type="button" onclick={() => play(true)}>Play with sound</button>
      <button class="btn btn-ghost" type="button" onclick={() => play(false)}>Play without sound</button>
    </div>
    <p><a href="../">Back to the site</a></p>
  </div>
{:else if screen === 'end'}
  <div class="demo-card" use:focusFirst>
    <h1>Now see your own year</h1>
    <p>That was made-up data. The app does the same with your messages, right on your Mac.</p>
    <div class="buttons">
      {#if download}
        <a class="btn btn-primary" href={download}>Download for Mac</a>
      {:else}
        <button class="btn btn-soon" type="button" disabled>Download for Mac: coming soon</button>
      {/if}
      <button class="btn btn-ghost" type="button" onclick={() => (screen = 'start')}>Watch again</button>
    </div>
    {#if !onMac}
      <p>
        Read Receipts runs on Macs.
        <button class="btn btn-small" type="button" onclick={copyLink}>Copy link</button>
      </p>
      <p role="status">{copied}</p>
    {/if}
    <p><a href="../">Back to the site</a></p>
  </div>
{:else}
  <div class="demo-card">
    <h1>This browser can’t draw the slides</h1>
    <p>The demo needs graphics support (WebGL) that’s missing or switched off here. Try a newer browser or another device.</p>
    <p><a href="../">Watch the video instead</a></p>
  </div>
{/if}

<style>
  /* The app's show fills the window; here it fills the space between our two bars. */
  .theatre {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: #07050f;
    padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    padding: 0 1rem;
    min-height: 2.75rem;
    font-size: 0.85rem;
  }
  .top a {
    color: var(--c-cream);
    padding: 0.5rem 0;
    text-decoration: none;
    font-weight: 600;
  }
  .stage {
    position: relative;
    flex: 1;
    min-height: 0;
    container-type: size;
  }
  .stage :global(.show) {
    position: absolute;
  }
  .stage :global(.frame) {
    height: min(100cqh, calc(100cqw * 16 / 9));
  }
  .hint {
    margin: 0;
    padding: 0.5rem 1rem 0.6rem;
    text-align: center;
    font-size: 0.8rem;
    color: rgb(255 244 228 / 0.75);
  }
  .tag {
    color: var(--c-sun);
    font-weight: 600;
  }
</style>
