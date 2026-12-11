# Real-data smoke test (maintainer only)

The synthetic database can't prove the app works on a real Messages history. Before each release, run this once on your own Mac, with a **release build**. Nobody else, human or AI assistant, runs this against real data during development.

## Prepare

1. `pnpm tauri build`, then open `target/release/bundle/macos/Read Receipts.app`. (Debug builds refuse real data on purpose.)
2. Quit Messages? Not required: the app reads the database read-only and works while Messages is open.

## Run through

1. **Full Disk Access.** Grant it and switch back to the app. It should notice on its own (if macOS offers *Quit & Reopen*, either button is fine); if it doesn't, click *Relaunch*. The access screen shows "All set" or moves on.
2. **Contacts.** Click *Allow Contacts*; the macOS prompt appears. Try once with *Don't Allow* as well (people should show as numbers, and "Who's this?" should list them).
3. **Years.** The year picker lists the years you actually have messages for.
4. **Crunch.** Pick the latest full year. Note how long it took.
5. **Play** the whole show and the bonus round. Check that:
   - the totals look plausible (messages, busiest day, top 5 order);
   - no business or 2FA short code appears among your top people;
   - one person with several numbers or emails appears once;
   - times of day look right for your time zone.
6. **Leave someone out** (the *Before the show* screen) and confirm they disappear from every slide.
7. **Export** the highlight video, the full show and the card; play the videos in QuickTime and Photos.
8. Tick **Include words from my messages**, rerun, and check the text slides, then confirm the exported video has none.
9. Confirm Messages still works normally and `chat.db` was not modified (Messages shows no new "recovered" items).

## What to report back

Counts and timings only, never names, numbers or message text: number of messages in the year, seconds to crunch, which step failed (if any), and your macOS version.

# iPhone backup

For any release that changes backup reading. Same rules: a release build, your own iPhone, counts only. A backup is a full copy of the phone, so delete it when you're done (step 7).

Note first whether **Messages in iCloud** is on (iPhone → Settings → your name → iCloud → Messages).

1. **Unencrypted backup.** Plug the iPhone in, open Finder, click it, choose *Back up all of the data on your iPhone to this Mac*, leave *Encrypt local backup* off, and click *Back Up Now*. Send yourself one message just before you start.
2. In the app: *Wrap an iPhone instead* → *My backup is ready* → Full Disk Access. The backup is listed with the right device name, iOS version and date, and no lock.
3. Open it, wrap the same year you wrapped from the Mac, and compare the totals. The backup may have more (green-bubble texts) or fewer (messages the phone has cleared out). A big gap is worth reporting.
4. **Newest messages.** Check that the busiest recent day, or the end date of a streak, includes the days just before the backup.
5. **Names** come from the phone's contacts. *Leave someone out* still works.
6. **Encrypted backup.** In Finder, tick *Encrypt local backup*, set a password, and back up again. The app shows a lock. A wrong password says so; the right one opens it. Note how long unlocking takes, and the app's peak memory in Activity Monitor.
7. **Delete the backup:** Finder → the iPhone → *Manage Backups…* → right-click → *Delete Backup*.

Report: messages in the year from the Mac and from the backup, whether Messages in iCloud is on, seconds to unlock and to crunch, peak memory, iOS version, and any step that failed.
