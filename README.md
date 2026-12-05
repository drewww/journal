# Journal

A personal weekly journal that works like a paper notebook. Each week is a
page, and today is always at the top.

<p>
  <img src="docs/screenshots/desktop-week.png" alt="This week on a laptop" width="640">
  <img src="docs/screenshots/phone-week.png" alt="This week on a phone" width="200">
</p>

## Design philosophy

- **A page, not a database.** Opening the app shows this week, with today
  at the top and the days below it going back to Monday. There are no
  projects, tags or filters, just days and what you wrote on them.
- **Tasks don't follow you.** An unfinished task stays on the day you wrote
  it, as it would on paper. Nothing carries forward on its own, so old
  intentions fade unless you choose to bring one along. Bringing one along
  takes a single keystroke.
- **Out of the way.** No toolbar on desktop and no setup. The cursor starts at
  the top of today, saving is automatic, and a small dock in the corner
  holds the status and menu.
- **Keyboard first, phone friendly.** Everything has a shortcut on a laptop.
  On a phone the app installs to the home screen, and a toolbar along the
  top holds the same commands.
- **Your data stays yours.** Everything exports as JSON or Markdown, a
  nightly backup goes to a private GitHub repo, and the stored format is
  simple and documented.
- **Small and readable.** Plain JavaScript, with no framework and no build
  magic beyond Vite. One person should be able to read the whole codebase.

## What it does

- **Weeks and days.** Weeks start on Monday (Pacific time). Every day shows
  up, including empty ones. Step back through past weeks, and edit them freely.
- **Bullets.** Nested to any depth. Top-level bullets start as tasks with a
  checkbox; nested ones start as notes.
  - Toggle task ↔ note with ⌘↵, and done ↔ not done with ⌘⇧↵.
  - Checking a task off gets a small animation (and a haptic tick on phones).
- **Moving things.**
  - Tab and ⇧Tab indent and outdent.
  - ⌘⇧↑ and ⌘⇧↓ move a bullet, and carry it on into the next day at a day's edge.
  - ⌘⇧. brings a task to the top of today, from any day or week.
  - Whole-bullet selection, cut and paste.
- **Saving and sync.**
  - Saves automatically and works across devices.
  - Warns you if the same week was changed on two devices, rather than silently overwriting.
  - Unsaved edits are kept on the device if the app is closed mid-save.
- **Installable app (PWA).** Add it to a phone's home screen and it opens
  quickly, even with no connection. It offers an **Update** button when a new version is deployed.
- **Backups.** Export everything from the menu, a nightly commit to a
  private GitHub repo, and Cloudflare's 7-day database rewind.

<p>
  <img src="docs/screenshots/phone-last-week.png" alt="A past week on a phone" width="200">
  <img src="docs/screenshots/desktop-shortcuts.png" alt="Keyboard shortcuts" width="480">
</p>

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
npm run test:browser   # browser tests
npm run deploy         # build and deploy to Cloudflare
```

More in `docs/`:
- [deploy.md](docs/deploy.md): hosting and the domain.
- [backup.md](docs/backup.md): backups and restoring.
- [design.md](docs/design.md): decisions and why.
- [roadmap.md](docs/roadmap.md): milestones.

To regenerate the screenshots: `npm run build && node tools/screenshots.mjs`.
