<script lang="ts">
  // Dev-only debug screen (from M2): proves the pipeline end to end with a
  // counts-only table and the WebCodecs smoke test.
  import { onMount } from 'svelte'
  import { accessStatus, availableYears, computeStats, inTauri } from '../lib/api'
  import { demoStats } from '../lib/stats/demo'
  import { countsSummary, type SummaryRow } from '../lib/stats/summary'
  import type { AccessStatus, Progress, StatsOptions } from '../lib/stats/types'
  import { reportSmoke, runSmoke, type SmokeReport } from '../lib/debug/smoke'
  import type { MusicCheck } from '../lib/debug/musicCheck'

  const tauri = inTauri()
  let rows = $state<SummaryRow[]>([])
  let source = $state('')
  let busy = $state(false)
  let error = $state('')
  let progress = $state('')
  let access = $state<AccessStatus | null>(null)
  let smoke = $state<SmokeReport | null>(null)
  let music = $state<MusicCheck[] | null>(null)
  let musicBusy = $state(false)

  /** Render the music and measure it (levels, loop seam, room for the SFX). */
  async function checkMusic() {
    musicBusy = true
    error = ''
    try {
      const { checkMusic } = await import('../lib/debug/musicCheck')
      music = await checkMusic()
    } catch (e) {
      error = String(e)
    } finally {
      musicBusy = false
    }
  }

  function loadDemo() {
    error = ''
    rows = countsSummary(demoStats())
    source = 'Demo data (synthetic)'
  }

  function describe(p: Progress): string {
    switch (p.stage) {
      case 'opening':
        return 'Opening…'
      case 'reading':
        return `Reading ${p.done.toLocaleString('en-US')} of ${p.total.toLocaleString('en-US')}`
      case 'crunching':
        return 'Crunching…'
      case 'done':
        return `Done in ${p.millis} ms`
    }
  }

  /** The fixture is a 2026 year in New York; real data uses the system zone and its newest year. */
  async function optionsFor(status: AccessStatus): Promise<StatsOptions> {
    const base = { includeText: false, excludedPeople: [] }
    if (status.usingFixture) return { ...base, year: 2026, tz: 'America/New_York' }
    const years = await availableYears(null)
    return { ...base, year: years[0] ?? new Date().getFullYear(), tz: null }
  }

  async function loadData() {
    busy = true
    error = ''
    try {
      const status = access ?? (access = await accessStatus())
      const opts = await optionsFor(status)
      const stats = await computeStats(opts, 'mac', (p) => (progress = describe(p)))
      rows = countsSummary(stats)
      source = status.usingFixture ? 'Synthetic database (debug build)' : 'Your Messages'
    } catch (e) {
      error = String(e)
    } finally {
      busy = false
    }
  }

  onMount(async () => {
    if (!tauri) return
    access = await accessStatus()
    if (import.meta.env.DEV) {
      smoke = await runSmoke()
      await reportSmoke(smoke)
    }
  })
</script>

<main>
  <h1>Read Receipts</h1>
  <p class="tagline">Your year in texts, wrapped up.</p>

  <div class="actions">
    <button onclick={loadDemo}>Load demo</button>
    {#if tauri}
      <button onclick={loadData} disabled={busy}>
        {access?.usingFixture ? 'Load fixture' : 'Load my Messages'}
      </button>
    {/if}
    <button onclick={checkMusic} disabled={musicBusy}>Check music</button>
  </div>

  {#if progress && busy}<p class="muted" aria-live="polite">{progress}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if rows.length}
    <table>
      <caption>{source}</caption>
      <tbody>
        {#each rows as row (row.label)}
          <tr><th scope="row">{row.label}</th><td>{row.value}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}

  {#if musicBusy}<p class="muted" aria-live="polite">Rendering the music…</p>{/if}
  {#if music}
    <table class="music">
      <caption>Music check</caption>
      <tbody>
        {#each music as c (c.name)}
          <tr><th scope="row">{c.pass ? '✓' : '✗'} {c.name}</th><td>{c.value}</td></tr>
        {/each}
      </tbody>
    </table>
  {/if}

  {#if smoke}
    <section class="smoke" aria-label="WebCodecs smoke test">
      <h2>WebCodecs (debug)</h2>
      <ul>
        <li>VideoEncoder: {smoke.videoEncoder ? 'yes' : 'no'}</li>
        <li>AudioEncoder: {smoke.audioEncoder ? 'yes' : 'no'}</li>
        <li>H.264 (avc): {smoke.avc ? 'yes' : 'no'}</li>
        <li>H.264 at 1080×1920, 30 fps: {smoke.avc1080x1920 ? 'yes' : 'no'}</li>
        <li>AAC: {smoke.aac ? 'yes' : 'no'}</li>
      </ul>
      <p class="muted">{smoke.userAgent}</p>
    </section>
  {/if}

  <p class="muted footnote">Nothing leaves your Mac. No internet, no analytics. Messages are read, never changed.</p>
</main>

<style>
  main {
    max-width: 30rem;
    margin: 0 auto;
    padding: 2rem 1rem 3rem;
  }
  h1 {
    margin: 0;
    font-size: 2rem;
  }
  h2 {
    font-size: 1rem;
    margin: 0 0 0.5rem;
  }
  .tagline,
  .muted {
    color: var(--muted);
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    margin: 1.5rem 0;
  }
  button {
    font: inherit;
    padding: 0.55rem 1rem;
    border-radius: 999px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: white;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  caption {
    text-align: left;
    color: var(--muted);
    padding-bottom: 0.5rem;
  }
  th,
  td {
    text-align: left;
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--line);
    font-weight: normal;
  }
  td {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .error {
    color: #c62828;
  }
  .music {
    margin-top: 1.5rem;
  }
  .music th {
    padding-right: 1rem;
  }
  .smoke {
    margin-top: 2rem;
    padding-top: 1rem;
    border-top: 1px solid var(--line);
  }
  .smoke ul {
    padding-left: 1.1rem;
    margin: 0;
  }
  .footnote {
    margin-top: 2rem;
    font-size: 0.85rem;
  }
</style>
