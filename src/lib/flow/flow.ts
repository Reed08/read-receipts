// Onboarding helpers. Pure, so they're easy to test. (The screen order lives in
// `App.svelte`'s `Screen` type, the single source of truth.)

/** Default year: the current one, else the newest year that has messages. */
export function defaultYear(years: number[], currentYear: number): number | null {
  if (years.includes(currentYear)) return currentYear
  return years.length ? Math.max(...years) : null
}

/** The line under a backup's name, e.g. "iOS 18.1 · backed up Dec 5, 2026". */
export function backupDetail(b: { iosVersion: string | null; lastBackup: string | null }): string {
  const when = b.lastBackup ? new Date(b.lastBackup) : null
  const parts = [
    b.iosVersion && `iOS ${b.iosVersion}`,
    when && !Number.isNaN(when.getTime()) && `backed up ${when.toLocaleDateString('en-US', { dateStyle: 'medium' })}`,
  ]
  return parts.filter(Boolean).join(' · ')
}
