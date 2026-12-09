// The app's entire IPC surface. Slides never call these; only screens do.
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import type { AccessStatus, ContactsStatus, Progress, StatsOptions, WrappedStats } from './stats/types'

export const inTauri = (): boolean => isTauri()

export const accessStatus = () => invoke<AccessStatus>('access_status')

export const requestContacts = () => invoke<ContactsStatus>('request_contacts')

export const availableYears = (tz: string | null) => invoke<number[]>('available_years', { tz })

export function computeStats(opts: StatsOptions, onProgress: (p: Progress) => void): Promise<WrappedStats> {
  const progress = new Channel<Progress>()
  progress.onmessage = onProgress
  return invoke<WrappedStats>('compute_stats', { opts, progress })
}

export type SettingsPane = 'fullDiskAccess' | 'contacts'

export const openPrivacySettings = (pane: SettingsPane) => invoke<void>('open_privacy_settings', { pane })

/** Restart the app (a Full Disk Access grant applies to a new process). */
export const relaunch = () => invoke<void>('relaunch')
