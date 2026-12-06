// Color scheme by time of day: the light "day" scheme, a dark "dusk" for the
// evening, and a dimmer "night" for late (the palettes are in styles.css).
// Sets data-theme on <html> and switches on its own as the hours pass.
//
// The menu's "Colors" row picks Auto (by the clock) or one scheme for good;
// the choice is kept on this device (localStorage).
//
// index.html sets the first one before anything paints (no flash of light
// at night); keep its hours and storage key in step with this file
// (tests/theme.test.js checks).
//
// ?theme=day|dusk|night pins one for this visit, to look at it.

/** The hour (local time) each scheme starts. */
export const THEME_HOURS = { day: 7, dusk: 18, night: 21 };
export const THEMES = Object.keys(THEME_HOURS);
export const STORAGE_KEY = 'journal-theme';

/** The saved choice: 'auto' or a scheme. */
export function savedChoice(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(STORAGE_KEY);
    return THEMES.includes(v) ? v : 'auto';
  } catch { return 'auto'; } // storage blocked
}

/** The scheme for a moment. */
export function themeAt(date) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= THEME_HOURS.night || h < THEME_HOURS.day) return 'night';
  if (h >= THEME_HOURS.dusk) return 'dusk';
  return 'day';
}

/** When the scheme next changes after `date`. */
export function nextChange(date) {
  const starts = THEMES.map((name) => {
    const t = new Date(date);
    t.setHours(THEME_HOURS[name], 0, 0, 0);
    if (t <= date) t.setDate(t.getDate() + 1);
    return t;
  });
  return new Date(Math.min(...starts));
}

/**
 * Keep <html data-theme> (and the browser's theme-color) right: the chosen
 * scheme, or the clock's when the choice is 'auto'.
 * `pinned` (from ?theme=) wins over the choice, without saving.
 * Returns { theme, choice, choose(choice), stop }.
 */
export function followTimeOfDay({ now = () => new Date(), pinned = null, storage = globalThis.localStorage } = {}) {
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!THEMES.includes(pinned)) pinned = null;
  let choice = savedChoice(storage);
  let timer = null;

  function apply() {
    const fixed = pinned ?? (choice === 'auto' ? null : choice);
    const theme = fixed ?? themeAt(now());
    if (root.dataset.theme !== theme) root.dataset.theme = theme;
    // The window chrome (title bar, phone status bar) matches the paper.
    meta?.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim() || '#f8faf8');
    return fixed;
  }

  function schedule() {
    clearTimeout(timer);
    if (apply()) return; // a fixed scheme: nothing to wait for
    // Timers stall while the device sleeps; coming back re-checks (below).
    const t = now();
    timer = setTimeout(schedule, nextChange(t) - t + 1000);
  }

  const onVisible = () => { if (document.visibilityState === 'visible') schedule(); };
  document.addEventListener('visibilitychange', onVisible);
  schedule();

  return {
    get theme() { return root.dataset.theme; },
    get choice() { return choice; },
    choose(next) {
      choice = THEMES.includes(next) ? next : 'auto';
      pinned = null; // choosing overrides a ?theme= look
      try {
        if (choice === 'auto') storage?.removeItem(STORAGE_KEY);
        else storage?.setItem(STORAGE_KEY, choice);
      } catch { /* storage blocked: it lasts this visit */ }
      schedule();
    },
    stop() {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}

/**
 * The menu's "Colors" row: one button per choice (data-theme-choice), the
 * current one marked aria-checked.
 */
export function setUpThemeMenu(row, follow) {
  const buttons = [...row.querySelectorAll('[data-theme-choice]')];
  const mark = () => {
    for (const b of buttons) b.setAttribute('aria-checked', String(b.dataset.themeChoice === follow.choice));
  };
  row.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-choice]');
    if (!b) return;
    follow.choose(b.dataset.themeChoice);
    mark();
  });
  mark();
}
