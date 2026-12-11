<script lang="ts">
  // The hub after the first wrap: play, export, or pick another year. The demo
  // shows none of the year and people controls, only Back.
  import { onMount } from 'svelte'
  import DeleteBackup from './DeleteBackup.svelte'

  interface Props {
    year: number
    demo: boolean
    /** The recap came from an iPhone backup, which is still on this Mac. */
    fromBackup?: boolean
    /** Every year this source has messages in. `null` until known. */
    years?: number[] | null
    /** A wrap is still running in Rust: wait for it before starting another. */
    busy?: boolean
    /** Put the focus on the year buttons ("Pick another year" brought us here). */
    focusYears?: boolean
    /** The focus request was handled (or couldn't be), so it isn't repeated on the next visit. */
    onFocused?(): void
    /** The backup's messages are in memory, so another year needs no password. */
    backupOpen?: boolean
    onYear(year: number): void
    onPlay(): void
    onExport(): void
    onEditPeople(): void
    onChangeOptions(): void
    onCloseBackup(): void
    onWrapSomethingElse(): void
  }
  let {
    year,
    demo,
    fromBackup = false,
    years = null,
    busy = false,
    focusYears = false,
    onFocused,
    backupOpen = false,
    onYear,
    onPlay,
    onExport,
    onEditPeople,
    onChangeOptions,
    onCloseBackup,
    onWrapSomethingElse,
  }: Props = $props()

  let switcher = $state<HTMLElement>()
  onMount(() => {
    if (!focusYears) return
    switcher?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
    onFocused?.()
  })
</script>

<main class="screen">
  <h1>{demo ? 'Demo recap' : `Your ${year}, wrapped`}</h1>
  <p class="muted">
    {demo ? 'Made-up people and messages, so you can see how it works.' : 'Ready when you are. Sound on is better.'}
  </p>
  <div class="row">
    <button class="btn" onclick={onPlay}>Play</button>
    <button class="btn secondary" onclick={onExport}>Export</button>
  </div>
  {#if !demo && years && years.length > 1}
    <section aria-labelledby="other-years">
      <h2 id="other-years">Another year</h2>
      <div class="years" bind:this={switcher}>
        {#each years as y (y)}
          <button
            class="year"
            aria-pressed={y === year}
            aria-current={y === year ? 'true' : undefined}
            disabled={busy}
            onclick={() => y !== year && onYear(y)}
          >
            {y}
          </button>
        {/each}
      </div>
      <p class="muted small">
        Same choices as this one: names you typed and people you left out carry over.
        {#if busy}<span role="status">The cancelled run is still finishing. One moment…</span>{/if}
      </p>
    </section>
  {/if}
  {#if !demo}
    <div class="more">
      <button class="linkish" onclick={onEditPeople}>Edit people</button>
      <button class="linkish" onclick={onChangeOptions}>Change options</button>
    </div>
  {/if}
  <p class="muted small">Nothing leaves your Mac. No internet, no analytics. Messages are read, never changed.</p>
  {#if fromBackup}
    <DeleteBackup />
    <p class="muted small">
      {#if backupOpen}
        The backup is still open in memory so other years are quick. <button class="linkish" onclick={onCloseBackup}>Close the backup</button>
      {:else}
        The backup is closed. Another year will ask for its password again.
      {/if}
    </p>
  {/if}
  <button class="linkish quiet" onclick={onWrapSomethingElse}>{demo ? 'Back' : 'Wrap something else'}</button>
</main>

<style>
  h2 {
    font-size: 1.05rem;
    margin: 1.75rem 0 0.5rem;
  }
  .small {
    font-size: 0.85rem;
  }
  .years {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .year {
    font: inherit;
    font-weight: 600;
    padding: 0.4rem 0.9rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--fg);
    cursor: pointer;
  }
  .year[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: white;
    cursor: default;
  }
  .year:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .year:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .more {
    display: flex;
    gap: 1.25rem;
    margin: 1.5rem 0 1rem;
  }
  .quiet {
    display: block;
    margin-top: 2rem;
  }
</style>
