# Journal

A personal weekly journal that works like a paper notebook. Each week is a page, sorted reverse chronologically.

<table>
  <tr><th>Web</th><th>Mobile</th></tr>
  <tr>
    <td><a href="docs/screenshots/desktop-week.png"><img src="docs/screenshots/desktop-week-crop.png" alt="This week in a web browser (detail; click for the full window)" width="260"></a></td>
    <td><a href="docs/screenshots/phone-week.png"><img src="docs/screenshots/phone-week.png" alt="This week on a phone" width="260"></a></td>
  </tr>
</table>

## Design philosophy

- **Minimize entry friction.** No naming notes, saving, or formatting. Loads fast, no fluff.
- **Tasks don't follow you.** Easy to add, but if the task doesn't remain relevant it falls off naturally. 
- **Keyboard first, phone friendly.** Everything has a shortcut on a laptop. While editing, gestures anywhere on the page act on the bullet you're in (it's lightly tinted): swipe sideways to indent or outdent, and keep holding at the end of the swipe to push it to next week (right) or bring it to today (left); press, hold and drag up or down to move it.
- **Your data stays yours.** Everything exports as JSON or Markdown, a nightly backup goes to a private GitHub repo, and the stored format is simple and documented.

## What it does
- **Bullets.** Nested to any depth. Top-level bullets start as tasks with a
  checkbox; nested ones start as notes.
  - Toggle task ↔ note with ⌘↵, and done ↔ not done with ⌘⇧↵.
  - Checking a task off gets a small animation.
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

<p>
  <a href="docs/screenshots/phone-last-week.png"><img src="docs/screenshots/phone-last-week.png" alt="A past week on a phone" width="179"></a>
  <a href="docs/screenshots/desktop-shortcuts.png"><img src="docs/screenshots/desktop-shortcuts.png" alt="Keyboard shortcuts" width="434"></a>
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
npm run test:browser   # browser tests (E2E_PORT / E2E_SERVER_PORT: other ports,
                       # for running in two worktrees at once)
npm run deploy         # build and deploy to Cloudflare
```

More in `docs/`:
- [self-host.md](docs/self-host.md): running your own copy.
- [backup.md](docs/backup.md): backups and restoring.
- [design.md](docs/design.md): decisions and why.
- [roadmap.md](docs/roadmap.md): milestones.

To regenerate the screenshots: `node tools/screenshots.mjs`.
