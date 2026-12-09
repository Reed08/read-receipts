// Saving exports. In the app, the bytes go to the `save_file` command, which
// asks for a path with the native save dialog and writes only there. In
// `pnpm dev:web` it falls back to a browser download.

import { invoke } from '@tauri-apps/api/core'
import { inTauri } from './api'

/** Returns false if the user cancelled the save dialog. */
export async function saveFile(blob: Blob, fileName: string): Promise<boolean> {
  if (inTauri()) {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    return invoke<boolean>('save_file', bytes, { headers: { 'x-file-name': fileName } })
  }
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return true
}
