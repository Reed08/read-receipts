<script lang="ts">
  // Step 1: Full Disk Access. The screen rechecks when the window regains focus,
  // which usually picks up a new grant at once (seen on macOS 27); Relaunch is
  // the fallback for when macOS only applies it to a freshly opened app. Both
  // this Mac's messages and iPhone backups need it.
  import { onDestroy, onMount } from 'svelte'
  import { accessStatus, listBackups, openPrivacySettings, relaunch } from '../lib/api'

  interface Props {
    /** What's about to be read: this Mac's messages, or an iPhone backup. */
    purpose?: 'mac' | 'backup'
    onNext(): void
    onBack(): void
  }
  let { purpose = 'mac', onNext, onBack }: Props = $props()

  interface Status {
    /** False only when this Mac has no Messages database at all. */
    messagesFound: boolean
    fullDiskAccess: boolean
    usingFixture: boolean
  }
  let status = $state<Status | null>(null)
  /** Separate messages: checking access failed, or System Settings wouldn't open. */
  let checkError = $state(false)
  let openError = $state(false)

  /** Backups are checked by listing them: that works even if Messages was never set up here. */
  async function check(): Promise<Status> {
    if (purpose === 'mac') return accessStatus()
    const list = await listBackups()
    return { messagesFound: true, fullDiskAccess: !list.needsAccess, usingFixture: list.usingFixture }
  }

  async function refresh() {
    checkError = false
    try {
      status = await check()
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
  <h1>Let Read Receipts see {purpose === 'mac' ? 'your messages' : 'the backup'}</h1>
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
        <p class="muted">Development build: reading made-up fixtures, not real data.</p>
      {:else if purpose === 'mac'}
        <p class="muted">Read Receipts can read your Messages history. It only reads; it never changes anything.</p>
      {:else}
        <p class="muted">Read Receipts can look for iPhone backups. It only reads; it never changes or deletes one.</p>
      {/if}
    </div>
    <div class="row">
      <button class="btn" onclick={onNext}>Continue</button>
    </div>
  {:else}
    <p>macOS keeps {purpose === 'mac' ? 'Messages' : 'iPhone backups'} private, so you need to allow this once:</p>
    <ol>
      <li>Click <strong>Open System Settings</strong>.</li>
      <li>Find <strong>Read Receipts</strong> in the list (use + to add it from Applications if it’s missing) and turn it on.</li>
      <li>Come back here. Read Receipts usually notices right away. If macOS offers to <strong>Quit &amp; Reopen</strong>, either button is fine. Still not moving on? Click <strong>Relaunch</strong>.</li>
    </ol>
    <div class="row">
      <button class="btn" onclick={openSettings}>Open System Settings</button>
      <button class="btn secondary" onclick={() => relaunch()}>Relaunch</button>
    </div>
    <p class="muted">
      Read Receipts already switched on? That can happen after updating from an older version. Select it, click
      <strong>−</strong>, then add it again with <strong>+</strong>.
    </p>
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
