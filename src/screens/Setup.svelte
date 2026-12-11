<script lang="ts">
  // Step 3: year and privacy options. Also "Change options" from Home, with the
  // last choices filled in.
  import { onMount } from 'svelte'
  import { availableYears } from '../lib/api'
  import { defaultYear } from '../lib/flow/flow'
  import { friendlyError, type FriendlyError } from '../lib/flow/errors'

  interface Props {
    /** An earlier, cancelled run is still finishing. */
    busy?: boolean
    /** Reading an iPhone backup (its years are always given) rather than this Mac. */
    fromBackup?: boolean
    /** Years already known: an opened backup's, or from an earlier visit. Looked up when absent. */
    years?: number[]
    /** The choices from the last wrap, to start from. */
    initial?: { year: number; includeText: boolean }
    /** Contacts access is off, so people show as numbers. */
    contactsDenied?: boolean
    onYears?(years: number[]): void
    onTurnOnContacts?(): void
    onStart(opts: { year: number; includeText: boolean }): void
    onBack(): void
    onFail(e: FriendlyError): void
  }
  let {
    busy = false,
    fromBackup = false,
    years: known,
    initial,
    contactsDenied = false,
    onYears,
    onTurnOnContacts,
    onStart,
    onBack,
    onFail,
  }: Props = $props()

  let years = $state<number[] | null>(null)
  let year = $state<number | null>(null)
  // svelte-ignore state_referenced_locally
  let includeText = $state(initial?.includeText ?? false)

  onMount(async () => {
    try {
      const list = known ?? (await availableYears(null))
      if (!known) onYears?.(list)
      years = list
      year = initial && list.includes(initial.year) ? initial.year : defaultYear(list, new Date().getFullYear())
    } catch (e) {
      onFail(friendlyError(e))
    }
  })
</script>

<main class="screen">
  <h1>Pick your year</h1>
  {#if years === null}
    <p class="muted" role="status">Looking through your history…</p>
  {:else if years.length === 0}
    {#if fromBackup}
      <p>
        No messages found in this backup. A backup only has what’s stored on the iPhone. Check that your messages show up
        in Messages on the phone, then back it up again.
      </p>
    {:else}
      <p>No messages found. Messages in iCloud only appear here once they’re on this Mac.</p>
    {/if}
  {:else}
    <label class="field">
      <span>Year</span>
      <select bind:value={year}>
        {#each years as y (y)}<option value={y}>{y}</option>{/each}
      </select>
    </label>
    <label class="check">
      <input type="checkbox" bind:checked={includeText} />
      <span>
        <strong>Include words from my messages</strong>
        <span class="muted">
          Adds your signature phrase, keyboard smashes and a “Who said it?” game. Off by default: without it, no message
          text is read into the recap at all. Your words go in a video or image only if you add them when you export; your
          friends’ words never do.
        </span>
      </span>
    </label>
    {#if contactsDenied && onTurnOnContacts}
      <p class="muted" role="status">
        Names are off because Contacts access is off.
        <button class="linkish" onclick={onTurnOnContacts}>Turn on</button>
      </p>
    {/if}
    <p class="muted">Next you can leave people out and name anyone shown as a number.</p>
    <div class="row">
      <button class="btn" disabled={year === null || busy} onclick={() => year !== null && onStart({ year, includeText })}>
        Wrap {year}
      </button>
    </div>
    {#if busy}<p class="muted" role="status">The cancelled run is still finishing. One moment…</p>{/if}
  {/if}
  <button class="linkish" onclick={onBack}>Back</button>
</main>

<style>
  .field {
    display: grid;
    gap: 0.3rem;
    margin: 1rem 0;
  }
  select {
    font: inherit;
    padding: 0.5rem;
    max-width: 10rem;
  }
  .check {
    display: flex;
    gap: 0.7rem;
    align-items: flex-start;
    margin: 1.25rem 0;
  }
  .check input {
    margin-top: 0.3rem;
  }
  .check span span {
    display: block;
    font-size: 0.9rem;
  }
</style>
