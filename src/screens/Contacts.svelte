<script lang="ts">
  // Step 2 (optional): Contacts, so people show up as names, not numbers.
  import { onMount } from 'svelte'
  import { accessStatus, requestContacts } from '../lib/api'
  import type { ContactsStatus } from '../lib/stats/types'

  interface Props {
    onNext(): void
    onBack(): void
  }
  let { onNext, onBack }: Props = $props()

  let status = $state<ContactsStatus | null>(null)
  let asking = $state(false)

  onMount(async () => {
    try {
      status = (await accessStatus()).contacts
    } catch {
      status = 'denied'
    }
  })

  async function allow() {
    asking = true
    try {
      status = await requestContacts()
    } catch {
      status = 'denied'
    } finally {
      asking = false
    }
  }
</script>

<main class="screen">
  <h1>Show names, not numbers</h1>
  <p>
    Read Receipts can look people up in Contacts so your recap says “Avery” instead of “+1 555 010 1234”. Contacts are
    only read, never changed, and stay on your Mac.
  </p>
  {#if status === 'granted'}
    <div class="card" role="status"><strong>Contacts connected.</strong></div>
  {:else if status === 'denied'}
    <div class="card" role="status">
      Contacts access is off, so people will show as numbers. You can rename your top few on a later step, or turn it on
      in System Settings → Privacy &amp; Security → Contacts and relaunch.
    </div>
  {/if}
  <div class="row">
    {#if status === 'notDetermined'}
      <button class="btn" onclick={allow} disabled={asking}>{asking ? 'Waiting for macOS…' : 'Allow Contacts'}</button>
      <button class="btn secondary" onclick={onNext}>Skip</button>
    {:else}
      <button class="btn" onclick={onNext} disabled={status === null}>Continue</button>
    {/if}
  </div>
  <button class="linkish" onclick={onBack}>Back</button>
</main>
