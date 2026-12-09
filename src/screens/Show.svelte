<script lang="ts">
  // The live show: a fixed 1080×1920 canvas scaled to fit, Stories-style
  // progress bars, tap / hold / keyboard input, and screen-reader text.
  import { onDestroy, onMount } from 'svelte'
  import type { LiveAudio } from '../lib/engine/audio'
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
    /** Sound; unlocked by the click that started the show. */
    audio?: LiveAudio
    onExit?(): void
  }

  let { stats, slides, loop = false, freezeAt, pick, mode, reducedMotion, audio, onExit }: Props = $props()

  const HOLD_MS = 200

  let canvas: HTMLCanvasElement
  let stage: Stage | null = null
  let player: Player | null = null
  let ps = $state<PlayerState | null>(null)
  let error = $state('')
  let holdTimer = 0
  let holding = false
  let muted = $state(false)

  const prefersReduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  onMount(async () => {
    try {
      await loadFonts()
      stage = await createStage({ canvas })
      player = new Player(stage, {
        stats,
        slides,
        loop,
        mode,
        reducedMotion: reducedMotion ?? prefersReduced,
        onState: (s) => {
          const silent = s.paused || s.ended
          if (!ps || silent !== (ps.paused || ps.ended)) void audio?.setPaused(silent)
          ps = s
        },
        onCue: (cue) => audio?.play(cue),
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
    }
  })

  onDestroy(() => {
    void audio?.setPaused(true)
    player?.destroy()
    stage?.destroy()
  })

  function toCanvas(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }

  function down(e: PointerEvent) {
    if (e.button !== 0) return
    void audio?.unlock()
    holding = false
    clearTimeout(holdTimer)
    holdTimer = window.setTimeout(() => {
      holding = true
      player?.setHeld(true)
    }, HOLD_MS)
  }

  function up(e: PointerEvent) {
    clearTimeout(holdTimer)
    if (holding) {
      holding = false
      player?.setHeld(false)
      return
    }
    const { x, y } = toCanvas(e)
    player?.tap(x, y)
  }

  function cancel() {
    clearTimeout(holdTimer)
    if (holding) player?.setHeld(false)
    holding = false
  }

  function key(e: KeyboardEvent) {
    if (!player || e.metaKey || e.ctrlKey || e.altKey) return
    void audio?.unlock()
    if (e.key === 'ArrowRight' || e.key === ' ') player.next()
    else if (e.key === 'ArrowLeft') player.prev()
    else if (e.key === 'Escape') onExit?.()
    else if (e.key === 'p' || e.key === 'k') player.togglePaused()
    else if (e.key === 'm') audio?.setMuted((muted = !muted))
    else if (/^[1-9]$/.test(e.key)) player.choose(Number(e.key) - 1)
    else return
    e.preventDefault()
  }

  const alt = $derived(ps ? ps.slide.altText(stats) : '')
</script>

<svelte:window onkeydown={key} />

<div class="show">
  <div class="frame">
    <canvas
      bind:this={canvas}
      width={W}
      height={H}
      aria-hidden="true"
      onpointerdown={down}
      onpointerup={up}
      onpointercancel={cancel}
      onpointerleave={cancel}
    ></canvas>

    {#if ps}
      <div class="bars" aria-hidden="true">
        {#each { length: ps.count } as _, i (i)}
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
  </div>

  <div class="sr-only" aria-live="polite">{ps?.slide.title}. {alt}</div>
  {#if ps?.gate}
    <div class="sr-only" role="group" aria-label={ps.gate.prompt}>
      {#each ps.gate.choices as choice, i (i)}
        <button onclick={() => player?.choose(i)}>{i + 1}. {choice}</button>
      {/each}
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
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
  .error {
    position: absolute;
    bottom: 1rem;
    color: #ff8a80;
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
