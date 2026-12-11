<script lang="ts">
  // After the numbers are in: name anyone shown as a number ("Who's this?",
  // kept in memory only) and leave people out of the recap. Also "Edit people"
  // from Home, where someone left out earlier can be brought back.
  import { rankedPeople, unnamedTop } from '../lib/flow/people'
  import type { PeopleChoices } from '../lib/flow/session'
  import type { WrappedStats } from '../lib/stats/types'

  interface Props {
    /** The stats as computed, before any typed names are applied. */
    stats: WrappedStats
    /** What was chosen earlier in this session. */
    initial: PeopleChoices
    onBack(): void
    onDone(result: PeopleChoices): void
  }
  let { stats, initial, onBack, onDone }: Props = $props()

  const unnamed = $derived(unnamedTop(stats))
  const everyone = $derived(rankedPeople(stats).slice(0, 12))
  // The earlier choices only seed the form; they don't change while it's open.
  // svelte-ignore state_referenced_locally
  let names = $state<Record<string, string>>({ ...initial.names })
  // svelte-ignore state_referenced_locally
  let excluded = $state<Record<string, boolean>>(Object.fromEntries(initial.excluded.map((k) => [k, true])))
  /** People left out earlier aren't in these stats, so they're listed from what was remembered. */
  const leftOut = $derived(initial.excluded.filter((k) => !stats.people.some((p) => p.key === k)))

  function labelFor(key: string): string {
    return names[key]?.trim() || stats.people.find((p) => p.key === key)?.displayName || initial.labels[key] || 'Someone'
  }

  /** Names typed for people who are then left out are dropped. */
  function finish() {
    const out = Object.keys(excluded).filter((k) => excluded[k])
    const kept = Object.fromEntries(Object.entries(names).filter(([k, v]) => !out.includes(k) && v?.trim()))
    onDone({ names: kept, excluded: out, labels: Object.fromEntries(out.map((k) => [k, labelFor(k)])) })
  }
</script>

<main class="screen">
  <h1>Before the show</h1>
  {#if unnamed.length}
    <h2>Who’s this?</h2>
    <p class="muted">These people aren’t in Contacts. Names you type stay in memory and are forgotten when you quit.</p>
    {#each unnamed as p (p.key)}
      <label class="field">
        <span>{p.displayName}</span>
        <input type="text" maxlength="40" placeholder="Name (optional)" bind:value={names[p.key]} />
      </label>
    {/each}
  {/if}
  <h2>Leave anyone out?</h2>
  <p class="muted">Anyone you tick is left out of every number and slide. Handy for an ex, or someone you’d rather not feature.</p>
  <ul class="people">
    {#each everyone as p (p.key)}
      <li>
        <label>
          <input type="checkbox" bind:checked={excluded[p.key]} />
          <span>{names[p.key]?.trim() || p.displayName}</span>
        </label>
      </li>
    {/each}
  </ul>
  {#if leftOut.length}
    <h2>Left out</h2>
    <p class="muted">Untick someone to bring them back.</p>
    <ul class="people">
      {#each leftOut as k (k)}
        <li>
          <label>
            <input type="checkbox" bind:checked={excluded[k]} />
            <span>{initial.labels[k] || 'Someone'}</span>
          </label>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="row">
    <button class="btn" onclick={finish}>Looks good</button>
  </div>
  <button class="linkish" onclick={onBack}>Back</button>
</main>

<style>
  h2 {
    font-size: 1.1rem;
    margin: 1.5rem 0 0.25rem;
  }
  .field {
    display: grid;
    gap: 0.2rem;
    margin: 0.7rem 0;
  }
  input[type='text'] {
    font: inherit;
    padding: 0.45rem 0.6rem;
  }
  .people {
    list-style: none;
    padding: 0;
    margin: 0.5rem 0;
  }
  .people label {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.25rem 0;
  }
</style>
