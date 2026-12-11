# Journal
A personal weekly journal that works like a paper notebook. Each week is a page, sorted reverse chronologically.

<a href="docs/screenshots/desktop-week.png"><img src="docs/screenshots/demo.gif" alt="On a phone: typing a task, adding two sub-bullets with a swipe to indent, tapping the arrow to collapse them, swiping and holding to send it to next week, then holding, dragging up and holding to bring a task from Wednesday to today (click for the full window)" width="320"></a>

## Design philosophy

- **Minimize entry friction.** No naming notes, saving, or formatting. Loads fast, no fluff.
- **Tasks don't follow you.** Easy to add, but if the task doesn't remain relevant it falls off naturally. 
- **Keyboard first, phone friendly.** Everything has a shortcut on a laptop, and gestures on mobile.
- **Deploy your own.** Hosting and sync is handled by Cloudflare's free tier. Set up your own version, with your own domain or use a Cloudflare worker domain.
- **Your data stays yours.** Everything exports as JSON or Markdown, a nightly backup goes to a private GitHub repo, and the stored format is simple and documented.

## What it does
- **Bullets.** Nested to any depth. Top-level bullets start as tasks with a
  checkbox; nested ones start as notes.
  - Toggle task ↔ note with ⌘↵, and done ↔ not done with ⌘⇧↵.
  - Checking a task off gets a small animation.
  - ⌘B and ⌘I for bold and italic, and paste a URL over text to link it.
  - Type `@` to mention someone: pick them from the list, or add a new
    person on the spot. Click a name for their page: every bullet that
    mentions them, by month, editable right there. On a laptop they're in
    ⌘K too (start with `@` for people only). A spreadsheet of people can be
    loaded with `npm --prefix server run people`.
  - Collapse a bullet's children with the arrow beside it, or ⌘;. Collapsed
    bullets stay collapsed on every device.
- **Moving things.**
  - Tab and ⇧Tab indent and outdent.
  - ⌘⇧↑ and ⌘⇧↓ move a bullet, and carry it on into the next day at a day's edge.
  - ⌘⇧← brings a task to the top of today, from any day or week; ⌘⇧→ pushes it to next week (it waits at the top of next Monday).
  - Whole-bullet selection, cut and paste.
- **Saving and sync.**
  - Saves automatically and works across devices using the Cloudflare free tier.
  - Warns you if the same week was changed on two devices, rather than silently overwriting.
  - Unsaved edits are kept on the device if the app is closed mid-save.
- **Installable app (PWA).** Add it to a phone's home screen and it opens
  quickly. It offers an **Update** button when a new version is deployed.
- **Backups.** Export everything from the menu, a nightly commit to a
  private GitHub repo, and Cloudflare's 7-day database rewind.

<a href="docs/screenshots/desktop-shortcuts.png"><img src="docs/screenshots/desktop-shortcuts.png" alt="Keyboard shortcuts" width="434"></a>

## Calendar

Jump to any week or check the calendar quickly without changing apps.

- **On a laptop,** ⌘J or a click on the dates opens a grid of weeks, a month per row, with the weeks you wrote in shaded. Slide the pointer across it to see each week's days and how far away they are ("Thu, Dec 17 · 2 weeks from now"), and click a week to open it.
- **On a phone,** tap the dates and the page shrinks into a strip of week cards, each a miniature of that week's page. Swipe through them and tap one to open it.

<a href="docs/screenshots/calendar-desktop.gif"><img src="docs/screenshots/calendar-desktop.gif" alt="On a laptop: clicking the dates opens the calendar; sliding the pointer across December shows each week's days, then clicking a week in October opens it" width="480"></a> <a href="docs/screenshots/calendar-phone.gif"><img src="docs/screenshots/calendar-phone.gif" alt="On a phone: tapping the dates shrinks the page into a strip of week cards; swiping and flicking back through the weeks, then tapping one opens it" width="240"></a>

## Search

On a laptop, ⌘K searches every week. Matching bullets appear as you type, newest first, each with its date (and matching people above them). Enter goes to the top one; pick another with the arrows or a click. Its week opens with that bullet highlighted. Press ⌘Enter to see every match, grouped by day. Search runs in the browser: the first search loads every week, and later ones load only the weeks that changed.

## How it's built

- **Editor:** [ProseMirror](https://prosemirror.net), one editor per day.
  All outline edits (split, merge, indent, move) are small pure functions
  over a plain tree (`src/editor/tree.js`).
- **App:** vanilla JavaScript and CSS, bundled with Vite.
- **Server:** a single Cloudflare Worker. It serves the app and a small JSON
  API, and stores each week as one JSON document in D1 (SQLite). Saving uses
  version numbers to detect conflicts. Sign-in is a single password: a
  hashed secret, with a long-lived session cookie.
- **Tests:**
  - Unit tests: Vitest.
  - Server tests: against a local Worker and database.
  - Browser tests: Playwright, in Chromium and WebKit, on desktop and touch,
    and end to end against the real server.

## Development

```sh
npm install && npm --prefix server install
npm run dev            # the app with sample data, in memory
npm run dev:server     # the app against a local Worker + database
npm test               # unit tests
npm run test:server    # server integration tests
npm run test:browser   # browser tests (E2E_PORT / E2E_SERVER_PORT: other ports,
                       # for running in two worktrees at once)
npm run deploy         # build and deploy to Cloudflare
```

More in `docs/`:
- [self-host.md](docs/self-host.md): running your own copy.
- [backup.md](docs/backup.md): backups and restoring.
- [people.md](docs/people.md): loading people from a spreadsheet, adding details, fixing them up.

What's next is in [docs/thinking/roadmap.md](docs/thinking/roadmap.md); [plan.md](docs/thinking/plan.md) is the original brief.

To regenerate the screenshots: `node tools/screenshots.mjs`; the GIFs: `node tools/demo-gif.mjs` and `node tools/calendar-gifs.mjs` (need ImageMagick).
