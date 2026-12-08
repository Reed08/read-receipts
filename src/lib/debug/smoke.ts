// WebCodecs smoke test (PLAN.md risk R2): can this webview encode H.264 and
// AAC? Temporary: lives on the debug screen until the exporter lands (M3).
import { canEncodeAudio, canEncodeVideo } from 'mediabunny'
import { invoke } from '@tauri-apps/api/core'

export interface SmokeReport {
  userAgent: string
  videoEncoder: boolean
  audioEncoder: boolean
  avc: boolean
  aac: boolean
  avc1080x1920: boolean
}

async function safe(check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check()
  } catch {
    return false
  }
}

export async function runSmoke(): Promise<SmokeReport> {
  return {
    userAgent: navigator.userAgent,
    videoEncoder: typeof globalThis.VideoEncoder === 'function',
    audioEncoder: typeof globalThis.AudioEncoder === 'function',
    avc: await safe(() => canEncodeVideo('avc')),
    aac: await safe(() => canEncodeAudio('aac')),
    avc1080x1920: await safe(() => canEncodeVideo('avc', { width: 1080, height: 1920, frameRate: 30 })),
  }
}

/** Debug builds print the report to the terminal running `tauri dev`. */
export async function reportSmoke(report: SmokeReport): Promise<void> {
  await invoke('log_smoke', { report })
}
