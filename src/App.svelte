<script lang="ts">
  // Screen switcher. Dev builds also accept freeze-frame URLs (PLAN.md R12):
  //   ?slide=top-5            loop one slide
  //   ?slide=top-5&t=12.6     freeze at 12.6 s
  //   &mode=video             the export cut      &pick=1   answer the guess (live)
  //   &names=hidden           a name-privacy mode &rm=1     reduced motion
  //   ?screen=export          the export screen
  // Onboarding (PLAN.md §1) is the real entry; `Try the demo` skips it.
  import './lib/look/fonts'
  import { computeStats, inTauri } from './lib/api'
  import { LiveAudio } from './lib/engine/audio'
  import { friendlyError, type FriendlyError } from './lib/flow/errors'
  import { renamePeople } from './lib/flow/people'
  import { availableSlides, bonusRound, enoughToWrap, mainShow, slideById } from './lib/slides/registry'
  import type { SlideMode } from './lib/slides/types'
  import { demoStats } from './lib/stats/demo'
  import { applyPrivacy, type NameMode } from './lib/stats/privacy'
  import type { Progress, WrappedStats } from './lib/stats/types'
  import Access from './screens/Access.svelte'
  import Contacts from './screens/Contacts.svelte'
  import Crunching from './screens/Crunching.svelte'
  import Debug from './screens/Debug.svelte'
  import ErrorScreen from './screens/ErrorScreen.svelte'
  import Export from './screens/Export.svelte'
  import Home from './screens/Home.svelte'
  import NotEnough from './screens/NotEnough.svelte'
  import People from './screens/People.svelte'
  import Setup from './screens/Setup.svelte'
  import Show from './screens/Show.svelte'
  import Welcome from './screens/Welcome.svelte'

  type Screen =
    | 'welcome'
    | 'access'
    | 'contacts'
    | 'setup'
    | 'crunching'
    | 'people'
    | 'error'
    | 'home'
    | 'show'
    | 'notEnough'
    | 'export'
    | 'debug'

  const params = new URLSearchParams(location.search)
  const devSlide = import.meta.env.DEV ? slideById(params.get('slide') ?? '') : undefined
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined)
  const names = (params.get('names') as NameMode | null) ?? 'full'

  const devScreen = import.meta.env.DEV && params.get('screen') === 'export' ? 'export' : null
  let screen = $state<Screen>(devSlide ? 'show' : (devScreen ?? 'welcome'))
  /** The stats being shown: the demo's, or the user's own once computed. */
  let raw = $state.raw<WrappedStats>(demoStats())
  let progress = $state<Progress | null>(null)
  let error = $state<FriendlyError | null>(null)
  /** What the last compute was asked for, so "try again" can repeat it. */
  let lastRun: { year: number; includeText: boolean } | null = null
  /** The People step's answer, kept so "try again" repeats the same request. */
  let lastPeople: { names: Record<string, string>; excluded: string[] } | null = null
  /** Computes still running in Rust. Cancel can't stop one, so Setup waits for it. */
  let inFlight = $state(0)
  /** Bumped on cancel/start-over so a stale compute result is dropped. */
  let runId = 0
  const audio = new LiveAudio()

  const stats = $derived(applyPrivacy(raw, { names }))
  const slides = $derived(
    devSlide ? [devSlide] : [...availableSlides(mainShow, stats), ...availableSlides(bonusRound, stats)],
  )

  function fail(e: unknown) {
    // Only the friendly text is kept; nothing from the error is logged.
    error = e && typeof e === 'object' && 'kind' in e ? (e as FriendlyError) : friendlyError(e)
    screen = 'error'
  }

  /** Forget the last request, so "try again" can never replay an old run. */
  function resetRun() {
    lastRun = null
    lastPeople = null
  }

  function demo() {
    resetRun()
    raw = demoStats()
    screen = 'home'
  }

  async function run(opts: { year: number; includeText: boolean }, excludedPeople: string[] = []) {
    const id = ++runId
    lastRun = opts
    progress = null
    screen = 'crunching'
    inFlight++
    try {
      const out = await computeStats({ ...opts, tz: null, excludedPeople }, (p) => id === runId && (progress = p))
      if (id !== runId) return
      return out
    } catch (e) {
      if (id === runId) fail(e)
    } finally {
      inFlight--
    }
  }

  async function start(opts: { year: number; includeText: boolean }) {
    lastPeople = null
    const out = await run(opts)
    if (!out) return
    raw = out
    screen = 'people'
  }

  async function peopleDone(r: { names: Record<string, string>; excluded: string[] }) {
    lastPeople = r
    if (r.excluded.length && lastRun) {
      const out = await run(lastRun, r.excluded)
      if (!out) return
      raw = out
    }
    raw = renamePeople(raw, r.names)
    resetRun()
    screen = 'home'
  }

  /** Repeat whichever step failed, with the same choices. */
  function retry() {
    if (lastPeople) void peopleDone(lastPeople)
    else if (lastRun) void start(lastRun)
    else screen = 'setup'
  }

  function cancel() {
    runId++
    resetRun()
    screen = 'setup'
  }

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
{:else if screen === 'access'}
  <Access onNext={() => (screen = 'contacts')} onBack={() => (screen = 'welcome')} />
{:else if screen === 'contacts'}
  <Contacts
    onNext={() => {
      resetRun()
      screen = 'setup'
    }}
    onBack={() => (screen = 'access')}
  />
{:else if screen === 'setup'}
  <Setup busy={inFlight > 0} onStart={start} onBack={() => (screen = 'contacts')} onFail={fail} />
{:else if screen === 'crunching'}
  <Crunching {progress} onCancel={cancel} />
{:else if screen === 'people'}
  <People stats={raw} onDone={peopleDone} />
{:else if screen === 'error' && error}
  <ErrorScreen
    {error}
    onRetry={retry}
    onDemo={demo}
    onBack={() => {
      resetRun()
      screen = 'welcome'
    }}
  />
{:else if screen === 'home'}
  <Home
    year={raw.meta.year}
    demo={raw.meta.demo}
    onPlay={play}
    onExport={() => (screen = 'export')}
    onStartOver={() => {
      resetRun()
      screen = 'welcome'
    }}
  />
{:else}
  <Welcome
    canReadMessages={inTauri()}
    onStart={() => (screen = 'access')}
    onDemo={demo}
    onDebug={import.meta.env.DEV ? () => (screen = 'debug') : undefined}
  />
{/if}
