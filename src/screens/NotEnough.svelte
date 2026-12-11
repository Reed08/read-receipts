<script lang="ts">
  // Shown instead of the show when there are too few messages to wrap.
  import { MIN_MESSAGES } from '../lib/slides/registry'
  import { fmt } from '../lib/look/text'

  /** `fromBackup`: these messages came from an iPhone backup. */
  let { fromBackup = false, onBack }: { fromBackup?: boolean; onBack(): void } = $props()
</script>

<main>
  <h1>Not enough to wrap yet</h1>
  <p>
    A recap needs at least {fmt(MIN_MESSAGES)} messages in the year, and there weren't quite that many. Try another
    year, or come back after a few more texts.
  </p>
  {#if fromBackup}
    <p>
      Expected more? A backup only has what’s stored on the iPhone. Messages it has already cleared out (see Settings →
      Apps → Messages → Keep Messages) or hasn’t downloaded from iCloud aren’t in it.
    </p>
  {/if}
  <button onclick={onBack}>Back</button>
</main>

<style>
  main {
    max-width: 30rem;
    margin: 0 auto;
    padding: 4rem 1.25rem 3rem;
  }
  h1 {
    margin: 0 0 1rem;
    font: 800 2rem/1.1 'Bricolage Grotesque', system-ui, sans-serif;
    letter-spacing: -0.02em;
  }
  p {
    color: var(--muted);
    line-height: 1.5;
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
    margin-top: 1rem;
  }
</style>
