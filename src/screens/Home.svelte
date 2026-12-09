<script lang="ts">
  // The "ready" screen: play the show or export. Shown after onboarding (or
  // the demo).
  interface Props {
    year: number
    demo: boolean
    onPlay(): void
    onExport(): void
    onStartOver(): void
  }
  let { year, demo, onPlay, onExport, onStartOver }: Props = $props()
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
  <p class="muted footnote">Nothing leaves your Mac. No internet, no analytics. Messages are read, never changed.</p>
  <button class="linkish" onclick={onStartOver}>{demo ? 'Back' : 'Start over'}</button>
</main>

<style>
  .footnote {
    font-size: 0.85rem;
  }
</style>
