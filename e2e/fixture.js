// Shared fixture and helpers for the browser tests.

export const LONG = 'Thinking out loud: ' + 'the main thing I want is that it opens to this week and stays out of the way. '.repeat(5).trim();

/** Stored-node helper: "[ ] text" → open, "[x] text" → done. */
let n = 0;
export function b(label, children = []) {
  let kind = 'note';
  let text = label;
  if (label.startsWith('[ ] ')) { kind = 'open'; text = label.slice(4); }
  if (label.startsWith('[x] ')) { kind = 'done'; text = label.slice(4); }
  const t = '2026-12-01T00:00:00.000Z';
  return { id: `e${++n}`, kind, text, created: t, updated: t, completed: kind === 'done' ? t : null, children };
}

export const WEEK = {
  schemaVersion: 1,
  week: '2026-W49',
  days: {
    '2026-12-02': [
      b('[ ] The quick brown fox jumps over the lazy dog again and again'),
      b('[ ] short'),
      b('[ ] Pack my box with five dozen liquor jugs, then pack another box'),
      b(LONG),
      b('level0', [b('level1', [b('level2', [b('level3', [b('level4', [b('level5 is the last bullet of the day')])])])])]),
    ],
    '2026-12-01': [],
    '2026-11-30': [b('[ ] first of Monday'), b('second of Monday')],
  },
};

// Tests run as if it's Wednesday 2026-12-02, 10:00 Pacific, in week 2026-W49.
export const NOW = '2026-12-02T18:00:00Z';

/**
 * Load the app with a fixed clock, seeded weeks (default: just WEEK) and
 * people (default: none).
 * The clock is fixed, not frozen: timers still run.
 */
export async function seed(page, { weeks = { '2026-W49': WEEK }, people = [], now = NOW, url = '/' } = {}) {
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(({ w, p }) => {
    window.__JOURNAL_TEST__ = true;
    window.__JOURNAL_SEED__ = w;
    window.__JOURNAL_PEOPLE__ = p;
  }, { w: weeks, p: people });
  await page.goto(url);
  await page.waitForFunction(() => window.journal?.page);
}

// Native caret moves reach ProseMirror via the async selectionchange event,
// so let a couple of frames pass before reading.
export const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
export const cursor = async (page) => { await settle(page); return page.evaluate(() => window.journal.cursor()); };
// Headless WebKit on this macOS version delivers mouse clicks at the wrong
// coordinates (even on a blank page), so there we dispatch the events on the
// element instead. Chromium uses real mouse clicks.
export async function click(locator, browserName) {
  if (browserName !== 'webkit') return locator.click();
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    await locator.dispatchEvent(type, { bubbles: true, cancelable: true });
  }
}
export const outline = (page, day) => page.evaluate((d) => window.journal.outline(d), day);
export const place = (page, day, prefix, offset) =>
  page.evaluate(([d, p, o]) => window.journal.place(d, p, o), [day, prefix, offset]);


/** A person as the store lists them. */
export function person(id, name, extra = {}) {
  const t = '2026-11-01T00:00:00.000Z';
  return { id, name, createdAt: t, updatedAt: t, mergedInto: null, ...extra };
}
