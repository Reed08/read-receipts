// The exporter: renders the video cut frame by frame on an offscreen
// 1080×1920 WebGL canvas and encodes it with Mediabunny (H.264 + AAC in MP4).
// Because slides are pure functions of t, frame i is exactly `seek(i / fps)`.

import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  canEncodeAudio,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
} from 'mediabunny'
import { loadFonts } from '../look/fonts'
import { H, W } from '../look/tokens'
import { slideContext } from '../slides/context'
import type { SlideDef, SlideInstance } from '../slides/types'
import type { WrappedStats } from '../stats/types'
import { renderMix, SAMPLE_RATE } from './audio'
import { frameAt, sequence, sequenceCues } from './sequence'
import { createStage, type Stage } from './stage'

export const FPS = 30
const VIDEO_BITRATE = 10_000_000
const AUDIO_BITRATE = 192_000

export class ExportError extends Error {}

/**
 * Use WebKit's AAC encoder when it has one, else the bundled WASM one (older
 * macOS). A failed attempt isn't cached, so the next export tries again.
 */
let aacReady: Promise<void> | null = null
function ensureAac(): Promise<void> {
  aacReady ??= (async () => {
    if (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: SAMPLE_RATE, bitrate: AUDIO_BITRATE })) return
    const [{ registerAacEncoder }, { default: workerUrl }] = await Promise.all([
      import('@mediabunny/aac-encoder'),
      // Served from the app itself: the CSP allows no blob: workers.
      import('aac-encoder-worker?url'),
    ])
    ;(globalThis as Record<symbol, unknown>)[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = workerUrl
    registerAacEncoder()
  })().catch((e: unknown) => {
    aacReady = null
    throw e
  })
  return aacReady
}

interface Scene {
  stage: Stage
  canvas: HTMLCanvasElement
  instances: SlideInstance[]
  destroy(): void
}

/** Build every slide (video cut) on one offscreen stage. */
async function buildScene(stats: WrappedStats, slides: SlideDef[], reducedMotion = false): Promise<Scene> {
  await loadFonts()
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const stage = await createStage({ canvas, preserveDrawingBuffer: true })
  const instances = slides.map((def) => {
    const ctx = slideContext(def, stats, { mode: 'video', reducedMotion })
    ctx.root.visible = false
    stage.root.addChild(ctx.root)
    return def.build(ctx)
  })
  return {
    stage,
    canvas,
    instances,
    destroy: () => {
      for (const inst of instances) inst.destroy()
      stage.destroy()
    },
  }
}

/** Show slide `index` at local time `t` and render it. */
function show(scene: Scene, index: number, t: number) {
  scene.stage.root.children.forEach((c, i) => (c.visible = i === index))
  scene.instances[index].seek(t)
  scene.stage.render()
}

export interface VideoExportOptions {
  stats: WrappedStats
  slides: SlideDef[]
  /** 0–1 as frames are encoded. */
  onProgress?(p: number): void
  signal?: AbortSignal
}

/** Render and encode the video cut. Resolves to an MP4 blob. */
export async function exportVideo(o: VideoExportOptions): Promise<Blob> {
  if (o.slides.length === 0) {
    throw new ExportError("There's nothing to put in the video yet: none of its slides have enough data.")
  }
  if (typeof VideoEncoder === 'undefined' || !(await canEncodeVideo('avc', { width: W, height: H }))) {
    throw new ExportError("This Mac's WebKit can't encode H.264 video. Update macOS or Safari and try again.")
  }
  await ensureAac()
  const scene = await buildScene(o.stats, o.slides)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  try {
    const seq = sequence(
      scene.instances.map((i) => i.duration),
      FPS,
    )
    const mix = await renderMix(
      sequenceCues(
        seq,
        scene.instances.map((i) => i.sfx),
      ),
      seq.duration,
    )
    const video = new CanvasSource(scene.canvas, { codec: 'avc', bitrate: VIDEO_BITRATE, keyFrameInterval: 2 })
    const audio = new AudioBufferSource({ codec: 'aac', bitrate: AUDIO_BITRATE })
    output.addVideoTrack(video, { frameRate: FPS })
    output.addAudioTrack(audio)
    await output.start()

    // Feed audio a second ahead of the video so the muxer can interleave.
    let audioDone = 0
    const feedAudio = async (until: number) => {
      while (audioDone < Math.min(until, seq.duration)) {
        const next = Math.min(audioDone + 1, seq.duration)
        await audio.add(slice(mix, audioDone, next))
        audioDone = next
      }
    }
    for (let i = 0; i < seq.frames; i++) {
      if (o.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
      if (i % FPS === 0) await feedAudio(i / FPS + 1)
      const { index, t } = frameAt(seq, i, FPS)
      show(scene, index, t)
      await video.add(i / FPS, 1 / FPS)
      o.onProgress?.((i + 1) / seq.frames)
      // Let the UI repaint the progress bar now and then.
      if (i % 15 === 14) await new Promise((r) => setTimeout(r, 0))
    }
    await feedAudio(seq.duration)
    await output.finalize()
    const buf = output.target.buffer
    if (!buf) throw new ExportError('The video came out empty.')
    return new Blob([buf], { type: 'video/mp4' })
  } catch (e) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel()
    throw e
  } finally {
    scene.destroy()
  }
}

/** Copy [from, to) seconds of a buffer into a new AudioBuffer. */
function slice(src: AudioBuffer, from: number, to: number): AudioBuffer {
  const start = Math.round(from * src.sampleRate)
  const end = Math.min(src.length, Math.round(to * src.sampleRate))
  const out = new AudioBuffer({
    length: Math.max(1, end - start),
    numberOfChannels: src.numberOfChannels,
    sampleRate: src.sampleRate,
  })
  for (let c = 0; c < src.numberOfChannels; c++) {
    out.copyToChannel(src.getChannelData(c).subarray(start, end), c)
  }
  return out
}

export interface StillOptions {
  stats: WrappedStats
  slide: SlideDef
  /** Seconds into the slide's video cut; default its last frame. */
  t?: number
}

/** Render one frame as a PNG (the M4 Summary Card uses this path). */
export async function exportStill(o: StillOptions): Promise<Blob> {
  const scene = await buildScene(o.stats, [o.slide])
  try {
    const inst = scene.instances[0]
    show(scene, 0, Math.min(o.t ?? inst.duration, inst.duration))
    return await new Promise<Blob>((resolve, reject) =>
      scene.canvas.toBlob((b) => (b ? resolve(b) : reject(new ExportError("Couldn't make the image."))), 'image/png'),
    )
  } finally {
    scene.destroy()
  }
}
