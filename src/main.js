// Entry point.
//
// Where the data lives:
//   - the deployed app, and `npm run dev:server`: the Journal Worker (/api),
//     behind the sign-in screen
//   - `npm run dev`: an in-memory store with sample data. Nothing persists;
//     a "dev" badge says so
//   - tests: an in-memory store seeded via window.__JOURNAL_SEED__
//
// ?debug shows the debug panel; tests set window.__JOURNAL_TEST__. Both expose
// window.journal (hooks for the console and the browser tests).

import { mark, startupTimes, describeStartup } from './perf.js';
import './ui/errors.js';
import './styles.css';
import { createApp } from './app.js';
import { createMemoryStore } from './storage/memory.js';
import { createToolbar } from './ui/toolbar.js';
import { sampleWeeks, perfWeeks } from './dev/sample.js';
import { todayDate } from './week/dates.js';
import { installTestHooks } from './dev/hooks.js';
import { createShortcutsDialog } from './ui/shortcuts.js';
import { trackDock } from './ui/insets.js';
import { createHttpStore, signOut } from './storage/http.js';
import { createSignIn } from './ui/signin.js';
import { createDrafts, createMemoryDrafts } from './sync/drafts.js';
import { watchForUpdates } from './ui/update.js';
import { setUpBackupMenu } from './ui/backup.js';

mark('script');
const params = new URLSearchParams(location.search);
const debugMode = params.has('debug') || !!window.__JOURNAL_TEST__;
const useServer = !window.__JOURNAL_SEED__ && (import.meta.env.PROD || import.meta.env.VITE_BACKEND === 'server');

const $ = (id) => document.getElementById(id);
const els = {
  root: $('week'),
  status: $('status'),
  banner: $('conflict'),
  weekLabel: $('week-label'),
  prev: $('prev-week'),
  next: $('next-week'),
  thisWeek: $('this-week'),
  exportJson: $('export-json'),
  exportMd: $('export-md'),
  notice: $('notice'),
};

let app = null;
let debug = null;
const scrollInsets = trackDock(document.querySelector('.dock'));

const signin = useServer ? createSignIn() : null;

/** A store for this session: the server, or memory seeded with `seed`. */
function makeStore(seed) {
  if (!useServer) return createMemoryStore({ seed });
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
    onSelect: (info) => debug?.showSelection(info),
    onPage: (page) => debug?.showJSON(page.snapshot()),
  });
  return app.start();
}

if (debugMode) {
  const { createDebugPanel } = await import('./ui/debug.js');
  debug = createDebugPanel({
    getJSON: () => app?.page?.snapshot(),
    // Sample data only makes sense on the in-memory store.
    onReset: useServer ? null : () => boot(sampleWeeks(todayDate())),
    onPerf: useServer ? null : () => boot(perfWeeks(todayDate())),
  });
  document.body.append(debug.el);
  $('debug-toggle').hidden = false;
  $('debug-toggle').addEventListener('click', () => debug.toggle());
  if (params.has('debug')) debug.toggle();
  installTestHooks(() => app);
}

// The menu (☰) closes once an item is chosen, on a click outside, and on
// Escape (handled here too: Safari doesn't always close popovers on Escape).
const menu = $('menu');
menu.addEventListener('click', (e) => {
  if (e.target.closest('button')) menu.hidePopover();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.matches(':popover-open')) menu.hidePopover();
});

const shortcuts = createShortcutsDialog();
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
if (matchMedia('(pointer: coarse)').matches || params.has('toolbar')) {
  document.body.classList.add('has-toolbar');
  const dock = document.querySelector('.dock');
  const toolbar = createToolbar({
    getView: () => app.page?.activeView(),
    getPage: () => app.page,
    addToday: () => app.addToToday(),
    bringToToday: () => app.bringToToday(),
  });
  dock.prepend(toolbar);
  document.body.prepend(dock);
  scrollInsets.update();
}
