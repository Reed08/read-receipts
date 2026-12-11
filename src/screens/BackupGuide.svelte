<script lang="ts">
  // iPhone path, step 1: how to make a backup in Finder. The drawings are
  // simplified on purpose; they aren't copies of Apple's screens.
  let { onNext, onBack }: { onNext(): void; onBack(): void } = $props()
</script>

<main class="screen">
  <h1>Back up your iPhone to this Mac</h1>
  <p>
    Read Receipts can wrap an iPhone from a backup on any Mac, even one that isn’t yours. If you already have a backup
    here, skip ahead.
  </p>
  <ol class="steps">
    <li>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="15" y="4" width="18" height="30" rx="4" />
        <path d="M21 8h6M24 34v10M20 34h8" />
      </svg>
      <div><strong>Plug it in.</strong> Use a cable. Unlock the iPhone and tap <strong>Trust</strong> if it asks.</div>
    </li>
    <li>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="4" y="9" width="40" height="30" rx="4" />
        <path d="M17 9v30M8 17h5M8 23h5" />
        <rect x="26" y="17" width="10" height="16" rx="2" />
      </svg>
      <div><strong>Open Finder</strong> and click your iPhone in the sidebar.</div>
    </li>
    <li>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="13" cy="24" r="8" />
        <circle class="solid" cx="13" cy="24" r="3.5" />
        <path d="M27 20h17M27 28h12" />
      </svg>
      <div>Choose <strong>Back up all of the data on your iPhone to this Mac</strong>.</div>
    </li>
    <li>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="11" y="21" width="26" height="20" rx="4" />
        <path d="M17 21v-6a7 7 0 0 1 14 0v6M24 29v5" />
      </svg>
      <div>
        Optional: tick <strong>Encrypt local backup</strong> and choose a password. Remember it: Apple can’t recover it.
      </div>
    </li>
    <li>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="18" />
        <path d="M24 13v11l8 5" />
      </svg>
      <div>
        Click <strong>Back Up Now</strong> and wait. It copies the whole phone, so it can take from 10 minutes to an hour.
      </div>
    </li>
  </ol>
  <div class="card">
    <strong>Using someone else’s Mac?</strong>
    <p class="muted">Encrypt the backup, and delete it when you’re done. You’ll see how at the end.</p>
  </div>
  <div class="row">
    <button class="btn" onclick={onNext}>My backup is ready</button>
  </div>
  <button class="linkish" onclick={onBack}>Back</button>
</main>

<style>
  .steps {
    list-style: none;
    padding: 0;
    margin: 1.25rem 0;
    counter-reset: step;
  }
  .steps li {
    display: flex;
    gap: 0.9rem;
    align-items: center;
    margin: 0.9rem 0;
  }
  svg {
    flex: none;
    width: 3rem;
    height: 3rem;
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  svg .solid {
    fill: var(--accent);
    stroke: none;
  }
  .card p {
    margin: 0.3rem 0 0;
  }
</style>
