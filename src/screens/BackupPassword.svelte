<script lang="ts">
  // iPhone path: unlock an encrypted backup. The password goes straight to the
  // app's Rust side and the field is cleared; nothing keeps it.
  import { onDestroy } from 'svelte'
  import { closeBackup, openBackup } from '../lib/api'
  import { friendlyError, type FriendlyError } from '../lib/flow/errors'
  import type { BackupEntry, OpenedBackup } from '../lib/stats/types'

  interface Props {
    entry: BackupEntry
    onOpened(opened: OpenedBackup): void
    onNeedAccess(): void
    onBack(): void
  }
  let { entry, onOpened, onNeedAccess, onBack }: Props = $props()

  let password = $state('')
  let unlocking = $state(false)
  let error = $state<FriendlyError | null>(null)
  let field = $state<HTMLInputElement>()
  let gone = false
  /**
   * An unlock nobody has received yet. Deliberately not `$state`: in
   * `onDestroy`, state reads give the value from before the update that's
   * removing the screen, so `unlocking` would still be true after success.
   */
  let pending = false

  $effect(() => {
    if (!unlocking) field?.focus()
  })
  onDestroy(() => {
    gone = true
    password = ''
    // Leaving mid-unlock: don't keep a backup nobody is waiting for.
    if (pending) closeBackup().catch(() => {})
  })

  async function unlock(e: SubmitEvent) {
    e.preventDefault()
    if (!password || unlocking) return
    const typed = password
    password = ''
    error = null
    unlocking = true
    pending = true
    try {
      const opened = await openBackup(entry.id, typed)
      if (gone) return
      pending = false
      unlocking = false
      onOpened(opened)
    } catch (err) {
      if (gone) return
      pending = false
      unlocking = false
      error = friendlyError(err)
    }
  }
</script>

<main class="screen">
  <h1>Enter the backup password</h1>
  <p>
    The backup of <strong>{entry.deviceName ?? 'this iPhone'}</strong> is encrypted. This is the password chosen in
    Finder, not the iPhone passcode.
  </p>
  <form onsubmit={unlock}>
    <label class="field">
      <span>Backup password</span>
      <input
        type="password"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        bind:value={password}
        bind:this={field}
        disabled={unlocking}
      />
    </label>
    <div class="row">
      <button class="btn" type="submit" disabled={!password || unlocking}>{unlocking ? 'Unlocking…' : 'Unlock'}</button>
    </div>
  </form>
  {#if unlocking}
    <p class="muted" role="status">This can take several seconds. Apple makes it slow on purpose.</p>
  {/if}
  {#if error}
    <div class="card" role="alert">
      <strong>{error.title}</strong>
      <p class="muted">{error.body}</p>
    </div>
    {#if error.kind === 'permission'}
      <div class="row">
        <button class="btn" onclick={onNeedAccess}>Allow access</button>
      </div>
    {/if}
  {/if}
  <p class="muted">
    The password is only used to open the backup on this Mac. It’s never saved. If you’ve forgotten it, Apple can’t
    recover it.
  </p>
  <button class="linkish" onclick={onBack}>Back</button>
</main>

<style>
  .field {
    display: grid;
    gap: 0.3rem;
    margin: 1rem 0 0;
  }
  input {
    font: inherit;
    padding: 0.55rem 0.7rem;
  }
  form .row {
    margin-top: 1rem;
  }
  .card p {
    margin: 0.3rem 0 0;
  }
</style>
