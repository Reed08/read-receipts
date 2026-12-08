// Fonts must be loaded before the first frame: Pixi rasterizes text to a
// texture once, so a fallback font would be baked into the frame.

import '../../assets/fonts/fonts.css'

const FACES = [
  '800 100px "Bricolage Grotesque"',
  '700 100px "Bricolage Grotesque"',
  '500 100px "Bricolage Grotesque"',
  '400 40px "Inter"',
  '600 40px "Inter"',
  '700 40px "Inter"',
]

let loading: Promise<void> | null = null

export function loadFonts(): Promise<void> {
  loading ??= Promise.all(FACES.map((f) => document.fonts.load(f))).then(() => undefined)
  return loading
}
