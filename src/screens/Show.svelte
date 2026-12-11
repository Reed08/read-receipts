<script lang="ts">
  // The live show: a fixed 1080×1920 canvas scaled to fit, Stories-style
  // progress bars, tap / hold / keyboard input, and screen-reader text.
  import { onDestroy, onMount } from 'svelte'
  import type { LiveAudio } from '../lib/engine/audio'
  import { keyAction, Presses } from '../lib/engine/input'
  import { Player, type PlayerState } from '../lib/engine/player'
  import { createStage, type Stage } from '../lib/engine/stage'
  import { loadFonts } from '../lib/look/fonts'
  import { H, W } from '../lib/look/tokens'
  import type { SlideDef, SlideMode } from '../lib/slides/types'
  import type { WrappedStats } from '../lib/stats/types'

  interface Props {
    stats: WrappedStats
    slides: SlideDef[]
    /** Dev: replay one slide forever. */
    loop?: boolean
    /** Dev: freeze on this time (seconds) of the first slide. */
    freezeAt?: number
    /** Dev: answer the first gate with this choice before freezing. */
    pick?: number
    /** Dev: preview the video cut. */
    mode?: SlideMode
    reducedMotion?: boolean
    /**
     * Sound. The context is resumed only inside taps and key presses (the
     * Play click first); everything else here is a synchronous graph change.
     */
    audio?: LiveAudio
    /** A small reminder under the end-of-show buttons. */
    endNote?: string
    onExit?(): void
    /** The show couldn't start. An error and a Back button (`onExit`) are on screen. */
    onFail?(): void
    /** The viewer muted or unmuted. */
    onMuted?(muted: boolean): void
  }

  let {
    stats,
    slides,
    loop = false,
    freezeAt,
    pick,
    mode,
    reducedMotion,
    audio,
    endNote,
    onExit,
    onFail,
    onMuted,
  }: Props = $props()

  const HOLD_MS = 200

  let canvas: HTMLCanvasElement
  let stage: Stage | null = null
  let player: Player | null = null
  let ps = $state<PlayerState | null>(null)
  let error = $state('')
  let muted = $state(false)
  /** Set when the screen goes away, so an in-flight start-up stops itself. */
  let destroyed = false
  /** A hidden window draws nothing, so it plays nothing either. */
  let hidden = typeof document !== 'undefined' && document.hidden
  /** What the audio was last told, so it only hears about changes. */
  let silent: boolean | null = null

  /** Sound follows the show: silent until it starts, and while paused, ended or hidden. */
  function syncAudio() {
    const s = !ps || ps.paused || ps.ended || hidden
    if (s === silent) return
    silent = s
    audio?.setPaused(s)
  }

  const prefersReduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  onMount(async () => {
    // The audio object outlives this screen; show its real mute state.
    muted = audio?.muted ?? false
    try {
      await loadFonts()
      if (destroyed) return
      const created = await createStage({ canvas })
      if (destroyed) return created.destroy()
      stage = created
      player = new Player(stage, {
        stats,
        slides,
        loop,
        mode,
        reducedMotion: reducedMotion ?? prefersReduced,
        onState: (s) => {
          if (destroyed) return
          ps = s
          syncAudio()
        },
        onCue: (cue) => audio?.play(cue),
        onSlideStart: () => audio?.cutSfx(),
      })
      player.load(0)
      if (freezeAt !== undefined) {
        const gate = player.current?.gate
        if (pick !== undefined && gate) {
          player.freeze(gate.opensAt)
          player.choose(pick)
        }
        player.freeze(freezeAt)
      } else {
        player.start()
      }
    } catch (e) {
      error = `Couldn't start the show: ${String(e)}`
      if (!destroyed) onFail?.()
    }
  })

  onDestroy(() => {
    destroyed = true
    // Silence and disconnect first, then stop the player, then drop any hold:
    // releasing a hold on a live player would report "unpaused" after the
    // screen is gone.
    audio?.stop()
    player?.destroy()
    presses.cancel()
    stage?.destroy()
  })

  const presses = new Presses({
    holdMs: HOLD_MS,
    onHold: (held) => player?.setHeld(held),
    onTap: (e) => {
      // Screen position → canvas coordinates (0–1080, 0–1920).
      const r = canvas.getBoundingClientRect()
      player?.tap(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H)
    },
  })

  function down(e: PointerEvent) {
    if (e.button === 0) audio?.unlock()
    presses.down(e)
  }

  function key(e: KeyboardEvent) {
    const action = keyAction(e)
    if (!action) return
    e.preventDefault()
    // Escape works even if the show never started.
    if (action.type === 'exit') return onExit?.()
    if (!player) return
    audio?.unlock()
    if (action.type === 'next') player.next()
    else if (action.type === 'prev') player.prev()
    else if (action.type === 'pause') player.togglePaused()
    else if (action.type === 'mute') toggleMute()
    else player.choose(action.index)
  }

  /** Mute or unmute: the `m` key, or a button outside the show. Call it from the click itself. */
  export function toggleMute() {
    audio?.unlock()
    audio?.setMuted((muted = !muted))
    onMuted?.(muted)
  }

  /**
   * Hiding the window (minimized, app hidden) silences the show; it plays on
   * when visible again. If the system interrupted the audio meanwhile, the
   * next tap or key press resumes it.
   */
  function visibility() {
    if (destroyed) return
    hidden = document.hidden
    syncAudio()
  }

  /** "Want more?" buttons: a gesture like any tap. */
  function moreYes() {
    audio?.unlock()
    player?.enterBonus()
  }

  /** A screen-reader guess button: a gesture like any tap. */
  function chooseButton(i: number) {
    audio?.unlock()
    player?.choose(i)
  }

  let moreEl = $state<HTMLElement | null>(null)
  // The end prompt takes focus, so Space/Enter act on its button instead of doing nothing.
  $effect(() => {
    if (moreEl) moreEl.querySelector('button')?.focus()
  })

  // Derive from the slide, not `ps`: `ps` is a new object every frame.
  const slide = $derived(ps?.slide)
  const alt = $derived(slide ? slide.altText(stats) : '')
</script>

<svelte:window onkeydown={key} />
<svelte:document onvisibilitychange={visibility} />

<div class="show">
  <div class="frame">
    <canvas
      bind:this={canvas}
      width={W}
      height={H}
      aria-hidden="true"
      onpointerdown={down}
      onpointerup={(e) => presses.up(e)}
      onpointercancel={(e) => presses.cancel(e)}
      onpointerleave={(e) => presses.cancel(e)}
    ></canvas>

    {#if ps}
      <div class="bars" aria-hidden="true">
        {#each { length: ps.section.count } as _, j (j)}
          {@const i = ps.section.start + j}
          <div class="bar">
            <div
              class="fill"
              style:width="{i < ps.index ? 100 : i > ps.index ? 0 : (100 * ps.t) / ps.duration}%"
            ></div>
          </div>
        {/each}
      </div>
      {#if freezeAt === undefined && (ps.paused || muted)}
        <div class="paused" aria-hidden="true">{ps.paused ? 'Paused' : 'Muted'}</div>
      {/if}
    {/if}
    {#if ps?.ended && freezeAt === undefined}
      <div class="more" role="group" bind:this={moreEl} aria-label={ps.bonusPrompt ? 'Want more?' : 'The end'}>
        {#if ps.bonusPrompt}
          <h2>Want more?</h2>
          <p>A few extra slides, just for fun.</p>
          <button onclick={moreYes}>Bonus round</button>
          <button class="quiet" onclick={() => onExit?.()}>That's enough</button>
        {:else}
          <h2>That's a wrap.</h2>
          <p>Thanks for watching.</p>
          <button onclick={() => onExit?.()}>Done</button>
        {/if}
        {#if endNote}<p class="note">{endNote}</p>{/if}
      </div>
    {/if}
  </div>


  <div class="sr-only" aria-live="polite">
    {#if ps?.ended && freezeAt === undefined}
      {ps.bonusPrompt ? 'Want more? Use the buttons: Bonus round, or That\'s enough.' : "That's a wrap. Use the Done button."}
    {:else}
      {ps?.slide.title}. {alt}
    {/if}
  </div>
  {#if ps?.gate}
    <div class="sr-only" role="group" aria-label={ps.gate.prompt}>
      {#each ps.gate.choices as choice, i (i)}
        <button onclick={() => chooseButton(i)}>{i + 1}. {choice}</button>
      {/each}
    </div>
  {/if}
  {#if error}
    <div class="error" role="alert">
      <p>{error}</p>
      {#if onExit}<button onclick={onExit}>Back</button>{/if}
    </div>
  {/if}
</div>

<style>
  .show {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: #07050f;
    user-select: none;
    -webkit-user-select: none;
  }
  .frame {
    position: relative;
    height: min(100dvh, calc(100vw * 16 / 9));
    aspect-ratio: 9 / 16;
    container-type: inline-size;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: pointer;
  }
  .bars {
    position: absolute;
    top: 10px;
    left: 10px;
    right: 10px;
    display: flex;
    gap: 4px;
    pointer-events: none;
  }
  .bar {
    flex: 1;
    height: 3px;
    border-radius: 2px;
    background: rgb(255 255 255 / 0.3);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: rgb(255 255 255 / 0.95);
  }
  .paused {
    position: absolute;
    top: 22px;
    right: 14px;
    font: 600 12px/1 Inter, system-ui, sans-serif;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: rgb(255 255 255 / 0.8);
    pointer-events: none;
  }
  /* The end-of-show prompt: the last slide dims and blurs behind a centred card. */
  .more {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 3.2cqw;
    padding: 0 12cqw;
    text-align: center;
    background: radial-gradient(ellipse at center, rgb(18 12 38 / 0.88), rgb(7 5 15 / 0.96));
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    animation: more-in 0.5s ease-out;
  }
  .more h2 {
    margin: 0;
    font: 800 11cqw/1.05 'Bricolage Grotesque', system-ui, sans-serif;
    color: #fff;
  }
  .more p {
    margin: 0 0 3cqw;
    font: 500 4.2cqw/1.3 Inter, system-ui, sans-serif;
    color: rgb(255 255 255 / 0.7);
  }
  .more p.note {
    margin: 4cqw 0 0;
    font-size: 3.4cqw;
    color: rgb(255 255 255 / 0.65);
  }
  .more button {
    width: 100%;
    font: 700 4.4cqw/1 Inter, system-ui, sans-serif;
    padding: 4.2cqw 6cqw;
    border-radius: 999px;
    border: 0;
    background: #ffd23f;
    color: #120c26;
    cursor: pointer;
  }
  .more button:focus-visible {
    outline: 3px solid #fff;
    outline-offset: 3px;
  }
  .more button.quiet {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
  }
  @keyframes more-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .more {
      animation: none;
    }
  }
  .error {
    position: absolute;
    bottom: 1rem;
    left: 1rem;
    right: 1rem;
    text-align: center;
    color: #ff8a80;
  }
  .error button {
    font: inherit;
    font-weight: 600;
    padding: 0.55rem 1.2rem;
    border-radius: 999px;
    border: 1px solid #ff8a80;
    background: transparent;
    color: #fff;
    cursor: pointer;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
