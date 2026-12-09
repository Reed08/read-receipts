<script lang="ts">
  // Step 1: Full Disk Access. macOS only applies a new grant to a new process,
  // so after turning it on the user relaunches.
  import { onDestroy, onMount } from 'svelte'
  import { accessStatus, openFdaSettings, relaunch } from '../lib/api'
  import type { AccessStatus } from '../lib/stats/types'

  interface Props {
    onNext(): void
    onBack(): void
  }
  let { onNext, onBack }: Props = $props()

  let status = $state<AccessStatus | null>(null)
  let error = $state('')

  async function refresh() {
    error = ''
    try {
      status = await accessStatus()
    } catch (e) {
      error = String(e)
    }
  }
  onMount(() => {
    refresh()
    addEventListener('focus', refresh)
  })
  onDestroy(() => removeEventListener('focus', refresh))

  async function openSettings() {
    error = ''
    try {
      await openFdaSettings()
    } catch (e) {
      error = String(e)
    }
  }
</script>

<main class="screen">
  <h1>Let Read Receipts see your messages</h1>
  {#if status && !status.messagesFound}
    <div class="card" role="status">
      <strong>No Messages history on this Mac.</strong>
      <p class="muted">
        Messages that only live in iCloud don’t show up here until they’re on this Mac. You can go back and try the demo.
      </p>
    </div>
  {:else if status?.fullDiskAccess}
    <div class="card" role="status">
      <strong>All set.</strong>
      {#if status.usingFixture}
        <p class="muted">Development build: reading the made-up fixture, not your real messages.</p>
      {:else}
        <p class="muted">Read Receipts can read your Messages history. It only reads; it never changes anything.</p>
      {/if}
    </div>
    <div class="row">
      <button class="btn" onclick={onNext}>Continue</button>
    </div>
  {:else}
    <p>macOS keeps Messages private, so you need to allow this once:</p>
    <ol>
      <li>Click <strong>Open System Settings</strong>.</li>
      <li>Find <strong>Read Receipts</strong> in the list (use + to add it from Applications if it’s missing) and turn it on.</li>
      <li>Click <strong>Relaunch</strong> here. macOS only applies the change to a freshly opened app.</li>
    </ol>
    <div class="row">
      <button class="btn" onclick={openSettings}>Open System Settings</button>
      <button class="btn secondary" onclick={() => relaunch()}>Relaunch</button>
    </div>
    <p class="muted">This only lets the app read on your Mac. It never uses the internet.</p>
  {/if}
  {#if error}<p class="muted" role="alert">Couldn’t check access. Try again in a moment.</p>{/if}
  <button class="linkish" onclick={onBack}>Back</button>
</main>
