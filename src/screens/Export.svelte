<script lang="ts">
  // Export: pick how names appear and which slides to share (with a live
  // preview of the image), then save a video or an image. No choice is
  // remembered, and nothing is written anywhere but the path the user picks in
  // the save dialog.
  import { onDestroy } from 'svelte'
  import { exportStill, exportVideo } from '../lib/engine/exporter'
  import { saveFile } from '../lib/save'
  import {
    clock,
    EXPORT_LONG_SECONDS,
    EXPORT_MAX_SECONDS,
    exportableSlides,
    exportSlides,
    highlightSlides,
    totalSeconds,
    videoSeconds,
    type ExportPreset,
  } from '../lib/slides/registry'
  import { applyPrivacy, DEFAULT_NAME_MODE, NAME_MODES, type NameMode } from '../lib/stats/privacy'
  import type { WrappedStats } from '../lib/stats/types'

  interface Props {
    /** Raw stats; privacy is applied here. */
    stats: WrappedStats
    onBack(): void
  }
  let { stats, onBack }: Props = $props()

  const PRESETS: { id: ExportPreset; label: string }[] = [
    { id: 'highlight', label: 'Highlight' },
    { id: 'full', label: 'Full show' },
    { id: 'custom', label: 'Custom' },
  ]

  let preset = $state<ExportPreset>('highlight')
  /** The custom checklist; null until it's touched, meaning the highlight set. */
  let picked = $state.raw<string[] | null>(null)
  /** The slide whose last frame is the image. */
  let stillId = $state('summary')
  let names = $state<NameMode>(DEFAULT_NAME_MODE)
  let preview = $state('')
  let busy = $state<'video' | 'image' | null>(null)
  let progress = $state(0)
  let message = $state('')
  let error = $state('')
  /** Kept apart from save errors so a good preview can clear it. */
  let previewError = $state('')
  let abort: AbortController | null = null

  const shown = $derived(applyPrivacy(stats, { names }))
  const year = $derived(stats.meta.year)
  // Availability and lengths don't depend on names, so these read the raw stats
  // (and the preview isn't redrawn when only the checklist changes).
  const exportable = $derived(exportableSlides(stats))
  const ids = $derived(picked ?? highlightSlides(stats).map((d) => d.id))
  const videoSlides = $derived(exportSlides(stats, { preset, ids }))
  const seconds = $derived(totalSeconds(videoSlides, stats))
  const tooLong = $derived(seconds > EXPORT_MAX_SECONDS)
  const stillSlide = $derived(exportable.find((d) => d.id === stillId))

  function presetSeconds(id: ExportPreset): number {
    return totalSeconds(exportSlides(stats, { preset: id, ids }), stats)
  }

  function toggle(id: string, on: boolean) {
    picked = on ? [...ids, id] : ids.filter((x) => x !== id)
  }

  // Re-render the preview whenever the name choice changes.
  let previewToken = 0
  $effect(() => {
    const s = shown
    const slide = stillSlide
    if (!slide) return
    const token = ++previewToken
    exportStill({ stats: s, slide })
      .then((blob) => {
        if (token !== previewToken) return
        if (preview) URL.revokeObjectURL(preview)
        preview = URL.createObjectURL(blob)
        previewError = ''
      })
      .catch((e) => {
        // A superseded or abandoned preview mustn't overwrite the current message.
        if (token === previewToken) previewError = `Couldn't draw the preview: ${String(e)}`
      })
  })

  onDestroy(() => {
    previewToken++ // drop a preview still rendering, so its URL is never created
    abort?.abort()
    if (preview) URL.revokeObjectURL(preview)
  })

  async function saveVideo() {
    busy = 'video'
    error = message = ''
    progress = 0
    abort = new AbortController()
    try {
      const blob = await exportVideo({
        stats: shown,
        slides: videoSlides,
        onProgress: (p) => (progress = p),
        signal: abort.signal,
      })
      message = (await saveFile(blob, `Read Receipts ${year}.mp4`)) ? 'Video saved.' : ''
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') message = 'Export cancelled.'
      else error = e instanceof Error ? e.message : String(e)
    } finally {
      busy = null
      abort = null
    }
  }

  async function saveImage() {
    const slide = stillSlide
    if (!slide) return
    busy = 'image'
    error = message = ''
    try {
      const blob = await exportStill({ stats: shown, slide })
      const label = slide.id === 'summary' ? 'Summary' : slide.title
      message = (await saveFile(blob, `Read Receipts ${year} ${label}.png`)) ? 'Image saved.' : ''
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      busy = null
    }
  }
</script>

<main>
  <button class="link" onclick={onBack} disabled={busy !== null}>← Back</button>
  <h1>Share your year</h1>

  <div class="layout">
    <div class="preview" aria-hidden="true">
      {#if preview}<img src={preview} alt="" />{/if}
    </div>

    <div class="controls">
      <fieldset disabled={busy !== null}>
        <legend>Names in the video and image</legend>
        {#each NAME_MODES as mode (mode.id)}
          <label>
            <input type="radio" name="names" value={mode.id} bind:group={names} />
            {mode.label}
          </label>
        {/each}
      </fieldset>

      <fieldset disabled={busy !== null}>
        <legend>Video</legend>
        {#each PRESETS as p (p.id)}
          <label>
            <input type="radio" name="preset" value={p.id} bind:group={preset} />
            {p.label}
            <span class="length">{clock(presetSeconds(p.id))}</span>
          </label>
        {/each}

        {#if preset === 'custom'}
          <ul class="slides" aria-label="Slides in the video">
            {#each exportable as d (d.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={ids.includes(d.id)}
                    onchange={(e) => toggle(d.id, e.currentTarget.checked)}
                  />
                  <span>
                    {d.title}
                    {#if d.needsText}<small>Shows words from your messages</small>{/if}
                  </span>
                  <span class="length">{+videoSeconds(d, stats).toFixed(1)} s</span>
                </label>
              </li>
            {/each}
          </ul>
        {/if}

        <p class="total" aria-live="polite">
          {videoSlides.length} {videoSlides.length === 1 ? 'slide' : 'slides'}, {clock(seconds)}
        </p>
        {#if tooLong}
          <p class="error">
            Videos can be up to {clock(EXPORT_MAX_SECONDS)}. Untick a few slides to export.
          </p>
        {:else if seconds > EXPORT_LONG_SECONDS}
          <p class="muted">Some apps trim videos longer than a minute.</p>
        {:else if videoSlides.length === 0}
          <p class="muted">
            {preset === 'custom' && exportable.length > 0
              ? 'Pick at least one slide.'
              : "There isn't enough in this year's texts to make this video."}
          </p>
        {/if}

        <button onclick={saveVideo} disabled={busy !== null || videoSlides.length === 0 || tooLong}>
          Export video
        </button>
      </fieldset>

      {#if busy === 'video'}
        <div class="progress">
          <progress max="1" value={progress} aria-label="Export progress"></progress>
          <span>{Math.round(progress * 100)}%</span>
          <button class="link" onclick={() => abort?.abort()}>Cancel</button>
        </div>
      {/if}

      <fieldset disabled={busy !== null}>
        <legend>Image</legend>
        <label class="pick">
          Slide
          <select bind:value={stillId}>
            {#each exportable as d (d.id)}
              <option value={d.id}>{d.title}{d.needsText ? ' (shows your words)' : ''}</option>
            {/each}
          </select>
        </label>
        <button class="secondary" onclick={saveImage} disabled={busy !== null || !stillSlide}>Save image</button>
      </fieldset>

      <p class="status" aria-live="polite">
        {#if busy === 'image'}Drawing the image…{:else}{message}{/if}
      </p>
      {#if previewError}<p class="error" role="alert">{previewError}</p>{/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      <p class="muted">Rendered on this Mac. Saved only where you choose.</p>
    </div>
  </div>
</main>

<style>
  main {
    max-width: 44rem;
    margin: 0 auto;
    padding: 1.5rem 1.25rem 3rem;
  }
  h1 {
    margin: 0.5rem 0 1.5rem;
    font: 800 2.2rem/1.05 'Bricolage Grotesque', system-ui, sans-serif;
    letter-spacing: -0.02em;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(9rem, 14rem) 1fr;
    gap: 1.5rem;
    align-items: start;
  }
  @media (max-width: 34rem) {
    .layout {
      grid-template-columns: 1fr;
    }
    .layout .preview {
      position: static;
      max-width: 12rem;
    }
  }
  .preview {
    position: sticky;
    top: 1rem;
    aspect-ratio: 9 / 16;
    border-radius: 14px;
    overflow: hidden;
    background: #1d1147;
  }
  .preview img {
    width: 100%;
    height: 100%;
    display: block;
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 0.75rem 1rem 1rem;
    margin: 0 0 1rem;
    min-width: 0;
  }
  legend {
    padding: 0 0.3rem;
    color: var(--muted);
  }
  label {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.25rem 0;
  }
  fieldset > button {
    margin-top: 0.5rem;
  }
  .length {
    margin-left: auto;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .slides {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0.25rem 0.75rem;
    max-height: 15rem;
    overflow-y: auto;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  small {
    display: block;
    color: var(--muted);
  }
  .total {
    margin: 0.5rem 0 0;
    font-weight: 600;
  }
  fieldset p {
    margin-bottom: 0;
  }
  .pick select {
    flex: 1;
    min-width: 0;
    font: inherit;
  }
  button {
    font: inherit;
    font-weight: 600;
    padding: 0.65rem 1.2rem;
    border-radius: 999px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: white;
    cursor: pointer;
  }
  button.secondary {
    background: transparent;
    color: var(--accent);
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: var(--muted);
    font-weight: normal;
  }
  .progress {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  progress {
    flex: 1;
    accent-color: var(--accent);
  }
  .status {
    min-height: 1.4em;
    margin: 0.5rem 0 0;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .error {
    color: #c62828;
  }
</style>
