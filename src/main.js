// Entry point.
//
// Where the data lives:
//   - the deployed app, and `npm run dev:server`: the Journal Worker (/api),
//     behind the sign-in screen
//   - `npm run dev`: an in-memory store with sample data. Nothing persists;
//     a "dev" badge says so
//   - tests: an in-memory store seeded via window.__JOURNAL_SEED__
//
// Tests set window.__JOURNAL_TEST__, and ?debug does the same by hand: both
// expose window.journal (hooks for the browser tests and the console).

import { mark, startupTimes, describeStartup } from './perf.js';
import './ui/errors.js';
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces/opsz.css';
import './styles.css';
import { createApp } from './app.js';
import { createMemoryStore } from './storage/memory.js';
import { createToolbar } from './ui/toolbar.js';
import { sampleWeeks, samplePeople } from './dev/sample.js';
import { todayDate } from './week/dates.js';
import { installTestHooks } from './dev/hooks.js';
import { createShortcutsDialog } from './ui/shortcuts.js';
import { trackDock } from './ui/insets.js';
import { createHttpStore, signOut } from './storage/http.js';
import { createSignIn } from './ui/signin.js';
import { createDrafts, createMemoryDrafts } from './sync/drafts.js';
import { watchForUpdates } from './ui/update.js';
import { setUpBackupMenu } from './ui/backup.js';
import { followTimeOfDay, setUpThemeMenu } from './ui/theme.js';

mark('script');
const params = new URLSearchParams(location.search);
const debugMode = params.has('debug') || !!window.__JOURNAL_TEST__;

// Light by day, dark in the evening and at night, or as chosen in the menu
// (ui/theme.js).
const theme = followTimeOfDay({ pinned: params.get('theme') });
const useServer = !window.__JOURNAL_SEED__ && (import.meta.env.PROD || import.meta.env.VITE_BACKEND === 'server');

const $ = (id) => document.getElementById(id);
const els = {
  root: $('week'),
  status: $('status'),
  banner: $('conflict'),
  weekLabel: $('week-label'),
  calendar: $('calendar'),
  search: $('search'),
  searchView: $('search-view'),
  personView: $('person-view'),
  prev: $('prev-week'),
  next: $('next-week'),
  thisWeek: $('this-week'),
  exportJson: $('export-json'),
  exportMd: $('export-md'),
  notice: $('notice'),
};

let app = null;
const scrollInsets = trackDock(document.querySelector('.dock'));

const signin = useServer ? createSignIn() : null;

/** A store for this session: the server, or memory seeded with `seed`. */
function makeStore(seed) {
  // People: the tests' (window.__JOURNAL_PEOPLE__), or made-up ones in dev mode.
  const people = window.__JOURNAL_PEOPLE__ ?? (window.__JOURNAL_SEED__ ? [] : samplePeople());
  if (!useServer) return createMemoryStore({ seed, people });
  return createHttpStore({
    // Signed out mid-session (expired, or "sign out everywhere" elsewhere):
    // show the sign-in screen over the page. Edits stay in the editor and the
    // saver keeps retrying; once signed back in, save right away.
    // Also how a signed-out start lands here: there's no separate sign-in
    // check before loading (that would cost a round trip on every start).
    onUnauthorized: () => {
      if (signin.visible) return;
      const loaded = !!app?.page;
      signin.show(loaded ? 'You were signed out. Sign in to keep saving.' : '').then(() => {
        if (loaded) app.saver?.flush();
        else app?.start(); // the first load was refused: load again, now signed in
      });
    },
  });
}

// Drafts persist on the device only when the data does (on the server).
const drafts = useServer ? createDrafts() : createMemoryDrafts();

function boot(seed) {
  app?.destroy();
  app = createApp({
    store: makeStore(seed),
    drafts,
    els,
    scrollInsets,
    pollMs: window.__JOURNAL_POLL_MS__, // tests shorten it
  });
  return app.start();
}

if (debugMode) installTestHooks(() => app);

// The menu (☰) closes once an item is chosen, on a click outside, and on
// Escape (handled here too: Safari doesn't always close popovers on Escape).
const menu = $('menu');
// (Not the Colors row: it stays open to show the change.)
menu.addEventListener('click', (e) => {
  if (e.target.closest('button') && !e.target.closest('#theme-choice')) menu.hidePopover();
});
setUpThemeMenu($('theme-choice'), theme);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.matches(':popover-open')) menu.hidePopover();
});

// Touch devices (or ?toolbar to force it): see the toolbar, below.
const touch = matchMedia('(pointer: coarse)').matches || params.has('toolbar');
const shortcuts = createShortcutsDialog({ touch });
if (touch) $('shortcuts-link').textContent = 'Gestures & shortcuts';
$('shortcuts-toggle').addEventListener('click', shortcuts.toggle);
$('shortcuts-link').addEventListener('click', shortcuts.toggle);

if (useServer) {
  // No sign-in check up front: loading the week is the check (a 401 brings
  // up the sign-in screen, see makeStore). Offline, the week fails to load
  // and retries when we're back.
  $('account').hidden = false;
  setUpBackupMenu({ button: $('backup-now'), line: $('backup-status'), menu, notify: (m, ms) => app?.notify(m, ms) });
  $('sign-out').addEventListener('click', async () => {
    await app?.saver?.flush();
    await signOut();
    location.reload();
  });
  $('sign-out-all').addEventListener('click', async () => {
    if (!confirm('Sign out on every device, including this one?')) return;
    await app?.saver?.flush();
    await signOut({ everywhere: true });
    location.reload();
  });
} else if (!window.__JOURNAL_SEED__) {
  $('dev-badge').hidden = false; // `npm run dev`: sample data, nothing saved
}

await boot(window.__JOURNAL_SEED__ ?? (useServer ? undefined : sampleWeeks(todayDate())));
if (app?.page) {
  mark('shown');
  const line = describeStartup(startupTimes());
  $('startup-time').textContent = line;
  console.log(`[journal] ${line}`);
}

// The built app: keep its files on the device (public/sw.js), and offer
// "Update" when a newer version is deployed.
if (import.meta.env.PROD && !window.__JOURNAL_SEED__) {
  navigator.serviceWorker?.register('/sw.js').catch((err) => console.warn('[journal] service worker', err));
  watchForUpdates({ button: $('update'), beforeReload: () => app?.saver?.flush() });
}

// Touch devices (or ?toolbar to force it): the dock becomes a bar stuck to
// the top of the page, with the toolbar at its start.
if (touch) {
  document.body.classList.add('has-toolbar');
  const dock = document.querySelector('.dock');
  const toolbar = createToolbar({
    getView: () => app?.activeView(),
    getPage: () => (app?.personOpen ? null : app?.page), // moving between days: the week page only
  });
  dock.prepend(toolbar);
  document.body.prepend(dock);
  scrollInsets.update();
}
