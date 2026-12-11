// The app's entire IPC surface. Slides never call these; only screens do.
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import type {
  AccessStatus,
  BackupEntry,
  BackupList,
  ContactsStatus,
  OpenedBackup,
  Progress,
  StatsOptions,
  WrappedStats,
} from './stats/types'

export const inTauri = (): boolean => isTauri()

export const accessStatus = () => invoke<AccessStatus>('access_status')

export const requestContacts = () => invoke<ContactsStatus>('request_contacts')

export const availableYears = (tz: string | null) => invoke<number[]>('available_years', { tz })

/** Where the messages come from: this Mac, or an opened iPhone backup. */
export type MessageSource = 'mac' | { backup: string }

export function computeStats(
  opts: StatsOptions,
  source: MessageSource,
  onProgress: (p: Progress) => void,
): Promise<WrappedStats> {
  const progress = new Channel<Progress>()
  progress.onmessage = onProgress
  return invoke<WrappedStats>('compute_stats', { opts, source, progress })
}

export const listBackups = () => invoke<BackupList>('list_backups')

/** The native folder dialog, for a backup kept somewhere else. `null` if cancelled. */
export const pickBackupFolder = () => invoke<BackupEntry | null>('pick_backup_folder')

/** Unlock a backup and read it into memory. The password isn't kept anywhere. */
export const openBackup = (id: string, password: string | null) =>
  invoke<OpenedBackup>('open_backup', { id, password })

/** Drop the open backup from memory. */
export const closeBackup = () => invoke<void>('close_backup')

export type SettingsPane = 'fullDiskAccess' | 'contacts'

export const openPrivacySettings = (pane: SettingsPane) => invoke<void>('open_privacy_settings', { pane })

/** Restart the app (a Full Disk Access grant applies to a new process). */
export const relaunch = () => invoke<void>('relaunch')
