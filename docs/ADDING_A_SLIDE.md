# Adding a slide

Every slide follows the same pattern as **Top 5** (`src/lib/slides/top-5/`), which is the worked example
throughout this guide. Read its three files side by side with this page.

## The one rule: a slide is a pure function of time

The live show and the video export render the same slide. The exporter draws frame *i* by calling
`seek(i / 30)`, possibly in any order, so **what's on screen after `seek(t)` must depend only on `t`**
(and, in the live show, on the viewer's answer to a guess). In practice:

- No `Math.random`: use `ctx.rng('some-seed')`.
- No `Date.now`, `performance.now`, `requestAnimationFrame` or `setTimeout` inside a slide.
- Motion is declared on a timeline, or computed from `t` in an `after` hook. Particles use closed-form
  motion (`look/particles.ts`), never per-frame integration.
- Everything visible is drawn in the Pixi canvas. HTML overlays don't make it into the video.

`src/lib/slides/slides.test.ts` enforces this for every slide in the registry: it snapshots the scene graph
after `seek(t)` for many `t`, then seeks the same times in shuffled order and expects identical snapshots
(live and video). It also checks lengths, cues, alt text, every privacy mode and reduced motion, so a
new slide is covered the moment it is registered. Add a `SECTION` entry there for the stats field that hides
it. Interactive slides (Top 5) keep their own test file for gates and input. A common slip: an `after` hook that
returns early before it has reset everything it writes (the shake offset in `popped-off`).

## Checklist

1. **Data.** If the slide needs new numbers, add a nullable section to `crates/receipts-core/src/stats.rs`
   (`null` = hide the slide), compute it in an `engine/*.rs` module with its hide threshold as a constant
   at the top, run `pnpm gen:types`, plant a fact in `crates/synth-db` and assert it in
   `crates/receipts-core/tests/synthetic.rs`, then `pnpm synth` to refresh `fixtures/demo-stats.json`.
2. **Folder.** `src/lib/slides/<slide-id>/` with:
   - `scene.ts`: `build(ctx)`, which creates the Pixi objects and the timeline, and exports `LENGTH`
     (`{ live, video }` seconds). A slide with many beats or two very different cuts (Top 5) puts them in a
     separate `beats.ts`; simple slides multiply their live-length beats by `k.s` (`video / live`, 1 live).
   - `index.ts`: the `SlideDef` (id, title, availability, durations, alt text, `build`).
   - Simple slides build on `slides/kit.ts` (next section). Interactive ones (Top 5) build the timeline themselves.
3. **Register it** in `src/lib/slides/registry.ts` (`mainShow` order is the show's energy curve; see
   PLAN.md §4). Set `highlight: true` if it belongs in the highlight video, and decide whether it can be
   exported at all (see Export below).
4. **Check it** at the dev freeze-frame URLs (`pnpm dev:web`):
   `?slide=<id>` loops it, `&t=4.2` freezes a frame, `&mode=video` shows the export cut, `&names=hidden`
   and `&rm=1` (reduced motion) check the variants, and `&pick=0` answers a guess.
5. `pnpm verify`.

## The definition (`index.ts`)

```ts
export const top5: SlideDef = {
  id: 'top-5',
  title: 'Your Top 5', // also the accessible label
  section: 'main',
  highlight: true,
  interactive: true,
  isAvailable: (s) => s.topPeople !== null,
  duration: beats('live', 4).end, // nominal; the instance's duration is authoritative
  videoDuration: beats('video', 4).end,
  altText, // one description of the whole slide, read by screen readers
  build: buildTop5,
}
```

`altText` describes everything the slide shows, in the order it shows it (Top 5 counts down so #1 is
still announced last). Set `needsText: true` for slides that use message text; they're dropped unless
the user turned "Include words from messages" on.

## Export

Every slide can be picked for a custom video or saved as an image (its video cut's last frame), so each one
needs:

- a `video` mode that works without input (no gate) and ends on a frame that reads well as a still;
- a `videoDuration` matching that cut. The Export screen adds these up before anything is built. If the
  length depends on the data (Top 3 vs Top 5), also set `videoLength(stats)`.

Set `exportable: false` if the slide must never leave the app (Who Said It? shows friends' words). A
`needsText` slide is exportable, but it's listed only when the user turned words on, starts unticked and is
labelled "Shows words from your messages", so don't set `highlight` on it. `exportSlides` in `registry.ts`
turns the user's choice into the video's slides.

## The kit (`slides/kit.ts`)

`buildSlide(ctx, theme, LENGTH, (k) => { … })` gives a slide the shared scaffolding: the backdrop, the entrance
transition (`look/motion.ts` `transition`, a fade plus a settle from 5% larger; the next slide's entrance is the
cut between slides, there is no exit), `tl.extend` to the right length and the instance object. `k` has the
timeline (`k.tl`), `k.live`, `k.rm`, `k.add(obj)`, `k.kicker('Title')` (the accent line at the top),
`k.countUp(text, { at, dur, to, format })` and `k.ticks(at, dur)`. Cold Open, Year in Texts, Popped Off and the
rest of M4 are worked examples; Top 5 shows the lower-level version.

## The scene (`scene.ts`)

`build(ctx)` gets:

| `ctx.` | What |
|---|---|
| `stats` | `WrappedStats`, already passed through `applyPrivacy`. Show names with `shortName(ctx.person(id))`. |
| `root` | Your 1080×1920 container. Add everything here. |
| `mode` | `'live'` or `'video'`. The video cut is shorter and has no interaction. |
| `reducedMotion` | Fewer particles, no flashes, no shakes. |
| `rng(seed)` | Seeded random numbers. |
| `person(id)` | Look up a person. |

It returns `{ duration, seek, sfx, destroy }`, plus `gate` and `onInput` if it's interactive.

### Building blocks (`src/lib/look/`)

- `tokens.ts`: `W`, `H`, `CX`, `space`, `palette`, `personColor`, `type` sizes, and a `themes` entry per slide
  (add one for your slide: background gradient, glows, text colours, accent).
- `text.ts`: `display()` (Bricolage Grotesque, headlines and numbers), `body()` (Inter), `fitWidth()` to
  shrink long names, and `fmt()`/`plural()` for numbers (fixed `en-US`, so frames don't vary by machine).
- `shapes.ts`: `bubble()` (with a tail), `avatar()`, `typingBubble()`, `crown()`. Shapes are centred on
  their origin so they scale and rotate in place.
- `backdrop.ts`: gradient background, drifting glows and floating bubbles. Drive it from the
  **ambient** clock, `tl.after((_, ambient) => bd.update(ambient))`, so it keeps drifting instead of
  rewinding while a gate loops (see Interaction).
- `particles.ts`: `burst()` for confetti. In a `buildSlide` slide use `k.burst({...})`, which adds it and keeps it moving.
- `shapes.ts`: `roundBar` + `redrawOnChange` for bars that grow (redraw at the current size, never scale).
- `motion.ts`: `riseIn`, `popIn`, `swingIn`, `exitTo`, plus `shake(t, amp)`.

### The timeline (`src/lib/engine/timeline.ts`)

```ts
const tl = timeline()
tl.to(row, { x: [-1080, 540], rotation: [0.12, 0] }, { at: 1.3, dur: 0.7, ease: 'spring' })
tl.to([a, b, c], { alpha: [0, 1] }, { at: 2, dur: 0.3, stagger: 0.1 })
tl.set(flash, { alpha: 0 }, 0)
tl.after((t) => setText(count, plural(Math.round(total * progress(t, 1.5, 0.8)), 'message')))
tl.cue(1.58, 'pop', { gain: 0.8 })
tl.extend(b.end)
```

- For each (object, property), the **last tween that started at or before `t`** wins. Before the first
  tween, its `from` value applies. So an object whose only tween starts at 10 s shows that tween's `from`
  from t = 0. Add `tl.set(obj, { alpha: 0 }, 0)` if it must stay hidden until then.
- `scale` is set uniformly through `scale.set()`. Dotted paths like `'scale.x'` also work.
- **A tween and an `after` hook must never write the same property of the same object.** When you need both
  (Top 5's guess choices pop in with a tween and bob with a hook), nest a container: tween the outer one and
  let the hook drive the inner one.
- The motion helpers read the object's *current* position as its resting place, so lay the object out
  first, then call them.
- Anything that fades must be drawn so nothing inside it overlaps, or the overlap shows darker when
  translucent. Draw a shape as one outline (`bubble()` draws body and tail as a single path), and swap
  layers with `visible` instead of stacking them (Top 5's highlighted guess hides the plain bubble under it).
- Change `Text.text` only when the string changes (Top 5's `setText` helper): each change re-rasterizes
  the text.

### Sound

`tl.cue(at, sound, { gain, dur })` registers a sound effect (`tick`, `whoosh`, `pop`, `chime`, `blip`,
`drumroll`; synthesized in `engine/audio.ts`). Cues never change visuals. The live player fires them as
time passes, and the exporter mixes them into the video's audio at the same times.

The music (`engine/score.ts` + `engine/music.ts`) dips under each cue by itself (`duckFor`: pops, chimes,
whooshes and blips a little, a drumroll a lot, ticks not at all), so a slide never needs to turn it down.
The music is in C major and stays below 1 kHz, so the chime agrees with it and the higher SFX stay clear.
If you add a new SFX, give it a `duckFor` entry and run Debug → "Check music".

### Interaction (live only)

Top 5's guess is a **gate**: `{ opensAt, loopStart, loopEnd, prompt, choices, isOpen() }`. While it's open,
the player loops `t` within `[loopStart, loopEnd]`. Make that stretch seamless (Top 5's bob is zero at
both ends) and put no cues in it. Choices are accepted from `opensAt`. `onInput` receives taps in canvas
coordinates, `choose` (keys 1–9 and the screen-reader buttons) and `skip`. Return true only when you used
the input: a tap that misses every choice falls through to navigation (left third back, otherwise
forward, which skips the guess). Once the gate closes, the player
jumps to `loopEnd`. The answer is the only state besides `t` that frames may depend on.

Two things keep the wait smooth, and Top 5's tests check both:
- **Nothing may still be animating at `loopStart`.** Start the loop after every entrance has settled,
  or each loop restarts it. The test seeks `loopEnd` and `loopStart` and expects identical frames.
- **Background motion uses the ambient clock.** `seek(t, ambient)` gets a second time, `ambient`: how
  long the slide has been on screen. It keeps running while `t` loops, and equals `t` in the export.
  Use it only for background motion that shouldn't rewind. Tweens always use `t`. The video cut has no
gate; Top 5 hops a highlight across the choices instead.

## Copy and tone

Kind, never judgy (PLAN.md §4 tone notes). Numbers get context ("That's about 17 a day."). Use the
person's short name. Keep a line to one idea.
