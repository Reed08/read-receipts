# Read Receipts

**[readreceipts.reed920.xyz](https://readreceipts.reed920.xyz)**: download, install guide and a demo you can play in your browser.

**Your year in texts, wrapped up.** Read Receipts is a Mac app that turns a year of your messages into an animated, Stories-style recap: your busiest day, who you text most, your laugh of choice, your texting personality, and more. Then you can save a video or an image to share.

![A few slides from the demo recap](docs/demo.gif)

> **Not affiliated with Apple or Spotify.** "iMessage" and "Messages" are trademarks of Apple Inc.; "Wrapped" is a trademark of Spotify. This project is independent and uses neither company's branding. The screenshots and GIF use made-up demo data.

## Privacy, in plain words

- **Nothing leaves your Mac.** The app makes no network connections at all: no analytics, no crash reports, no updater, no online fonts. You can check: the Content Security Policy in [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json) only allows the app's own files, and CI fails if the built app contains a web address it might fetch.
- **Messages are read, never changed.** The Messages database is opened read-only. The app never writes to Messages, Contacts or an iPhone backup.
- **Nothing is saved** except videos and images you choose to export. Your stats live in memory and are gone when you quit.
- **Message text is off by default.** Phrases, keyboard smashes and the "Who said it?" game need your words, so they only appear if you tick *Include words from my messages*. Your phrase and smashes go in an exported video or image only if you tick those slides yourself; your friends' words ("Who said it?") are never exported. A phrase that spells out a name you've chosen to hide is left out, but the app can't recognise every nickname, so check the preview.
- **You control names.** Leave people out before the show, and pick how names appear before you export (first names, initials, or "Friend 1").
- It's [open source](LICENSE) (GPL-3.0-or-later), so you don't have to take my word for any of this.

## Wrap an iPhone

*From version 0.2.0.* Your messages are on your iPhone but not your Mac? Or you don't have a Mac of your own? Use any Mac:

1. Plug the iPhone in with a cable, open Finder, click the iPhone, choose **Back up all of the data on your iPhone to this Mac**, and click **Back Up Now**. It copies the whole phone, so it can take from 10 minutes to an hour.
2. In Read Receipts, click **Wrap an iPhone instead**, pick the backup, and enter its password if you encrypted it.
3. When you're done, delete the backup (Finder → the iPhone → Manage Backups). Do this especially on a Mac that isn't yours.

Only the backup's Messages database and address book are read, into memory; nothing is written to disk, and the password is never saved. Backups from iOS 13 or newer work. A backup has only what's stored on the phone, so messages it has cleared out aren't in it.

## Sharing

Click **Export** to save:

- **A video** (1080×1920, with music): the **Highlight** (under a minute, the default), the **Full show**, or a **Custom** pick of slides, including the bonus ones. The slides play in show order, with the summary card last, and a video can be up to 5 minutes. Some apps trim videos longer than a minute.
- **An image** of any one slide (the summary card by default).

Both use the name style you choose on that screen.

## Install

1. Download it from **[readreceipts.reed920.xyz](https://readreceipts.reed920.xyz)** and follow the [install guide](https://readreceipts.reed920.xyz/#install), which has pictures for every step. In short: open the `.dmg` and drag **Read Receipts** into Applications. Needs macOS 14 or newer. (Every version is also on the [Releases page](https://github.com/Reed08/read-receipts/releases), with checksums.)
2. Open it. The app walks you through the rest:
   - **Full Disk Access** (required): macOS protects the Messages database, so you turn this on once in System Settings → Privacy & Security → Full Disk Access, then switch back to the app. It usually notices right away; if it doesn't, click *Relaunch*.
   - **Contacts** (optional): so people show as names instead of phone numbers.
3. Pick a year and enjoy. Want a peek first? **Try the demo** needs no permissions.

### Other years

*From version 0.2.0.* After your first recap, the home screen lists every year with messages. Click one to wrap it with the same choices: names you typed and people you left out carry over, and a year you've already opened comes back instantly. **Edit people** and **Change options** are there too, and Back works on every screen before the show. Nothing is saved: quit the app and it forgets all of it. With an iPhone backup, the backup stays open (in memory) while you switch years, so the password is only asked once; **Close the backup** on the home screen drops it, and then any year asks for the password again.

### Signed and notarized

From version 0.2.0, releases are signed with a Developer ID and notarized by Apple, so the app opens like any other download (macOS asks once whether you're sure). To check: `spctl --assess --verbose=2 "/Applications/Read Receipts.app"` should say `accepted` and `source=Notarized Developer ID`.

**Updating from 0.1.0:** 0.1.0 wasn't signed, so to macOS the signed version is a new app, and the Full Disk Access you gave the old one no longer counts, even if the switch still looks on. In System Settings → Privacy & Security → Full Disk Access, select Read Receipts, click **−**, then add it again with **+**. Check Contacts too if names stop showing. Later updates keep their access.

Version 0.1.0 itself, and any build without the signing secrets, isn't notarized: macOS refuses to open it the first time. Try to open it, then go to System Settings → Privacy & Security, scroll down to the message about Read Receipts and click **Open Anyway**. If you'd rather not trust a build, [build it yourself](#build-from-source).

## Build from source

Needs [Rust](https://rustup.rs), Node 22+ and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm synth          # makes the synthetic test database in fixtures/ (once per clone)
pnpm dev:web        # the slides in a browser, with demo data
pnpm tauri dev      # the app, reading the synthetic database
pnpm verify         # everything that has to pass: types, lint, tests, build
pnpm tauri build    # a release app and DMG
```

Development builds never read your real messages, contacts or iPhone backups; they use the made-up ones in `fixtures/` (the encrypted backup's password is `fixture`). See [CONTRIBUTING.md](CONTRIBUTING.md).

## How it works

A Rust crate (`crates/receipts-core`) reads the Messages database (the Mac's, or the one inside an iPhone backup) with [`imessage-database`](https://crates.io/crates/imessage-database), computes one typed stats object, and hands it to a Svelte + PixiJS front end that draws the slides. The same slides render the live show and the video, frame by frame, so the video matches what you saw. Plans and decisions are in [PLAN.md](PLAN.md).

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
