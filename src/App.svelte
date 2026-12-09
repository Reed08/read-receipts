<script lang="ts">
  // Screen switcher. Dev builds also accept freeze-frame URLs (PLAN.md R12):
  //   ?slide=top-5            loop one slide
  //   ?slide=top-5&t=12.6     freeze at 12.6 s
  //   &mode=video             the export cut      &pick=1   answer the guess (live)
  //   &names=hidden           a name-privacy mode &rm=1     reduced motion
  //   ?screen=export          the export screen
  import './lib/look/fonts'
  import { LiveAudio } from './lib/engine/audio'
  import { availableSlides, bonusRound, enoughToWrap, mainShow, slideById } from './lib/slides/registry'
  import type { SlideMode } from './lib/slides/types'
  import { demoStats } from './lib/stats/demo'
  import { applyPrivacy, type NameMode } from './lib/stats/privacy'
  import Debug from './screens/Debug.svelte'
  import Export from './screens/Export.svelte'
  import Home from './screens/Home.svelte'
  import NotEnough from './screens/NotEnough.svelte'
  import Show from './screens/Show.svelte'

  type Screen = 'home' | 'show' | 'notEnough' | 'export' | 'debug'

  const params = new URLSearchParams(location.search)
  const devSlide = import.meta.env.DEV ? slideById(params.get('slide') ?? '') : undefined
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined)
  const names = (params.get('names') as NameMode | null) ?? 'full'

  const devScreen = import.meta.env.DEV && params.get('screen') === 'export' ? 'export' : null
  let screen = $state<Screen>(devSlide ? 'show' : (devScreen ?? 'home'))
  const raw = demoStats()
  const stats = applyPrivacy(raw, { names })
  const main = availableSlides(mainShow, stats)
  const bonus = availableSlides(bonusRound, stats)
  const slides = devSlide ? [devSlide] : [...main, ...bonus]
  const bonusFrom = bonus.length > 0 && !devSlide ? main.length : undefined
  const audio = new LiveAudio()

  function play() {
    // Inside the click, so WebKit lets the sound start. Never awaited.
    audio.unlock()
    screen = enoughToWrap(raw) ? 'show' : 'notEnough'
  }
</script>

{#if screen === 'show'}
  <Show
    {stats}
    {slides}
    {bonusFrom}
    loop={!!devSlide}
    freezeAt={num('t')}
    pick={num('pick')}
    mode={(params.get('mode') as SlideMode | null) ?? undefined}
    reducedMotion={params.has('rm') ? params.get('rm') === '1' : undefined}
    audio={devSlide ? undefined : audio}
    onExit={() => (screen = 'home')}
  />
{:else if screen === 'notEnough'}
  <NotEnough onBack={() => (screen = 'home')} />
{:else if screen === 'export'}
  <Export stats={raw} onBack={() => (screen = 'home')} />
{:else if screen === 'debug'}
  <Debug />
{:else}
  <Home
    onPlay={play}
    onExport={() => (screen = 'export')}
    onDebug={import.meta.env.DEV ? () => (screen = 'debug') : undefined}
  />
{/if}
