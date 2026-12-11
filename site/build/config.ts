// Facts the pages are built from. Change them here, not in the HTML.

/**
 * Is the released app signed and notarized by Apple? While false, the install
 * guide includes the "Open Anyway" step; set it to true to remove that step.
 */
export const SIGNED = false

export const SITE_URL = 'https://readreceipts.reed920.xyz'
export const REPO_URL = 'https://github.com/Reed08/read-receipts'
/** The release workflow uploads the DMG under this fixed name, so the link never changes. */
export const DOWNLOAD_URL = `${REPO_URL}/releases/latest/download/Read-Receipts.dmg`

export interface Release {
  version: string
  bytes: number
}

/**
 * The latest published release, passed in by the Pages workflow as
 * SITE_VERSION (a tag like `v0.1.0`) and SITE_DMG_BYTES. Neither set means
 * there's no release yet ("Coming soon"); one without the other is a mistake.
 */
export function releaseFrom(env: Record<string, string | undefined>): Release | null {
  const tag = env.SITE_VERSION?.trim() ?? ''
  const size = env.SITE_DMG_BYTES?.trim() ?? ''
  if (!tag && !size) return null
  const version = tag.replace(/^v/, '')
  const bytes = Number(size)
  if (!/^\d+\.\d+\.\d+$/.test(version) || !Number.isInteger(bytes) || bytes <= 0) {
    throw new Error('SITE_VERSION must look like v1.2.3 and SITE_DMG_BYTES must be a file size in bytes')
  }
  return { version, bytes }
}

/** The first version that can wrap an iPhone backup. */
export const IPHONE_SINCE = '0.2.0'

/**
 * Does the version the Download button gives out wrap iPhone backups? The pages
 * only mention it once it does, however early the copy is merged.
 */
export function hasIphoneBackup(release: Release | null): boolean {
  if (!release) return false
  return release.version.localeCompare(IPHONE_SINCE, 'en', { numeric: true }) >= 0
}
