<script lang="ts">
  // Step 1: Full Disk Access. The screen rechecks when the window regains focus,
  // which usually picks up a new grant at once (seen on macOS 27); Relaunch is
  // the fallback for when macOS only applies it to a freshly opened app.
  import { onDestroy, onMount } from 'svelte'
  import { accessStatus, openPrivacySettings, relaunch } from '../lib/api'
  import type { AccessStatus } from '../lib/stats/types'

  interface Props {
    onNext(): void
    onBack(): void
  }
  let { onNext, onBack }: Props = $props()

  let status = $state<AccessStatus | null>(null)
  /** Separate messages: checking access failed, or System Settings wouldn't open. */
  let checkError = $state(false)
  let openError = $state(false)

  async function refresh() {
    checkError = false
    try {
      status = await accessStatus()
    } catch {
      checkError = true
    }
  }
  onMount(() => {
    refresh()
    addEventListener('focus', refresh)
  })
  onDestroy(() => removeEventListener('focus', refresh))

  async function openSettings() {
    openError = false
    try {
      await openPrivacySettings('fullDiskAccess')
    } catch {
      openError = true
    }
  }
</script>

<main class="screen">
  <h1>Let Read Receipts see your messages</h1>
  {#if !status}
    {#if checkError}
      <p role="alert">Couldn’t check access just now. <button class="linkish" onclick={refresh}>Try again</button></p>
    {:else}
      <p class="muted" role="status">Checking…</p>
    {/if}
  {:else if !status.messagesFound}
    <div class="card" role="status">
      <strong>No Messages history on this Mac.</strong>
      <p class="muted">
        Messages that only live in iCloud don’t show up here until they’re on this Mac. You can go back and try the demo.
      </p>
    </div>
  {:else if status.fullDiskAccess}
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
      <li>Come back here. Read Receipts usually notices right away. If macOS offers to <strong>Quit &amp; Reopen</strong>, either button is fine. Still not moving on? Click <strong>Relaunch</strong>.</li>
    </ol>
    <div class="row">
      <button class="btn" onclick={openSettings}>Open System Settings</button>
      <button class="btn secondary" onclick={() => relaunch()}>Relaunch</button>
    </div>
    <p class="muted">This only lets the app read on your Mac. It never uses the internet.</p>
  {/if}
  {#if openError}
    <p class="muted" role="alert">
      Couldn’t open System Settings. Open it yourself: Privacy &amp; Security → Full Disk Access.
    </p>
  {/if}
  {#if status && checkError}<p class="muted" role="alert">Couldn’t refresh just now.</p>{/if}
  <button class="linkish" onclick={onBack}>Back</button>
</main>
