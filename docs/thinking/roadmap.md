ROADMAP TO v1
-------------

Order of work from the prototype to a small v1 you use every day. Decisions referenced (A–F) are in design.md; the first milestone is detailed in prototype.md.

**Sequencing principle:** retire the scariest unknowns first, and get to "I'm actually using this" as early as possible. Each milestone ends in something you can use or a decision, not just code.


## What v1 is

**In v1:**
- Week page: Monday-start weeks in one fixed time zone (configurable; Pacific by default), today at top, reverse-chronological days with empty headers. Past days are editable.
- Bullet editor from the prototype: nested bullets, smooth cursor, tab/shift-tab, move up/down, task/note toggle, checkboxes with strikethrough, whole-bullet copy/paste, undo.
- Week navigation (buttons + shortcuts, jump to today).
- Saved to a server and synced across all four devices, with a warning on conflicting edits (C2).
- Login-protected (basic access control).
- Installable on iPhone home screen with a touch toolbar.
- "Export everything" button (JSON + markdown). This is the v1 safety net, since scheduled snapshots aren't v1.

**Not in v1 (backlog, roughly in order of likely want):** ~~scheduled backups~~ (done: nightly to GitHub, docs/backup.md), search, ~~collapse/expand~~ (done: the arrow or ⌘;), bold/italic, ~~links~~ (done: paste a URL over text), offline editing, per-node merge (C3), custom domain, Pi/self-host adapter.


## Milestones at a glance

```
M0 Editor prototype ──────┐
                          ├──► M2 Week page (local) ──► M3 Server + sync ──► M4 Installable PWA ──► M5 v1 polish ──► v1
M1 Hosting/auth spike ────┘                                ▲
   (can run alongside M0)  └── decides A + storage medium ─┘
```

| | Milestone | Ends with | Size |
|---|---|---|---|
| M0 | Editor prototype | ✅ **Done (2026-12-02, tag `m0-approved`):** ProseMirror is a go | L |
| M1 | Hosting & auth spike | ✅ **Done (2026-12-03, tag `m1-done`):** Cloudflare Worker + D1 with in-app password sign-in (Access fails in installed iOS apps); Dropbox dropped | S |
| M2 | Week page + storage contract | ✅ **Done (2026-12-04, tag `m2-done`):** week page, navigation, save loop, conflicts, rollover, export, shortcut list, day shortcuts, cursor always placed; 118 unit + 103 browser tests | M |
| M3 | Server + sync | ✅ **Done (tag `m3-done`):** deployed on Cloudflare (Worker + D1, password sign-in); local drafts, saves on close, refresh on focus, conflict banner + log; 118 unit + 20 server + 113 browser tests | M |
| M4 | Installable PWA | ✅ **Done (tag `m4-done`):** installable (manifest, notebook icon, service worker for the app's files, "Update" prompt); desktop: no top bar, status/?/menu in a dock at the bottom right; phones: toolbar bar at the top; poll for changes while visible; phone checks passed | S–M |
| M5 | v1 polish & dogfood | v1 | S |

Sizes are relative. M0 is deliberately the biggest because the editor is where most of the real work and risk is.


## M0 — Editor prototype

**Detailed in prototype.md.** Summary: three hard-coded day editors with seed data; cursor movement, structure editing, whole-bullet copy/paste, editor ↔ JSON mapping, mobile toolbar; test scripts T1–T16.

**Setup work that carries forward:**
- `git init`; Vite project.
- Module layout (below).
- Vitest wired up.
- The bullet JSON schema from B (`id, kind, text, created, updated, completed, children`) written down as the canonical format, with a `schemaVersion` field on the week doc so future changes can be migrated.

**Exit:** T1–T16 pass, or their failures are understood and acceptable. The three conventions are settled. You can read and modify the editor code (T15).

**If no-go:** fall back to D1 (one editable field per bullet, block selection). The data mapping and tests from P3 still carry over.


## M1 — Hosting & auth spike (parallel with M0)

**Why now:** the #2 risk in prototype.md is that logging in from an installed iPhone app is flaky. If the login flow is bad on the phone, that decides between Cloudflare and Dropbox, and it's cheap to find out early. It also settles the open storage-medium question from B3.

**Scope:** a hello-world installable app (manifest + trivial service worker + a page that reads and writes one JSON blob), deployed two ways:
- **A1:** Cloudflare Pages + Worker + D1, behind Cloudflare Access (email one-time code). Test on the `*.pages.dev` / `*.workers.dev` URL.
- **A3-Dropbox:** the same static page, reading and writing `/Apps/notepad/test.json` with Dropbox OAuth (PKCE). Verify that a long-lived refresh token works in the browser, and that a conditional write fails as expected when the file has changed underneath it.

**Test, on each:**
- Install to the iPhone home screen. Open it from the home screen daily for ~5 days: how often are you asked to log in, does login stay inside the app or bounce to Safari, does it work cold after the phone restarts?
- Open it on the work laptop (network policy, blocked domains).
- Write from the phone and read from the laptop, and vice versa.

**Exit — decide:**
1. **A:** Cloudflare or Dropbox. Default to Cloudflare unless login inside the installed app is clearly worse there.
2. **Storage medium (B3):** D1 rows (Cloudflare) or JSON files in a Dropbox app folder.
3. **Domain** (open question 5): it doesn't change the design, but an installed app is tied to its exact web address, and so is the Dropbox login's registered redirect address. Changing the domain later means reinstalling on the phone and updating the redirect address. So choose before M4: either commit to the free `*.pages.dev` URL or buy a domain then.

Tailscale/Pi (A2) isn't spiked. The storage interface keeps it available later.


## M2 — Week page + storage contract

**Changed 2026-12-03:** real use starts after M3, so M2's exit is correctness and tests rather than a week of real use. **No browser-storage backend:** a journal isn't useful without sync, so we go straight to the server in M3. The only browser storage worth building is M3's crash-safety drafts. From here on, everything in `src/` is kept code: tests with every change, and the stored format is permanent (versioned, with migrations).

**Goal:** the real week page and save loop, written against a storage interface and proven correct with an in-memory backend, so M3 only has to add the server.

**Scope:**
- **Dates (`week/dates.js`):**
  - "Today" via `Intl` in the configured time zone (`timeZone` in journal.config.json).
  - Monday-start ISO weeks (`2026-W49`).
  - The days in a week, and previous/next week.
  - Which days to show: the current week shows today down to Monday; past weeks show all seven; any day with content is always shown.
- **Week page:**
  - Days newest-first, one editor per day (from M0).
  - Today's header marked.
  - Opens on the current week.
- **Navigation:**
  - Previous/next/"this week" buttons.
  - Shortcuts (cmd-[ / cmd-], plus a jump-to-today key).
  - The week id in the URL hash, so reload and back/forward work.
  - No navigating past the current week.
- **Rollover:** if the app is open across midnight, the new day appears on the next focus or visibility change, never mid-typing.
- **Storage interface (`storage/`):**
  - `getWeek(id) → { doc, version }`
  - `putWeek(id, doc, baseVersion) → { version } | { conflict, doc, version }`
  - `listWeeks()`
  - **A shared contract test suite** that every backend must pass. M2 runs it against an in-memory backend; M3's server backend must pass the same suite.
- **Save loop (`sync/saver.js`):**
  - Saves about 1.5 s after typing stops, on blur, on tab switch (`visibilitychange`/`pagehide`), and on week navigation.
  - Never two saves in flight for one week.
  - Edits made during a save aren't lost.
  - Conflicts are surfaced, not swallowed.
  - A saved/saving/error indicator.
  - Unit-tested with fake timers and a fake backend.
- **Export everything:** one JSON file (all weeks) plus one markdown file. A round-trip test checks that export → import reproduces the same data.
- **Prototype cleanup:**
  - Fixtures and localStorage saving go.
  - The debug panel and `window.journal` test hooks appear only with `?debug` or in tests.
  - The two convention toggles are settled on their current defaults and removed.

**Dev mode until M3:** the app runs on the in-memory backend, seeded with sample data. Nothing persists across reloads, by design.

**Exit:**
- All of these green: date unit tests (DST, year boundaries, week-53 years), the storage contract suite (in-memory), saver unit tests, export round-trip, and browser tests for navigation, hash routing, rollover (with a faked clock) and the save indicator.
- The M0 cursor and editing tests still pass.

**Risks retired:** the full week page (layout, focus across seven editors, rollover), time zone and week math, and save-loop correctness.

**As built (2026-12-03):**
- **Code:** `src/app.js` (controller), `src/sync/saver.js`, `src/storage/memory.js`, `src/week/format.js`, `src/export/export.js`, `src/dev/` (sample data, test hooks).
- **Export:** two downloads (all weeks as JSON; all weeks as one Markdown file) rather than one Markdown file per week.
- **Shortcuts:** ⌘[ / ⌘] / ⌘. (this week).
- **Refused navigation:** while edits can't be saved (offline or conflict), navigating away is refused and the status indicator nudges.
- **Tests:**
  - Unit: dates, storage contract (memory), saver, export round-trip, editor.
  - Browser (Chromium + WebKit + touch): `e2e/week.spec.js` alongside the M0 suites.


## M3 — Server + sync

**Goal:** the same app on every desktop, synced, behind login.

**Scope (if Cloudflare):**
- `server/`: a Hono app.
  - Routes: `GET /api/weeks/:id`, `PUT /api/weeks/:id` (body: doc + baseVersion, returns 409 with the current doc if the version is stale), `GET /api/weeks` (list, needed by export).
  - Storage: a D1 table `weeks(id TEXT PRIMARY KEY, doc TEXT, version INTEGER, updated_at TEXT)`.
  - Version check: a conditional `UPDATE … WHERE version = ?`.
- Deploy with Wrangler (Cloudflare's command-line tool) as a Worker with static assets.
- **Auth, from M1:** in-app password sign-in. Port the spike's `cf/src/auth.js` (in git at tag `m1-done`): PBKDF2 hash as a Worker secret, `sessions` table keyed by token hash, a 1-year session cookie that page scripts can't read and other sites can't send, rate-limited logins, sign out everywhere. **Not** Cloudflare Access.
- A `storage/http.js` adapter implementing the M2 interface. **It must pass the M2 contract suite** (run against `wrangler dev` with local D1).

**Scope (if Dropbox):** no server. A `storage/dropbox.js` adapter: one file per week (`/weeks/2026-W49.json`); the version is Dropbox's revision id; writes only succeed if the file is still at that revision; a write conflict maps to `conflict`. Login via Dropbox OAuth (PKCE), with tokens in IndexedDB.

**Client sync (both paths):**
- **Local draft for crash safety:** write unsaved changes to IndexedDB *before* each network save. On startup, replay any draft newer than the server copy. This retires the "iOS kills the app before the save" risk.
- **Save on `pagehide` as well**, using `fetch(…, {keepalive: true})`.
- **Refresh on focus, done safely:** re-fetch the visible week when the window regains focus or the page becomes visible. Replace a day editor's contents **only if that day changed** on the server, and **never touch the editor holding the caret** while it has unsaved local changes; that case becomes a conflict instead. This retires the "update arrives under the cursor" risk.
- **Conflict banner:** "This week was changed on another device." Choices: [Load theirs] [Keep mine]. *Keep mine* overwrites, with a copy of theirs saved to a local conflict log so nothing is ever silently destroyed.
- Offline and errors: if a save fails, keep the draft, show "Not saved — retrying", and retry with backoff. (This isn't offline support, just not losing work during a blip.)

**Exit:** a week of real use across home laptop, home PC, work laptop and phone (**real use starts here**). Deliberately cause a conflict (edit the same week in two tabs) and confirm the banner appears and nothing is lost.

**Risks retired:** remote updates under the cursor, data loss on save failure, and the conflict experience.


## M4 — Installable PWA

**Goal:** daily use on the phone from the home screen.

**Scope:**
- Manifest (name, icons, `display: standalone`, theme color) and iOS meta tags and icons.
- **Service worker: caches only the app's own files (HTML, JS, CSS); data always comes from the network.** New versions use a "new version available — tap to reload" prompt, never a silent swap mid-edit.
- Standalone-mode layout: safe areas (the notch and home indicator), `viewport-fit=cover`, and the toolbar pinned above the keyboard using the `visualViewport` API.
- Touch: bigger checkbox hit areas; final toolbar set (indent, outdent, toggle task, complete, move up/down, undo); week navigation buttons sized for thumbs. Swiping between weeks is optional and probably later.
- **Re-run prototype T14 in installed mode**, plus: app switch while typing → return (nothing lost, caret restored), force-quit → reopen (draft replayed), airplane mode → type → reconnect (it retries and saves).

**Exit:** a week of real phone use alongside the desktops.

**Risks retired:** quirks of the installed iPhone app, and data loss when iOS kills the app (verified end to end).


## M5 — v1 polish & dogfood

**Scope:** a bug list from M2–M4 dogfooding, plus:
- A shortcut help overlay (`?`).
- Loading and empty states; offline and error messaging.
- Final save-status indicator design.
- Check that "Export everything" works against the real backend; do one export and keep it.
- A short `README.md` covering deploy, local development and the data format.

**Exit / v1 definition of done:**
- Two weeks of daily use across all four devices with no data loss and no bugs that make you avoid the app.
- Every item in "What v1 is" is present.


## Cross-cutting

**Module layout** (established in M0, filled in over time):
```
src/
  editor/     schema.js, keymap.js, commands/, plugins/ (ids, checkbox, clipboard, cross-editor nav), serialize.js
  week/       dates.js, page.js, nav.js
  sync/       saver.js (debounce/triggers), drafts.js (IndexedDB), conflicts.js
  storage/    interface.js, indexeddb.js, http.js | dropbox.js
  ui/         toolbar.js, status.js, banner.js, help.js
  export/     markdown.js, exportAll.js
server/       (Cloudflare path only) Hono app, D1 schema/migrations
tests/
```

**Testing:**
- Vitest for pure logic: serialization, commands on documents, dates, the sync state machine, the storage adapters (against a fake).
- Manual scripts for anything involving the cursor or the device.
- Playwright (browser automation) for a smoke suite only if regressions start creeping in. Not planned for v1.

**Safety net through v1:**
- Local drafts (M3) and the export button (M2).
- Platform history: D1 has point-in-time restore (Time Travel; check the retention period on the free plan), and Dropbox keeps file versions (30 days). Either is enough until real snapshots exist.

**Data format discipline:** the week doc carries `schemaVersion: 1`. Any later change (adding marks, collapsed state) comes with a small migration function, plus a test using a saved real export.


## Post-v1 backlog (with notes)

| Item | Notes |
|---|---|
| Scheduled backups | Cloudflare: a nightly scheduled Worker → markdown + JSON to a private GitHub repo. Dropbox: largely covered by version history; add a nightly export if wanted. |
| Search | Fetch all weeks in the browser (a few MB) and search in memory; cache in IndexedDB. A server-side full-text index only if that's slow. |
| Collapse/expand | `collapsed` attribute on bullets; deep trees make this likely the first ask. |
| Bold/italic/links | Add marks to the schema plus a sanitizer; cmd-K for links; pasted URLs become links. No data migration needed (text is already stored as an HTML-subset string). |
| Offline editing | Service worker + the existing draft queue; sync on reconnect; conflicts already handled. |
| Per-node merge (C3) | Only if the conflict banner shows up often in practice. |
| Pi / self-host adapter | A file-system storage adapter + Node entry for Hono; Tailscale for access. |
