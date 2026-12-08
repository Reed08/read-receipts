// Test-only: lets Pixi build scenes (and measure text) under Node, where
// there's no DOM canvas. Text widths are approximate (0.55 em per grapheme),
// which is enough for layout code like `fitWidth` to run deterministically.

import { DOMAdapter, BrowserAdapter, type Adapter } from 'pixi.js'

class FakeContext2D {
  font = '10px sans-serif'
  letterSpacing = '0px'
  textLetterSpacing = '0px'
  fillStyle: unknown = '#000'
  createLinearGradient() {
    return { addColorStop() {} }
  }
  createRadialGradient() {
    return { addColorStop() {} }
  }
  fillRect() {}
  translate() {}
  rotate() {}
  scale() {}
  measureText(text: string) {
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 10)
    const width = [...text].length * size * 0.55
    return {
      width,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: width,
      actualBoundingBoxAscent: size * 0.8,
      actualBoundingBoxDescent: size * 0.2,
    }
  }
}

function fakeCanvas(width = 1, height = 1) {
  return { width, height, style: {}, getContext: () => new FakeContext2D() }
}

let installed = false

export function installNodePixi(): void {
  if (installed) return
  installed = true
  const adapter: Adapter = {
    ...BrowserAdapter,
    createCanvas: fakeCanvas as unknown as Adapter['createCanvas'],
    getCanvasRenderingContext2D: () => FakeContext2D as unknown as typeof CanvasRenderingContext2D,
    getFontFaceSet: () => null,
  }
  DOMAdapter.set(adapter)
}
