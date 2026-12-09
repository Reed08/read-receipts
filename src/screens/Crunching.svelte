<script lang="ts">
  import type { Progress } from '../lib/stats/types'

  let { progress, onCancel }: { progress: Progress | null; onCancel(): void } = $props()

  const label = $derived.by(() => {
    if (!progress || progress.stage === 'opening') return 'Opening your messages (read-only)…'
    if (progress.stage === 'reading') return 'Reading your year…'
    if (progress.stage === 'crunching') return 'Crunching the numbers…'
    return 'Done'
  })
  const pct = $derived(progress?.stage === 'reading' && progress.total > 0 ? progress.done / progress.total : null)
</script>

<main class="screen">
  <h1>Wrapping it up</h1>
  <p role="status">{label}</p>
  <progress max="1" value={pct ?? undefined} aria-label="Progress"></progress>
  <p class="muted">Everything happens on this Mac.</p>
  <button class="linkish" onclick={onCancel}>Cancel</button>
</main>

<style>
  progress {
    width: 100%;
    accent-color: var(--accent);
  }
</style>
