<script lang="ts">
  // iPhone path: choose a backup. An unencrypted one is opened here; an
  // encrypted one goes to the password screen.
  import { onDestroy, onMount } from 'svelte'
  import { closeBackup, listBackups, openBackup, pickBackupFolder } from '../lib/api'
  import { friendlyError, type FriendlyError } from '../lib/flow/errors'
  import { backupDetail } from '../lib/flow/flow'
  import type { BackupEntry, BackupList, OpenedBackup } from '../lib/stats/types'

  interface Props {
    onPassword(entry: BackupEntry): void
    onOpened(entry: BackupEntry, opened: OpenedBackup): void
    onNeedAccess(): void
    /** "How do I make a backup?" */
    onGuide(): void
    onBack(): void
  }
  let { onPassword, onOpened, onNeedAccess, onGuide, onBack }: Props = $props()

  let list = $state<BackupList | null>(null)
  let error = $state<FriendlyError | null>(null)
  /** The id of the backup being opened. */
  let opening = $state<string | null>(null)
  let gone = false
  /**
   * An open nobody has received yet. Deliberately not `$state`: in
   * `onDestroy`, state reads give the value from before the update that's
   * removing the screen, so `opening` would still be set after success.
   */
  let pending = false

  async function refresh() {
    error = null
    try {
      list = await listBackups()
    } catch (e) {
      error = friendlyError(e)
    }
  }
  onMount(refresh)
  onDestroy(() => {
    gone = true
    // Leaving mid-open: don't keep a backup nobody is waiting for.
    if (pending) closeBackup().catch(() => {})
  })

  async function choose(entry: BackupEntry) {
    error = null
    if (entry.encrypted) return onPassword(entry)
    opening = entry.id
    pending = true
    try {
      const opened = await openBackup(entry.id, null)
      if (gone) return
      pending = false
      opening = null
      onOpened(entry, opened)
    } catch (e) {
      if (gone) return
      pending = false
      opening = null
      error = friendlyError(e)
    }
  }

  async function chooseFolder() {
    error = null
    try {
      const entry = await pickBackupFolder()
      if (entry && !gone) await choose(entry)
    } catch (e) {
      error = friendlyError(e)
    }
  }
</script>

<main class="screen">
  <h1>Pick a backup</h1>
  {#if list === null}
    {#if !error}<p class="muted" role="status">Looking for backups…</p>{/if}
  {:else if list.needsAccess}
    <div class="card" role="status">
      <strong>Read Receipts can’t see your backups yet.</strong>
      <p class="muted">It needs Full Disk Access first.</p>
    </div>
    <div class="row">
      <button class="btn" onclick={onNeedAccess}>Allow access</button>
    </div>
  {:else}
    {#if list.usingFixture}<p class="muted">Development build: these backups are made up.</p>{/if}
    {#if list.backups.length === 0}
      <div class="card" role="status">
        <strong>No backups found.</strong>
        <p class="muted">Back up the iPhone in Finder, wait for it to finish, then look again.</p>
      </div>
    {:else}
      <ul>
        {#each list.backups as b (b.id)}
          <li>
            <button class="backup" disabled={opening !== null} onclick={() => choose(b)}>
              <span>
                <strong>{b.deviceName ?? 'iPhone'}</strong>
                <span class="muted">{opening === b.id ? 'Opening…' : backupDetail(b)}</span>
              </span>
              {#if b.encrypted}
                <svg viewBox="0 0 24 24" role="img" aria-label="Encrypted">
                  <rect x="5" y="10" width="14" height="11" rx="2" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                </svg>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  {#if opening !== null && !list?.backups.some((b) => b.id === opening)}
    <!-- A folder chosen by hand has no row above to say it's opening. -->
    <p class="muted" role="status">Opening…</p>
  {/if}
  {#if error}
    <div class="card" role="alert">
      <strong>{error.title}</strong>
      <p class="muted">{error.body}</p>
    </div>
    {#if error.kind === 'permission' && !list?.needsAccess}
      <div class="row">
        <button class="btn" onclick={onNeedAccess}>Allow access</button>
      </div>
    {/if}
  {/if}
  <div class="row">
    <button class="btn secondary" onclick={refresh} disabled={opening !== null}>Look again</button>
    <button class="btn secondary" onclick={chooseFolder} disabled={opening !== null}>Choose another folder…</button>
  </div>
  <p><button class="linkish" onclick={onGuide}>How do I make a backup?</button></p>
  <button class="linkish" onclick={onBack}>Back</button>
</main>

<style>
  ul {
    list-style: none;
    padding: 0;
    margin: 1rem 0;
  }
  li {
    margin: 0.5rem 0;
  }
  .backup {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    width: 100%;
    font: inherit;
    color: inherit;
    text-align: left;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 0.8rem 1rem;
    cursor: pointer;
  }
  .backup:hover:enabled {
    border-color: var(--accent);
  }
  .backup:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .backup:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .backup span span {
    display: block;
    font-size: 0.9rem;
  }
  svg {
    flex: none;
    width: 1.4rem;
    height: 1.4rem;
    fill: none;
    stroke: var(--muted);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .card p {
    margin: 0.3rem 0 0;
  }
</style>
