<script lang="ts">
  // Screen switcher. Dev builds also accept freeze-frame URLs (PLAN.md R12):
  //   ?slide=top-5            loop one slide
  //   ?slide=top-5&t=12.6     freeze at 12.6 s
  //   &mode=video             the export cut      &pick=1   answer the guess (live)
  //   &names=hidden           a name-privacy mode &rm=1     reduced motion
  import './lib/look/fonts'
  import { availableSlides, mainShow, slideById } from './lib/slides/registry'
  import type { SlideMode } from './lib/slides/types'
  import { demoStats } from './lib/stats/demo'
  import { applyPrivacy, type NameMode } from './lib/stats/privacy'
  import Debug from './screens/Debug.svelte'
  import Home from './screens/Home.svelte'
  import Show from './screens/Show.svelte'

  type Screen = 'home' | 'show' | 'debug'

  const params = new URLSearchParams(location.search)
  const devSlide = import.meta.env.DEV ? slideById(params.get('slide') ?? '') : undefined
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined)
  const names = (params.get('names') as NameMode | null) ?? 'full'

  let screen = $state<Screen>(devSlide ? 'show' : 'home')
  const stats = applyPrivacy(demoStats(), { names })
  const slides = devSlide ? [devSlide] : availableSlides(mainShow, stats)
</script>

{#if screen === 'show'}
  <Show
    {stats}
    {slides}
    loop={!!devSlide}
    freezeAt={num('t')}
    pick={num('pick')}
    mode={(params.get('mode') as SlideMode | null) ?? undefined}
    reducedMotion={params.has('rm') ? params.get('rm') === '1' : undefined}
    onExit={() => (screen = 'home')}
  />
{:else if screen === 'debug'}
  <Debug />
{:else}
  <Home onPlay={() => (screen = 'show')} onDebug={import.meta.env.DEV ? () => (screen = 'debug') : undefined} />
{/if}
