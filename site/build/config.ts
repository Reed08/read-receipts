// Facts the pages are built from. Change them here, not in the HTML.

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

/** Is the version the Download button gives out `version` or newer? */
function since(release: Release | null, version: string): boolean {
  if (!release) return false
  return release.version.localeCompare(version, 'en', { numeric: true }) >= 0
}

/** The first version that can wrap an iPhone backup. */
export const IPHONE_SINCE = '0.2.0'

/**
 * Does the version the Download button gives out wrap iPhone backups? The pages
 * only mention it once it does, however early the copy is merged.
 */
export function hasIphoneBackup(release: Release | null): boolean {
  return since(release, IPHONE_SINCE)
}

/** The first version signed with a Developer ID and notarized by Apple. */
export const SIGNED_SINCE = '0.2.0'

/**
 * Is the version the Download button gives out signed and notarized? Until it
 * is, the install guide keeps the "Open Anyway" step, so merging the signed
 * copy before the signed release is published can't drop that step too early.
 */
export function isSigned(release: Release | null): boolean {
  return since(release, SIGNED_SINCE)
}
