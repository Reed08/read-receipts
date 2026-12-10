/** Can this browser draw the slides? They need WebGL. */
export function hasWebGL(createCanvas: () => Pick<HTMLCanvasElement, 'getContext'>): boolean {
  try {
    const canvas = createCanvas()
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}
