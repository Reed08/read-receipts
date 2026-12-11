<script lang="ts">
  // Screen switcher. Dev builds also accept freeze-frame URLs (PLAN.md R12):
  //   ?slide=top-5            loop one slide
  //   ?slide=top-5&t=12.6     freeze at 12.6 s
  //   &mode=video             the export cut      &pick=1   answer the guess (live)
  //   &names=hidden           a name-privacy mode &rm=1     reduced motion
  //   ?screen=export          the export screen
  // Onboarding (PLAN.md §1) is the real entry; `Try the demo` skips it. There
  // are two ways in: this Mac's messages, or an iPhone backup on this Mac.
  // After the first wrap, Home is the hub: another year is one choice there.
  // `lib/flow/nav.ts` decides where Back goes; `lib/flow/session.ts` holds what
  // carries from year to year (in memory only).
  import './lib/look/fonts'
  import {
    accessStatus,
    closeBackup,
    computeStats,
    inTauri,
    listBackups,
    openBackup,
    type MessageSource,
  } from './lib/api'
  import { LiveAudio } from './lib/engine/audio'
  import { friendlyError, type FriendlyError } from './lib/flow/errors'
  import * as nav from './lib/flow/nav'
  import { renamePeople } from './lib/flow/people'
  import { askedAbout, needsPeopleStep, Session, type PeopleChoices } from './lib/flow/session'
  import { availableSlides, bonusRound, enoughToWrap, mainShow, slideById } from './lib/slides/registry'
  import type { SlideMode } from './lib/slides/types'
  import { demoStats } from './lib/stats/demo'
  import { applyPrivacy, type NameMode } from './lib/stats/privacy'
  import type { BackupEntry, OpenedBackup, Progress, WrappedStats } from './lib/stats/types'
  import Access from './screens/Access.svelte'
  import BackupGuide from './screens/BackupGuide.svelte'
  import BackupPassword from './screens/BackupPassword.svelte'
  import Contacts from './screens/Contacts.svelte'
  import Crunching from './screens/Crunching.svelte'
  import Debug from './screens/Debug.svelte'
  import ErrorScreen from './screens/ErrorScreen.svelte'
  import Export from './screens/Export.svelte'
  import Home from './screens/Home.svelte'
  import NotEnough from './screens/NotEnough.svelte'
  import People from './screens/People.svelte'
  import PickBackup from './screens/PickBackup.svelte'
  import Setup from './screens/Setup.svelte'
  import Show from './screens/Show.svelte'
  import Welcome from './screens/Welcome.svelte'

  const params = new URLSearchParams(location.search)
  const devSlide = import.meta.env.DEV ? slideById(params.get('slide') ?? '') : undefined
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined)
  const names = (params.get('names') as NameMode | null) ?? 'full'

  const devScreen = import.meta.env.DEV && params.get('screen') === 'export' ? 'export' : null
  const initial = devSlide ? 'show' : devScreen
  let where = $state.raw<nav.Nav>(initial ? nav.push(nav.start('home'), initial) : nav.start())
  const screen = $derived(nav.current(where))

  /** The stats as computed (not renamed), for the People step. */
  let base = $state.raw<WrappedStats>(demoStats())
  /** What's shown: `base` with the user's typed names applied. */
  let raw = $state.raw<WrappedStats>(demoStats())
  /** A new year's stats waiting on the People step. Back from People drops them. */
  let pending = $state.raw<WrappedStats | null>(null)
  let progress = $state<Progress | null>(null)
  let error = $state<FriendlyError | null>(null)
  /** Repeats whatever step failed, with the same choices. */
  let retryAction: (() => void) | null = null
  /** Computes still running in Rust. Cancel can't stop one, so the year buttons wait for it. */
  let inFlight = $state(0)
  /** Bumped on cancel/start-over so a stale compute result is dropped. */
  let runId = 0
  const session = new Session()
  /** Where the next compute reads from. */
  let source = $state.raw<MessageSource>('mac')
  /** The backup in use, kept after "Close the backup" so Home can ask for its password again. */
  let backupEntry = $state.raw<BackupEntry | null>(null)
  /** Whether the backup's messages are in memory right now. */
  let backupOpen = $state(false)
  /** The encrypted backup waiting for its password. */
  let locked = $state.raw<BackupEntry | null>(null)
  /** What to do once the backup is unlocked again. */
  let afterUnlock: (() => void) | null = null
  /** The years for this source (the Home year switcher). */
  let years = $state.raw<number[] | null>(null)
  /** The year on Home (set when its stats are committed). */
  let lastYear = $state<number | null>(null)
  /** Setup's last submission, kept while People is open so Back from it keeps the form as it was. */
  let draft = $state.raw<{ year: number; includeText: boolean } | null>(null)
  /** The stats on screen came from a backup, so remind the user to delete it. */
  let fromBackup = $state(false)
  /** Macs only: Contacts access is off, so Setup says names are off. */
  let contactsDenied = $state(false)
  /** "Pick another year" was chosen: Home puts the focus on the year buttons. */
  let focusYears = $state(false)
  let probing = $state(false)
  const audio = new LiveAudio()

  const stats = $derived(applyPrivacy(raw, { names }))
  const slides = $derived(
    devSlide ? [devSlide] : [...availableSlides(mainShow, stats), ...availableSlides(bonusRound, stats)],
  )

  // --- navigation ---------------------------------------------------------

  function go(next: nav.Nav) {
    where = next
    // Welcome and the backup pickers are the start of a path: nothing carries over.
    if (nav.leavesSession(nav.current(next))) forget()
  }

  function goBack() {
    const here = nav.top(where)
    if (where.overlay === 'error') retryAction = null
    else if (!where.overlay) {
      if (here === 'people') {
        pending = null
        // Back to a year already on Home: Change options starts from that one, not the abandoned one.
        if (where.stack.includes('home')) draft = null
      }
      if (here === 'backupPassword') {
        afterUnlock = null
        locked = null
        retryAction = null
      }
    }
    go(nav.back(where))
  }

  function fail(e: unknown) {
    // Only the friendly text is kept; nothing from the error is logged.
    error = e && typeof e === 'object' && 'kind' in e ? (e as FriendlyError) : friendlyError(e)
    where = nav.cover(where, 'error')
  }

  /** Give up whatever the session held: the backup, the choices, the cached stats, the stats on screen. */
  function forget() {
    leaveBackup()
    session.clear()
    runId++
    retryAction = null
    afterUnlock = null
    pending = null
    locked = null
    years = null
    lastYear = null
    draft = null
    contactsDenied = false
    focusYears = false
    fromBackup = false
    base = raw = demoStats()
  }

  /** Drop any open backup from memory and go back to reading this Mac. */
  function leaveBackup() {
    if (source === 'mac') return
    source = 'mac'
    backupEntry = null
    backupOpen = false
    closeBackup().catch(() => {})
  }

  /** Keep the choices, but drop the backup's messages and every year computed from them. */
  function closeBackupNow() {
    if (source === 'mac' || !backupOpen) return
    backupOpen = false
    session.forgetStats()
    closeBackup().catch(() => {})
  }

  function wrapSomethingElse() {
    go(nav.start())
  }

  function demo() {
    forget()
    go(nav.start('home'))
  }

  // --- the way in ---------------------------------------------------------

  /** What macOS already allows, so screens with nothing to ask can be skipped. `null`: the check failed. */
  async function probe(path: nav.Path): Promise<nav.Facts | null> {
    try {
      if (path === 'mac') {
        const a = await accessStatus()
        return { fullDiskAccess: a.fullDiskAccess, messagesFound: a.messagesFound, contacts: a.contacts, backups: 0 }
      }
      const l = await listBackups()
      return { fullDiskAccess: !l.needsAccess, messagesFound: true, contacts: 'unknown', backups: l.backups.length }
    } catch {
      return null
    }
  }

  /**
   * Run the permission check, then `then` with what it found. If the user
   * moved (Back, Esc) while it ran, the answer is dropped, so a slow check
   * can't pull them forward again from wherever they went.
   */
  async function afterCheck(path: nav.Path, then: (found: nav.Facts | null) => void) {
    const at = where
    const found = await probe(path)
    if (where !== at) return
    contactsDenied = path === 'mac' && found?.contacts === 'denied'
    then(found)
  }

  async function begin(path: nav.Path) {
    if (probing) return
    probing = true
    try {
      forget()
      await afterCheck(path, (f) => go(nav.push(where, nav.entryFor(path, f))))
    } finally {
      probing = false
    }
  }

  const accessDone = (path: nav.Path) =>
    afterCheck(path, (f) => go(nav.replace(where, nav.afterAccess(path, f))))

  const contactsDone = () =>
    afterCheck('mac', () => {
      // Computed with Contacts off, a year already wrapped still shows numbers: recompute.
      session.forgetStats()
      go(nav.replace(where, 'setup'))
    })

  const guideDone = () => afterCheck('iphone', (f) => go(nav.push(where, nav.afterGuide(f))))

  function backupOpened(entry: BackupEntry, opened: OpenedBackup) {
    session.use(entry.id)
    source = { backup: entry.id }
    backupEntry = entry
    backupOpen = true
    session.years = years = opened.years
    locked = null
    if (afterUnlock) {
      // Unlocked again from Home: carry on with what was asked.
      const next = afterUnlock
      afterUnlock = null
      where = nav.start('home')
      next()
      return
    }
    go(nav.top(where) === 'backupPassword' ? nav.replace(where, 'setup') : nav.push(where, 'setup'))
  }

  // --- wrapping a year ----------------------------------------------------

  const sourceKey = () => (source === 'mac' ? 'mac' : source.backup)

  /** Read a year from the source, with progress. Returns nothing when cancelled or failed. */
  async function compute(year: number, includeText: boolean, excludedPeople: string[]) {
    const id = ++runId
    progress = null
    where = nav.cover(where, 'crunching')
    inFlight++
    try {
      if (source !== 'mac' && !backupOpen && backupEntry) {
        // Closed from Home; an unencrypted backup needs no password to open again.
        await openBackup(backupEntry.id, null)
        backupOpen = true
      }
      const out = await computeStats({ year, includeText, tz: null, excludedPeople }, source, (p) => {
        if (id === runId) progress = p
      })
      if (id !== runId) return
      session.store(session.key(year, includeText, excludedPeople), out)
      return out
    } catch (e) {
      if (String(e).includes('backup/closed')) backupOpen = false
      if (id === runId) fail(e)
    } finally {
      inFlight--
    }
  }

  /** From the cache if this year was wrapped before with the same choices, else computed. */
  async function obtain(year: number, includeText: boolean, excluded: string[]): Promise<WrappedStats | undefined> {
    const hit = session.cached(session.key(year, includeText, excluded))
    if (hit) return hit
    if (source !== 'mac' && !backupOpen && backupEntry?.encrypted) {
      // Needs the password again; carry on afterwards.
      const again = retryAction
      afterUnlock = again
      locked = backupEntry
      go(nav.push(where, 'backupPassword'))
      return
    }
    return compute(year, includeText, excluded)
  }

  /** Wrap a year with the choices carried so far (Setup's, or Home's year buttons). */
  async function wrap(year: number, includeText: boolean) {
    if (inFlight > 0) return
    session.use(sourceKey())
    retryAction = () => void wrap(year, includeText)
    const out = await obtain(year, includeText, session.excluded)
    if (!out) return
    draft = { year, includeText }
    if (needsPeopleStep(out, session.seen)) {
      pending = out
      go(nav.push(where, 'people'))
    } else commit(out)
  }

  /** These are the stats to show: go to Home. */
  function commit(out: WrappedStats) {
    base = out
    raw = renamePeople(out, session.names)
    pending = null
    retryAction = null
    draft = null
    lastYear = out.meta.year
    session.includeText = out.meta.includeText
    fromBackup = source !== 'mac'
    go(nav.start('home'))
  }

  async function peopleDone(r: PeopleChoices) {
    const target = pending ?? base
    const sameExcluded =
      r.excluded.length === session.excluded.length && r.excluded.every((k) => session.excluded.includes(k))
    // Kept now so "try again" and Back don't lose what was typed.
    session.names = { ...r.names }
    retryAction = () => void peopleDone(r)
    let out = target
    if (!sameExcluded) {
      const again = await obtain(target.meta.year, target.meta.includeText, r.excluded)
      if (!again) return
      out = again
    }
    session.commitPeople(r, askedAbout(target))
    commit(out)
  }

  /** Repeat whichever step failed, with the same choices. */
  function retry() {
    if (retryAction) retryAction()
    else where = nav.back(where)
  }

  function cancel() {
    runId++
    retryAction = null
    where = nav.back(where)
  }

  function play() {
    // Inside the click, so WebKit lets the sound start. Never awaited.
    audio.unlock()
    go(nav.push(where, enoughToWrap(raw) ? 'show' : 'notEnough'))
  }

  function pickAnotherYear() {
    focusYears = true
    goBack()
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || !nav.escGoesBack(screen)) return
    if (screen === 'crunching') cancel()
    else goBack()
  }
</script>

<svelte:window onkeydown={onKey} />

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
    endNote={fromBackup ? 'Done with the iPhone backup? Delete it in Finder → your iPhone → Manage Backups.' : undefined}
    onExit={goBack}
  />
{:else if screen === 'notEnough'}
  <NotEnough
    {fromBackup}
    onBack={goBack}
    onPickYear={!raw.meta.demo && years && years.length > 1 ? pickAnotherYear : undefined}
  />
{:else if screen === 'export'}
  <Export stats={raw} onBack={goBack} />
{:else if screen === 'debug'}
  <Debug />
{:else if screen === 'access'}
  <Access onNext={() => accessDone('mac')} onBack={goBack} />
{:else if screen === 'contacts'}
  <Contacts onNext={contactsDone} onBack={goBack} />
{:else if screen === 'backupGuide'}
  <BackupGuide onNext={guideDone} onBack={goBack} />
{:else if screen === 'backupAccess'}
  <Access purpose="backup" onNext={() => accessDone('iphone')} onBack={goBack} />
{:else if screen === 'pickBackup'}
  <PickBackup
    onPassword={(entry) => {
      locked = backupEntry = entry
      go(nav.push(where, 'backupPassword'))
    }}
    onOpened={backupOpened}
    onNeedAccess={() => go(nav.push(where, 'backupAccess'))}
    onGuide={() => go(nav.push(where, 'backupGuide'))}
    onBack={goBack}
  />
{:else if screen === 'backupPassword' && locked}
  {@const entry = locked}
  <BackupPassword
    {entry}
    onOpened={(opened) => backupOpened(entry, opened)}
    onNeedAccess={() => go(nav.push(where, 'backupAccess'))}
    onBack={goBack}
  />
{:else if screen === 'setup'}
  <Setup
    busy={inFlight > 0}
    fromBackup={source !== 'mac'}
    years={years ?? undefined}
    initial={draft ?? (lastYear === null ? undefined : { year: lastYear, includeText: session.includeText })}
    contactsDenied={contactsDenied && source === 'mac'}
    onYears={(list) => (session.years = years = list)}
    onTurnOnContacts={() => go(nav.push(where, 'contacts'))}
    onStart={(o) => wrap(o.year, o.includeText)}
    onBack={goBack}
    onFail={(e) => {
      retryAction = null
      fail(e)
    }}
  />
{:else if screen === 'crunching'}
  <Crunching {progress} onCancel={cancel} />
{:else if screen === 'people'}
  <People
    stats={pending ?? base}
    initial={{ names: session.names, excluded: session.excluded, labels: session.labels }}
    onBack={goBack}
    onDone={peopleDone}
  />
{:else if screen === 'error' && error}
  <ErrorScreen
    {error}
    onRetry={retry}
    onPickBackup={source === 'mac' ? undefined : () => go(nav.push(where, 'pickBackup'))}
    onDemo={demo}
    onDismiss={goBack}
    onBack={wrapSomethingElse}
  />
{:else if screen === 'home'}
  <Home
    year={raw.meta.year}
    demo={raw.meta.demo}
    {fromBackup}
    {years}
    busy={inFlight > 0}
    {focusYears}
    onFocused={() => (focusYears = false)}
    backupOpen={source !== 'mac' && backupOpen}
    onYear={(y) => wrap(y, raw.meta.includeText)}
    onPlay={play}
    onExport={() => go(nav.push(where, 'export'))}
    onEditPeople={() => go(nav.push(where, 'people'))}
    onChangeOptions={() => go(nav.push(where, 'setup'))}
    onCloseBackup={closeBackupNow}
    onWrapSomethingElse={wrapSomethingElse}
  />
{:else}
  <Welcome
    canReadMessages={inTauri()}
    busy={probing}
    onStart={() => begin('mac')}
    onIphone={() => begin('iphone')}
    onDemo={demo}
    onDebug={import.meta.env.DEV ? () => go(nav.push(where, 'debug')) : undefined}
  />
{/if}
