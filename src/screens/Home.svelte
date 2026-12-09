<script lang="ts">
  // The M3 entry screen: play or export the demo. Onboarding replaces it in M5.
  interface Props {
    onPlay(): void
    onExport(): void
    onDebug?(): void
  }
  let { onPlay, onExport, onDebug }: Props = $props()
</script>

<main>
  <h1>Read Receipts</h1>
  <p class="tagline">Your year in texts, wrapped up.</p>
  <div class="actions">
    <button onclick={onPlay}>Play demo</button>
    <button class="secondary" onclick={onExport}>Export</button>
  </div>
  <p class="muted footnote">Nothing leaves your Mac. No internet, no analytics. Messages are read, never changed.</p>
  {#if onDebug}
    <button class="link" onclick={onDebug}>Debug view</button>
  {/if}
</main>

<style>
  main {
    max-width: 30rem;
    margin: 0 auto;
    padding: 4rem 1.25rem 3rem;
  }
  h1 {
    margin: 0;
    font: 800 2.6rem/1.05 'Bricolage Grotesque', system-ui, sans-serif;
    letter-spacing: -0.02em;
  }
  .tagline,
  .muted {
    color: var(--muted);
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    margin: 2rem 0;
  }
  button {
    font: inherit;
    font-weight: 600;
    padding: 0.7rem 1.3rem;
    border-radius: 999px;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: white;
    cursor: pointer;
  }
  .secondary {
    background: transparent;
    color: var(--accent);
  }
  .link {
    background: none;
    border: none;
    padding: 0;
    color: var(--muted);
    text-decoration: underline;
    font-weight: normal;
    font-size: 0.85rem;
  }
  .footnote {
    font-size: 0.85rem;
  }
</style>
