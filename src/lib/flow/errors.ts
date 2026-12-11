// Turn a command error into a screen's worth of plain language. The Rust side
// never puts message content, names or numbers in its errors.

export type ErrorKind = 'permission' | 'missing' | 'busy' | 'unsupported' | 'backup' | 'other'

export interface FriendlyError {
  kind: ErrorKind
  title: string
  body: string
}

/** The codes `receipts-core`'s `BackupError` sends (plus `closed`, from the app). */
const BACKUP_ERRORS: Record<string, [title: string, body: string]> = {
  'backup/not-a-backup': [
    'That isn’t an iPhone backup',
    'Pick the backup folder itself. Its name is a long string of letters and numbers, and it has a file called Info.plist inside.',
  ],
  'backup/incomplete': [
    'This backup isn’t finished',
    'Let Finder finish backing up the iPhone, then try again.',
  ],
  'backup/too-old': [
    'This backup is too old',
    'Backups from iOS 12 and earlier aren’t supported. Update the iPhone and back it up again.',
  ],
  'backup/no-messages': [
    'No messages in this backup',
    'A backup only has what’s stored on the iPhone. Check that your messages show up in Messages on the phone, then back it up again.',
  ],
  'backup/password-required': ['This backup is encrypted', 'Enter its password to open it.'],
  'backup/wrong-password': [
    'That password didn’t work',
    'It’s the backup password chosen in Finder, not your iPhone passcode or your Apple Account password.',
  ],
  'backup/damaged': [
    'This backup looks damaged',
    'Some of it couldn’t be read. Back up the iPhone again, then try again. Nothing was changed.',
  ],
  'backup/unsupported': [
    'This iPhone’s messages can’t be read yet',
    'Messages changed how it stores things on this version of iOS. A newer Read Receipts may fix it.',
  ],
  'backup/closed': ['The backup was closed', 'Pick it again to carry on.'],
  'backup/blocked': [
    'This build won’t read real backups',
    'A development build only reads the made-up fixtures, never a real iPhone backup. Use the released app for your own phone.',
  ],
}

export function friendlyError(e: unknown): FriendlyError {
  const text = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e)
  if (text === 'backup/no-access')
    return {
      kind: 'permission',
      title: 'Read Receipts can’t open the backup yet',
      body: 'macOS needs your OK first. Turn on Full Disk Access for Read Receipts, then reopen the app.',
    }
  if (Object.hasOwn(BACKUP_ERRORS, text)) {
    const [title, body] = BACKUP_ERRORS[text]
    return { kind: 'backup', title, body }
  }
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
