<script lang="ts">
  interface Props {
    /** False in a plain browser (`pnpm dev:web`): only the demo works. */
    canReadMessages: boolean
    /** Checking what macOS already allows, so the next screen can skip what's settled. */
    busy?: boolean
    onStart(): void
    /** Wrap an iPhone from a backup instead of this Mac's messages. */
    onIphone(): void
    onDemo(): void
    onDebug?(): void
  }
  let { canReadMessages, busy = false, onStart, onIphone, onDemo, onDebug }: Props = $props()
</script>

<main class="screen">
  <h1>Read Receipts</h1>
  <p class="muted">Your year in texts, wrapped up.</p>
  <div class="card">
    <strong>Nothing leaves your Mac.</strong>
    <p class="muted">
      No internet, no analytics, no accounts. Your messages are read, never changed, and nothing is saved except videos
      and images you choose to export.
    </p>
  </div>
  <div class="row">
    <button class="btn" onclick={onStart} disabled={!canReadMessages || busy}>Wrap my year</button>
    <button class="btn secondary" onclick={onIphone} disabled={!canReadMessages || busy}>Wrap an iPhone instead</button>
    <button class="btn secondary" onclick={onDemo}>Try the demo</button>
  </div>
  {#if !canReadMessages}
    <p class="muted">Reading messages only works in the Read Receipts app. The demo uses made-up people.</p>
  {/if}
  <p class="muted footnote">
    Not affiliated with or endorsed by Apple or Spotify. “iMessage” is a trademark of Apple Inc.
  </p>
  {#if onDebug}<button class="linkish" onclick={onDebug}>Debug view</button>{/if}
</main>

<style>
  .footnote {
    font-size: 0.8rem;
  }
</style>
