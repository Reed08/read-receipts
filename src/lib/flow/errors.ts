// Turn a command error into a screen's worth of plain language. The Rust side
// never puts message content, names or numbers in its errors.

export type ErrorKind = 'permission' | 'missing' | 'busy' | 'unsupported' | 'other'

export interface FriendlyError {
  kind: ErrorKind
  title: string
  body: string
}

export function friendlyError(e: unknown): FriendlyError {
  const text = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e)
  if (text.includes('Full Disk Access'))
    return {
      kind: 'permission',
      title: 'Read Receipts can’t open your messages yet',
      body: 'macOS needs your OK first. Turn on Full Disk Access for Read Receipts, then reopen the app.',
    }
  if (text.includes('was not found'))
    return {
      kind: 'missing',
      title: 'No Messages history found',
      body: 'This Mac has no Messages database. Messages in iCloud only show up here once they’re on this Mac. You can still try the demo.',
    }
  if (text.includes('busy'))
    return {
      kind: 'busy',
      title: 'Messages is busy',
      body: 'The Messages database is in use right now. Give it a moment and try again.',
    }
  if (text.includes('isn’t supported') || text.includes("isn't supported"))
    return {
      kind: 'unsupported',
      title: 'This macOS version isn’t supported yet',
      body: 'Messages changed how it stores things on this version of macOS. A newer Read Receipts may fix it. The demo still works.',
    }
  return {
    kind: 'other',
    title: 'Something went wrong',
    body: 'Read Receipts couldn’t finish. Nothing was changed. Try again, or play the demo.',
  }
}
