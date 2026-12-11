<script lang="ts">
  import { openPrivacySettings, relaunch } from '../lib/api'
  import type { FriendlyError } from '../lib/flow/errors'

  interface Props {
    error: FriendlyError
    onRetry(): void
    /** Set when reading an iPhone backup: go back and choose one. */
    onPickBackup?(): void
    onDemo(): void
    /** Close this and return to the screen that asked. */
    onDismiss(): void
    onBack(): void
  }
  let { error, onRetry, onPickBackup, onDemo, onDismiss, onBack }: Props = $props()

  let failed = $state('')
  async function attempt(fn: () => Promise<void>) {
    failed = ''
    try {
      await fn()
    } catch {
      failed = 'That didn’t work. Open System Settings → Privacy & Security → Full Disk Access yourself.'
    }
  }
</script>

<main class="screen">
  <h1>{error.title}</h1>
  <p role="alert">{error.body}</p>
  <div class="row">
    {#if error.kind === 'permission'}
      <button class="btn" onclick={() => attempt(() => openPrivacySettings('fullDiskAccess'))}>Open System Settings</button>
      <button class="btn secondary" onclick={() => attempt(relaunch)}>Relaunch</button>
    {:else if error.kind === 'backup' && onPickBackup}
      <button class="btn" onclick={onPickBackup}>Pick a backup</button>
    {:else if error.kind !== 'unsupported' && error.kind !== 'missing'}
      <button class="btn" onclick={onRetry}>Try again</button>
    {/if}
    <button class="btn secondary" onclick={onDemo}>Play the demo</button>
  </div>
  {#if failed}<p class="muted" role="alert">{failed}</p>{/if}
  <button class="linkish" onclick={onDismiss}>Back</button>
  <button class="linkish" onclick={onBack}>Start over</button>
</main>
