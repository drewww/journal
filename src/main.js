// Entry point.
//
// Until the server exists (M3) the app runs on an in-memory store seeded with
// sample data: nothing persists across reloads, by design.
//
// ?debug shows the debug panel; tests set window.__NOTEPAD_TEST__ and may
// provide window.__NOTEPAD_SEED__ = { [weekId]: weekDoc }. Both expose
// window.notepad (hooks for the console and the browser tests).

import './ui/errors.js';
import './styles.css';
import { createApp } from './app.js';
import { createMemoryStore } from './storage/memory.js';
import { createToolbar } from './ui/toolbar.js';
import { sampleWeeks, perfWeeks } from './dev/sample.js';
import { todayPT } from './week/dates.js';
import { installTestHooks } from './dev/hooks.js';
import { createShortcutsDialog } from './ui/shortcuts.js';
import { trackTopbar } from './ui/insets.js';

const params = new URLSearchParams(location.search);
const debugMode = params.has('debug') || !!window.__NOTEPAD_TEST__;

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
};

let app = null;
let debug = null;
const scrollInsetTop = trackTopbar(document.querySelector('.topbar'));

function boot(seed) {
  app?.destroy();
  app = createApp({
    store: createMemoryStore({ seed }),
    els,
    scrollInsetTop,
    onSelect: (info) => debug?.showSelection(info),
    onPage: (page) => debug?.showJSON(page.snapshot()),
  });
  return app.start();
}

if (debugMode) {
  const { createDebugPanel } = await import('./ui/debug.js');
  debug = createDebugPanel({
    getJSON: () => app.page?.snapshot(),
    onReset: () => boot(sampleWeeks(todayPT())),
    onPerf: () => boot(perfWeeks(todayPT())),
  });
  document.body.append(debug.el);
  $('debug-toggle').hidden = false;
  $('debug-toggle').addEventListener('click', () => debug.toggle());
  if (params.has('debug')) debug.toggle();
  installTestHooks(() => app);
}

const shortcuts = createShortcutsDialog();
$('shortcuts-toggle').addEventListener('click', shortcuts.toggle);
$('shortcuts-link').addEventListener('click', shortcuts.toggle);

await boot(window.__NOTEPAD_SEED__ ?? sampleWeeks(todayPT()));

// Touch toolbar in the top bar on touch devices (or ?toolbar to force it).
if (matchMedia('(pointer: coarse)').matches || params.has('toolbar')) {
  document.body.classList.add('has-toolbar');
  const toolbar = createToolbar({ getView: () => app.page?.activeView(), addToday: () => app.addToToday() });
  document.querySelector('.topbar').insertBefore(toolbar, $('status'));
}
