<script lang="ts">
  // After the numbers are in: name anyone shown as a number ("Who's this?",
  // kept in memory only) and leave people out of the recap.
  import { rankedPeople, unnamedTop } from '../lib/flow/people'
  import type { WrappedStats } from '../lib/stats/types'

  interface Props {
    stats: WrappedStats
    onDone(result: { names: Record<string, string>; excluded: string[] }): void
  }
  let { stats, onDone }: Props = $props()

  const unnamed = $derived(unnamedTop(stats))
  const everyone = $derived(rankedPeople(stats).slice(0, 12))
  let names = $state<Record<string, string>>({})
  let excluded = $state<Record<string, boolean>>({})

  /** Names typed for people who are then left out are dropped. */
  function finish() {
    const out = Object.keys(excluded).filter((k) => excluded[k])
    const kept = Object.fromEntries(Object.entries(names).filter(([k]) => !out.includes(k)))
    onDone({ names: kept, excluded: out })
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
  <div class="row">
    <button class="btn" onclick={finish}>Looks good</button>
  </div>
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
