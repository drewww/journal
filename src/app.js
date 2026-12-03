// The app: which week is open, loading/saving it, navigating between weeks,
// noticing when the date rolls over, and showing save status and conflicts.
//
//   store   storage backend (storage/interface.js)
//   els     DOM elements (see index.html)
//   now     () => Date; injectable so tests can move the clock

import { createWeekPage } from './week/page.js';
import { createSaver } from './sync/saver.js';
import { emptyWeek } from './week/format.js';
import { todayPT, weekIdOf, shiftWeek, compareWeeks, isWeekId, formatWeekRange } from './week/dates.js';
import { exportAll } from './export/export.js';

const STATUS_TEXT = {
  loading: 'Loading…',
  saved: 'Saved',
  dirty: 'Editing',
  saving: 'Saving…',
  error: 'Not saved — retrying',
  conflict: 'Conflict',
  'load-error': "Couldn't load",
};

export function createApp({ store, els, now = () => new Date(), onPage = () => {}, onSelect, scrollInsetTop }) {
  let today = todayPT(now());
  let weekId = null;
  let page = null;
  let saver = null;
  let token = 0; // increments per open(); stale loads are discarded
  let pendingTarget = null;
  const cleanups = [];

  const currentWeek = () => weekIdOf(today);
  const isCurrent = () => weekId === currentWeek();

  /** The week the URL asks for; no hash (or anything invalid/future) = this week. */
  function weekFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    return isWeekId(h) && compareWeeks(h, currentWeek()) <= 0 ? h : currentWeek();
  }

  // -------------------------------------------------------------------------
  // status + conflict banner

  function showStatus(status, detail) {
    els.status.textContent = STATUS_TEXT[status] ?? status;
    els.status.dataset.status = status;
    els.status.title = detail?.message ?? '';
    if (status !== 'conflict') els.banner.hidden = true;
  }

  function onConflict({ doc, version }) {
    els.banner.hidden = false;
    els.banner.replaceChildren(
      text('This week was changed on another device.'),
      button('Load theirs', () => {
        saver.takeTheirs(version);
        mount(doc ?? emptyWeek(weekId), version);
        focusTop();
      }),
      button('Keep mine', () => saver.keepMine(version)),
    );
  }

  // -------------------------------------------------------------------------
  // opening weeks

  /** Flush the open week. False if it can't be left without losing edits. */
  async function leave() {
    if (!saver) return true;
    const status = await saver.flush();
    return status === 'saved';
  }

  function mount(doc, version) {
    saver?.dispose();
    page?.destroy();
    const t0 = performance.now();
    page = createWeekPage(els.root, { doc, today, onChange: () => saver.changed(), onSelect, scrollInsetTop });
    saver = createSaver({ store, weekId, version, snapshot: () => page.snapshot(), onStatus: showStatus, onConflict });
    showStatus('saved');
    console.log(`[notepad] mounted ${page.days.length} days in ${(performance.now() - t0).toFixed(1)} ms`);
    onPage(page);
  }

  const touch = () => matchMedia('(pointer: coarse)').matches;

  /**
   * Put the cursor at the start of the top day and show the top of the page.
   * Every way of opening a week ends here, so typing always lands somewhere
   * visible. (Not on touch screens: focusing would pop up the keyboard every
   * time you look at another week.)
   */
  function focusTop() {
    if (!page || touch()) return;
    page.focusDay(0);
    window.scrollTo(0, 0);
  }

  async function open(target, { focus = true } = {}) {
    const mine = ++token;
    if (weekId && !(await leave())) {
      // Unsaved edits that can't be saved right now (offline or conflict):
      // stay put rather than lose them, and put the URL back.
      pendingTarget = null;
      setHash(weekId, { replace: true });
      els.status.classList.add('nudge');
      setTimeout(() => els.status.classList.remove('nudge'), 600);
      return false;
    }
    if (mine !== token) return false;
    weekId = target;
    renderNav();
    showStatus('loading');
    let res;
    try {
      res = await store.getWeek(target);
    } catch (err) {
      if (mine !== token) return false;
      showStatus('load-error', err);
      els.root.replaceChildren(text("Couldn't load this week. "), button('Try again', () => open(target)));
      return false;
    }
    if (mine !== token) return false;
    mount(res.doc ?? emptyWeek(target), res.version);
    if (focus) focusTop();
    return true;
  }

  // -------------------------------------------------------------------------
  // navigation: URL hash (no hash = this week), buttons, shortcuts

  function setHash(id, { replace = false } = {}) {
    const url = id === currentWeek() ? location.pathname + location.search : `#${id}`;
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  }

  async function navigate(target) {
    if (target === weekId || compareWeeks(target, currentWeek()) > 0) return;
    pendingTarget = target;
    setHash(target);
    await open(target);
    pendingTarget = null;
  }

  function renderNav() {
    els.weekLabel.textContent = formatWeekRange(weekId);
    els.next.disabled = isCurrent();
    els.thisWeek.hidden = isCurrent();
    document.title = isCurrent() ? 'Notepad' : `Notepad · ${formatWeekRange(weekId)}`;
  }

  listen(window, 'popstate', () => {
    const target = weekFromHash();
    if (target !== weekId && target !== pendingTarget) open(target);
  });
  listen(els.prev, 'click', () => navigate(shiftWeek(weekId, -1)));
  listen(els.next, 'click', () => navigate(shiftWeek(weekId, 1)));
  listen(els.thisWeek, 'click', () => navigate(currentWeek()));
  // Week/day shortcuts (listed in ui/shortcuts.js). Matched on e.code so
  // modifiers can't change the key (Shift turns '[' into '{').
  //   ⌘[ / ⌘]   previous / next week      ⌘.  this week
  //   ⌘⌥↑ / ⌘⌥↓ day above (newer) / below (older)
  // (⌘⇧[ / ⌘⇧] would be nicer for days, but browsers reserve them for tabs.)
  listen(document, 'keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey) return;
    if (e.altKey) {
      const day = { ArrowUp: 1, ArrowDown: -1 }[e.code];
      if (day) {
        e.preventDefault();
        e.stopPropagation(); // don't let the editor also treat it as an arrow key
        stepDay(day);
      }
      return;
    }
    const week = { BracketLeft: -1, BracketRight: 1 }[e.code];
    if (week) {
      e.preventDefault();
      navigate(shiftWeek(weekId, week));
    } else if (e.code === 'Period') {
      e.preventDefault();
      navigate(currentWeek());
    }
  }, true);

  /**
   * ⌘⌥↓ (dir -1): the previous, older day — the one below. ⌘⌥↑ (dir 1): the
   * next, newer day — the one above. Crosses into the adjacent week at the edges.
   */
  async function stepDay(dir) {
    if (!page) return;
    const i = page.activeDayIndex() - dir; // newest is at the top (index 0)
    if (i >= 0 && i < page.days.length) return page.focusDay(i);
    const target = shiftWeek(weekId, dir);
    if (compareWeeks(target, currentWeek()) > 0) return; // no future weeks
    await navigate(target);
    if (weekId === target) page.focusDay(dir < 0 ? 0 : page.days.length - 1);
  }

  // -------------------------------------------------------------------------
  // saving at the right moments, and the midnight rollover

  listen(window, 'blur', () => saver?.flush());
  listen(window, 'pagehide', () => saver?.flush());
  listen(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') saver?.flush();
    else checkRollover();
  });
  listen(window, 'focus', () => checkRollover());

  // Safety net: if focus has ended up outside the editors (on a button, the
  // page margin, the week label…) and you start typing, send the keystroke to
  // the day editor you were last in, at its last cursor position, and scroll
  // there. Characters land in the editor; keys like Enter or Tab just bring
  // focus back (they're handled before the editor could see them).
  const EDITING_KEYS = new Set(['Enter', 'Backspace', 'Delete', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  listen(document, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.key.length !== 1 && !EDITING_KEYS.has(e.key)) return;
    const el = document.activeElement;
    if (el?.closest?.('.ProseMirror, input, textarea, select, [contenteditable="true"], dialog[open]')) return;
    const view = page?.activeView();
    if (!view) return;
    if (e.key.length !== 1) e.preventDefault(); // e.g. Tab shouldn't also move focus to the next button
    view.focus();
    view.dispatch(view.state.tr.scrollIntoView());
  }, true);
  listen(window, 'beforeunload', (e) => {
    if (saver?.unsaved) e.preventDefault(); // browser asks "leave site?"
  });

  /**
   * Called when the app comes back into view. If the date changed while it
   * was open, show the new day (or the new week) — never while typing, since
   * this only runs on focus/visibility.
   */
  async function checkRollover() {
    const t = todayPT(now());
    if (t === today) return;
    if (!isCurrent()) {
      today = t; // viewing an older week: just update which week counts as "this week"
      return renderNav();
    }
    // Was on "this week": save, then reopen it (now with today's header), or
    // move on to the new week if we crossed Sunday night. If the save can't go
    // through (offline/conflict), change nothing; the next focus tries again.
    if (saver && (await saver.flush()) !== 'saved') return;
    const stayOnHashWeek = !!location.hash;
    today = t;
    saver?.dispose();
    saver = null;
    const target = stayOnHashWeek ? weekId : currentWeek();
    weekId = null; // force a fresh open even if it's the same week
    await open(target);
  }

  // -------------------------------------------------------------------------
  // export

  async function download(kind) {
    await saver?.flush();
    const { json, markdown } = await exportAll(store);
    const stamp = todayPT(now());
    const [data, type, ext] = kind === 'json' ? [json, 'application/json', 'json'] : [markdown, 'text/markdown', 'md'];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = `notepad-export-${stamp}.${ext}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  listen(els.exportJson, 'click', () => download('json'));
  listen(els.exportMd, 'click', () => download('md'));

  // -------------------------------------------------------------------------

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  }

  return {
    start: () => open(weekFromHash(), { focus: true }),
    get page() { return page; },
    get saver() { return saver; },
    get weekId() { return weekId; },
    get today() { return today; },
    store,
    navigate,
    stepDay,
    checkRollover,
    /** "+": a new task at the top of today, switching to this week if needed. */
    async addToToday() {
      if (!isCurrent()) await navigate(currentWeek());
      if (isCurrent()) page?.addToTop();
    },
    destroy() {
      token++;
      saver?.dispose();
      page?.destroy();
      cleanups.forEach((fn) => fn());
    },
  };
}

function text(s) {
  const span = document.createElement('span');
  span.textContent = s;
  return span;
}

function button(label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}
