<script lang="ts">
  import { openFdaSettings, relaunch } from '../lib/api'
  import type { FriendlyError } from '../lib/flow/errors'

  interface Props {
    error: FriendlyError
    onRetry(): void
    onDemo(): void
    onBack(): void
  }
  let { error, onRetry, onDemo, onBack }: Props = $props()
</script>

<main class="screen">
  <h1>{error.title}</h1>
  <p role="alert">{error.body}</p>
  <div class="row">
    {#if error.kind === 'permission'}
      <button class="btn" onclick={() => openFdaSettings()}>Open System Settings</button>
      <button class="btn secondary" onclick={() => relaunch()}>Relaunch</button>
    {:else if error.kind !== 'unsupported' && error.kind !== 'missing'}
      <button class="btn" onclick={onRetry}>Try again</button>
    {/if}
    <button class="btn secondary" onclick={onDemo}>Play the demo</button>
  </div>
  <button class="linkish" onclick={onBack}>Start over</button>
</main>
