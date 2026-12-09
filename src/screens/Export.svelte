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
  /** Each outcome shows beside the button that caused it. */
  let video = $state({ message: '', error: '' })
  let image = $state({ message: '', error: '' })
  /** Kept apart from save errors so a good preview can clear it. */
  let previewError = $state('')
  let abort: AbortController | null = null

  const shown = $derived(applyPrivacy(stats, { names }))
  const year = $derived(stats.meta.year)
  // From `shown`: a name setting can take away a slide whose words include a name.
  const exportable = $derived(exportableSlides(shown))
  const withheld = $derived(exportableSlides(stats).filter((d) => !exportable.includes(d)))
  const ids = $derived(picked ?? highlightSlides(shown).map((d) => d.id))
  const videoSlides = $derived(exportSlides(shown, { preset, ids }))
  const seconds = $derived(totalSeconds(videoSlides, shown))
  const tooLong = $derived(seconds > EXPORT_MAX_SECONDS)
  const stillSlide = $derived(exportable.find((d) => d.id === stillId) ?? exportable.find((d) => d.id === 'summary'))
  const wordsNote = $derived(
    names === 'full' ? 'Shows words from your messages' : 'Shows words from your messages, which may include names',
  )

  function presetSeconds(id: ExportPreset): number {
    return totalSeconds(exportSlides(shown, { preset: id, ids }), shown)
  }

  function clearOutcomes() {
    video = { message: '', error: '' }
    image = { message: '', error: '' }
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
        if (token !== previewToken) return
        // The last slide's image would pass for this one.
        if (preview) URL.revokeObjectURL(preview)
        preview = ''
        previewError = `Couldn't draw the preview: ${String(e)}`
      })
  })

  onDestroy(() => {
    previewToken++ // drop a preview still rendering, so its URL is never created
    abort?.abort()
    if (preview) URL.revokeObjectURL(preview)
  })

  async function saveVideo() {
    busy = 'video'
    clearOutcomes()
    progress = 0
    abort = new AbortController()
    try {
      const blob = await exportVideo({
        stats: shown,
        slides: videoSlides,
        onProgress: (p) => (progress = p),
        signal: abort.signal,
      })
      video.message = (await saveFile(blob, `Read Receipts ${year}.mp4`)) ? 'Video saved.' : ''
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') video.message = 'Export cancelled.'
      else video.error = e instanceof Error ? e.message : String(e)
    } finally {
      busy = null
      abort = null
    }
  }

  async function saveImage() {
    const slide = stillSlide
    if (!slide) return
    busy = 'image'
    clearOutcomes()
    try {
      const blob = await exportStill({ stats: shown, slide })
      const label = slide.id === 'summary' ? 'Summary' : slide.title
      image.message = (await saveFile(blob, `Read Receipts ${year} ${label}.png`)) ? 'Image saved.' : ''
    } catch (e) {
      image.error = e instanceof Error ? e.message : String(e)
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
        {#if withheld.length > 0}
          <p class="muted" aria-live="polite">
            Left out because it includes a name: {withheld.map((d) => d.title).join(', ')}.
          </p>
        {/if}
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
                    {#if d.needsText}<small>{wordsNote}</small>{/if}
                  </span>
                  <span class="length">{+videoSeconds(d, shown).toFixed(1)} s</span>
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
      <p class="status" aria-live="polite">{video.message}</p>
      {#if video.error}<p class="error" role="alert">{video.error}</p>{/if}

      <fieldset disabled={busy !== null}>
        <legend>Image</legend>
        <div class="image-row">
          <!-- Narrow windows only: the big preview is scrolled away by here. -->
          <div class="thumb" aria-hidden="true">
            {#if preview}<img src={preview} alt="" />{/if}
          </div>
          <div class="image-controls">
            <label class="pick">
              Slide
              <select value={stillSlide?.id} onchange={(e) => (stillId = e.currentTarget.value)}>
                {#each exportable as d (d.id)}
                  <option value={d.id}>{d.title}{d.needsText ? ' (your words)' : ''}</option>
                {/each}
              </select>
            </label>
            {#if stillSlide?.needsText}<small>{wordsNote}</small>{/if}
            <button class="secondary" onclick={saveImage} disabled={busy !== null || !stillSlide}>Save image</button>
          </div>
        </div>
      </fieldset>
      <p class="status" aria-live="polite">
        {#if busy === 'image'}Drawing the image…{:else}{image.message}{/if}
      </p>
      {#if previewError}<p class="error" role="alert">{previewError}</p>{/if}
      {#if image.error}<p class="error" role="alert">{image.error}</p>{/if}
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
    grid-template-columns: minmax(9rem, 14rem) minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;
  }
  .thumb {
    display: none;
  }
  @media (max-width: 34rem) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
    .layout .preview {
      position: static;
      max-width: 12rem;
    }
    .image-row .thumb {
      display: block;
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
  .thumb {
    flex: none;
    width: 6rem;
    aspect-ratio: 9 / 16;
    border-radius: 8px;
    overflow: hidden;
    background: #1d1147;
  }
  .preview img,
  .thumb img {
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
  fieldset > button,
  .image-controls button {
    margin-top: 0.5rem;
  }
  .image-row {
    display: flex;
    gap: 0.75rem;
    align-items: start;
  }
  .image-controls {
    flex: 1;
    min-width: 0;
  }
  .length {
    margin-left: auto;
    white-space: nowrap;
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
    /* Without a width, the longest option sets the column's size. */
    width: 0;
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
    margin: -0.5rem 0 1rem;
  }
  .status:empty {
    margin: 0;
  }
  .muted {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .error {
    color: #c62828;
  }
</style>
