<script lang="ts">
  // Step 2 (optional): Contacts, so people show up as names, not numbers.
  import { onMount } from 'svelte'
  import { accessStatus, openPrivacySettings, relaunch, requestContacts } from '../lib/api'
  import type { ContactsStatus } from '../lib/stats/types'

  interface Props {
    onNext(): void
    onBack(): void
  }
  let { onNext, onBack }: Props = $props()

  /** `unknown`: we couldn't find out (not the same as the user saying no). */
  let status = $state<ContactsStatus | 'unknown' | null>(null)
  let asking = $state(false)
  let openError = $state(false)

  onMount(async () => {
    try {
      status = (await accessStatus()).contacts
    } catch {
      status = 'unknown'
    }
  })

  async function openSettings() {
    openError = false
    try {
      await openPrivacySettings('contacts')
    } catch {
      openError = true
    }
  }

  async function allow() {
    asking = true
    try {
      status = await requestContacts()
    } catch {
      status = 'unknown'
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
      Contacts access is off, so people will show as numbers. You can rename your top few on a later step. To change
      your mind, turn Read Receipts on in System Settings, then relaunch.
    </div>
    <div class="row">
      <button class="btn secondary" onclick={openSettings}>Open System Settings</button>
      <button class="btn secondary" onclick={() => relaunch().catch(() => (openError = true))}>Relaunch</button>
    </div>
    {#if openError}<p class="muted" role="alert">That didn’t work. Open Privacy &amp; Security → Contacts yourself.</p>{/if}
  {:else if status === 'unknown'}
    <div class="card" role="status">
      Couldn’t check Contacts access just now. You can continue; people will show as numbers if it’s off.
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
