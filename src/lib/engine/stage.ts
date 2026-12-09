// The Pixi stage: a WebGL renderer at the fixed 1080×1920 logical size. The
// live canvas is scaled to fit the window with CSS, so the show and the
// export render the exact same pixels.

import { autoDetectRenderer, Container, type Renderer } from 'pixi.js'
// Pixi generates shader and uniform code with `new Function` unless this is
// loaded; the app's CSP forbids eval, so it's required (not optional).
import 'pixi.js/unsafe-eval'
import { H, W } from '../look/tokens'

export interface Stage {
  renderer: Renderer
  /** Slides are added here. */
  root: Container
  canvas: HTMLCanvasElement
  render(): void
  destroy(): void
}

export interface StageOptions {
  canvas?: HTMLCanvasElement
  /** Keep the drawing buffer so frames can be read back after rendering (export). */
  preserveDrawingBuffer?: boolean
}

export async function createStage(o: StageOptions = {}): Promise<Stage> {
  const renderer = await autoDetectRenderer({
    // WebGL only: WebGPU in WKWebView is newer and less predictable.
    preference: ['webgl'],
    width: W,
    height: H,
    resolution: 1,
    antialias: true,
    background: 0x000000,
    canvas: o.canvas,
    preserveDrawingBuffer: o.preserveDrawingBuffer ?? false,
  })
  const root = new Container({ label: 'stage' })
  return {
    renderer,
    root,
    canvas: renderer.canvas as HTMLCanvasElement,
    render: () => renderer.render(root),
    destroy: () => {
      root.destroy({ children: true })
      renderer.destroy()
    },
  }
}
