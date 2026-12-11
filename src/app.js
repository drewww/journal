// The app: which week is open, loading/saving it, navigating between weeks,
// noticing when the date rolls over, and showing save status and conflicts.
//
//   store   storage backend (storage/interface.js)
//   els     DOM elements (see index.html)
//   now     () => Date; injectable so tests can move the clock
//   pollMs  how often to check the server for changes while the app is visible

import { createWeekPage } from './week/page.js';
import { createSaver } from './sync/saver.js';
import { emptyWeek } from './week/format.js';
import { todayDate, weekIdOf, shiftWeek, compareWeeks, isWeekId, formatWeekRange, mondayOf } from './week/dates.js';
import { exportAll } from './export/export.js';
import { createMemoryDrafts, sameDoc } from './sync/drafts.js';
import { validateWeek } from './week/format.js';
import { findBullets, addToTop, removeBullets } from './week/move.js';
import { createCalendar } from './ui/calendar.js';
import { createWeekStrip } from './ui/weekstrip.js';
import { createSearch } from './ui/search.js';
import { createSearchIndex } from './search/search.js';
import { el, cleanupList } from './ui/dom.js';
import { createPeopleDirectory, shortName } from './people/directory.js';
import { createPersonView } from './ui/person.js';
import { setPeopleSource, refreshMentions } from './editor/mentions.js';
import { schema } from './editor/schema.js';

const STATUS_TEXT = {
  loading: 'Loading…',
  saved: 'Saved',
  dirty: 'Editing',
  saving: 'Saving…',
  error: 'Not saved — retrying',
  conflict: 'Conflict',
  'load-error': "Couldn't load",
};

/**
 * @param drafts  local copies of unsaved edits (sync/drafts.js); memory by default
 */
export function createApp({ store, els, now = () => new Date(), scrollInsets, drafts = createMemoryDrafts(), pollMs = 30_000 }) {
  let today = todayDate(now());
  let weekId = null;
  let page = null;
  let saver = null;
  let token = 0; // increments per open(); stale loads are discarded
  let pendingTarget = null;
  const cleanups = cleanupList();
  const { listen } = cleanups;

  // People, for mentions (people/directory.js, editor/mentions.js).
  const people = createPeopleDirectory({ store });
  const loadPeople = () => people.load().catch((err) => console.warn('[journal] people not loaded', err));
  cleanups.add(people.onChange(() => page?.days.forEach((d) => refreshMentions(d.view))));

  const currentWeek = () => weekIdOf(today);
  const isCurrent = () => weekId === currentWeek();
  // The future is one week deep: next week can be opened (to see what's been
  // pushed there, and pull it back), nothing beyond.
  const nextWeek = () => shiftWeek(currentWeek(), 1);
  const isOpenable = (id) => compareWeeks(id, nextWeek()) <= 0;

  /** The week the URL asks for; no hash (or anything invalid, or past next week) = this week. */
  function weekFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    return isWeekId(h) && isOpenable(h) ? h : currentWeek();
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
      el('span', null, 'This week was changed on another device.'),
      button('Load theirs', () => {
        saver.takeTheirs(version);
        mount(doc ?? emptyWeek(weekId), version);
        focusTop();
      }),
      button('Keep mine', () => saver.keepMine(version)),
    );
  }

  // -------------------------------------------------------------------------
  // local drafts: unsaved edits are also kept on this device (crash safety)

  let draftTimer = null;
  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(writeDraft, 300);
  }
  function writeDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    if (!page || !saver?.unsaved) return;
    drafts.put(weekId, { doc: page.snapshot(), baseVersion: saver.version, at: new Date().toISOString() }).catch(() => {});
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
    clearTimeout(draftTimer);
    const t0 = performance.now();
    const id = weekId;
    page = createWeekPage(els.root, {
      doc, today, scrollInsets,
      // Touch: swipe right / drag up, and keep holding (week/gestures.js).
      onSend: (view, where) => (where === 'next' ? pushToNextWeek() : bringToToday()),
      onChange: () => {
        saver.changed();
        scheduleDraft();
      },
    });
    saver = createSaver({
      store, weekId: id, version, snapshot: () => page.snapshot(), onConflict,
      onStatus: (status, detail) => {
        showStatus(status, detail);
        // Everything is on the server now: the local draft is no longer needed.
        if (status === 'saved' && !saver?.unsaved) drafts.delete(id).catch(() => {});
      },
    });
    showStatus('saved');
    console.log(`[journal] mounted ${page.days.length} days in ${(performance.now() - t0).toFixed(1)} ms`);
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

  /**
   * Phones: opening the app, or coming back to it, lands at the top of the
   * page with the caret in a blank task there (an existing blank one is
   * reused), ready to type. Not on week changes: that would pop up the
   * keyboard every time you look at another week.
   */
  let startedTask = null; // { page, id } of the blank task readyToType() added
  function readyToType() {
    if (!page || !touch() || document.querySelector('dialog[open]')) return;
    const id = page.startTask();
    if (id) startedTask = { page, id };
    window.scrollTo(0, 0);
  }

  /** Leaving the app: take the blank task back out if nothing was typed in it. */
  function dropStartedTask() {
    if (startedTask?.page === page) page.dropIfBlank(startedTask.id);
    startedTask = null;
  }

  async function open(target) {
    // Leaving a person's page first (if it can't save, stay on it).
    if (personView?.isOpen && !(await personView.close({ quiet: true }))) return false;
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
    search?.hideView();
    renderNav();
    showStatus('loading');
    let res;
    try {
      res = await store.getWeek(target);
    } catch (err) {
      if (mine !== token) return false;
      showStatus('load-error', err);
      els.root.replaceChildren(el('span', null, "Couldn't load this week. "), button('Try again', () => open(target)));
      return false;
    }
    if (mine !== token) return false;
    const serverDoc = res.doc ?? emptyWeek(target);

    // Unsaved edits left on this device (the app was closed or killed before
    // they reached the server)? Restore them and save. If the server moved on
    // in the meantime, saving turns into the usual conflict choice.
    const draft = await drafts.get(target).catch(() => null);
    if (mine !== token) return false;
    if (draft && !sameDoc(draft.doc, serverDoc) && validateWeek(draft.doc, target).length === 0) {
      mount(draft.doc, draft.baseVersion);
      saver.changed();
      saver.flush();
    } else {
      if (draft) drafts.delete(target).catch(() => {});
      mount(serverDoc, res.version);
    }
    focusTop();
    return true;
  }

  /**
   * Coming back to the app: if another device saved this week since we
   * loaded it and we have no unsaved edits, bring the page up to date in
   * place (only changed days; the caret keeps its place). With unsaved edits
   * we leave the page alone: saving them will surface the conflict.
   */
  let refreshing = false;
  async function refresh() {
    if (refreshing || !page || !saver || saver.unsaved || saver.status !== 'saved' || personView?.isOpen) return;
    refreshing = true;
    try {
      const id = weekId;
      const res = await store.getWeek(id).catch(() => null);
      if (!res || id !== weekId || saver.unsaved || res.version <= saver.version) return;
      const doc = res.doc ?? emptyWeek(id);
      if (page.applyRemote(doc)) saver.takeTheirs(res.version);
      else mount(doc, res.version); // different set of days: rebuild the page
    } finally {
      refreshing = false;
    }
  }

  // -------------------------------------------------------------------------
  // navigation: URL hash (no hash = this week), buttons, shortcuts

  function setHash(id, { replace = false } = {}) {
    const url = id === currentWeek() ? location.pathname + location.search : `#${id}`;
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  }

  async function navigate(target) {
    if (target === weekId || !isOpenable(target)) return;
    pendingTarget = target;
    setHash(target);
    await open(target);
    pendingTarget = null;
  }

  function renderNav() {
    els.weekLabel.textContent = formatWeekRange(weekId);
    els.next.disabled = weekId === nextWeek();
    els.thisWeek.hidden = isCurrent();
    document.title = isCurrent() ? 'Journal' : `Journal · ${formatWeekRange(weekId)}`;
  }

  listen(window, 'popstate', () => {
    const person = personFromHash();
    if (person) return void showPerson(person.id, { push: false });
    if (decodeURIComponent(location.hash).startsWith('#@') && people.loaded) setHash(weekId, { replace: true }); // nobody by that name
    const target = weekFromHash();
    if (personView?.isOpen) return void (target === weekId ? closePerson() : open(target));
    if (target !== weekId && target !== pendingTarget) open(target);
  });
  listen(els.prev, 'click', () => navigate(shiftWeek(weekId, -1)));
  listen(els.next, 'click', () => navigate(shiftWeek(weekId, 1)));
  listen(els.thisWeek, 'click', () => navigate(currentWeek()));

  // The calendar: ⌘J or the week label (ui/calendar.js).
  const calendarState = () => ({ today, weekId, isOpenable });
  const calendar = createCalendar({ panel: els.calendar, invoker: els.weekLabel, store, state: calendarState, navigate });
  cleanups.add(() => calendar.destroy());
  // On phones the dates open the week strip instead (ui/weekstrip.js).
  // (?strip tries it with a mouse.)
  const strip = (touch() || new URLSearchParams(location.search).has('strip')) && createWeekStrip({
    store,
    state: calendarState,
    // The open week straight from the page (no waiting), others from the store.
    getDoc: (id) => (id === weekId && page ? page.snapshot() : store.getWeek(id).then((r) => r.doc)),
    navigate,
  });
  if (strip) {
    els.weekLabel.removeAttribute('popovertarget');
    els.weekLabel.title = '';
    listen(els.weekLabel, 'click', () => strip.open());
    cleanups.add(() => {
      strip.destroy();
      els.weekLabel.setAttribute('popovertarget', els.calendar.id);
    });
  }
  // Search: ⌘K (ui/search.js). Desktop only. The open week is searched as
  // it is on the page, unsaved edits included.
  const searchIndex = createSearchIndex({ store, liveDoc: () => (page ? page.snapshot() : null) });
  const search = touch() || !els.search ? null : createSearch({
    palette: els.search,
    view: els.searchView,
    index: searchIndex,
    today: () => today,
    goTo: goToMatch,
    backToWeek: () => page?.activeView()?.focus(),
    // People who match well come first; "@…" lists only people (just "@": those mentioned lately).
    people: {
      find: (query) => {
        const q = query.trim();
        if (!q.startsWith('@')) return people.best(q, mentionDates(), 3);
        return q.length > 1 ? people.best(q.slice(1), mentionDates(), 8) : people.match('', mentionDates(), 8);
      },
      open: (id) => showPerson(id),
    },
  });
  if (search) cleanups.add(() => search.destroy());

  /**
   * The latest date each person is mentioned on, for ordering the @ list:
   * the open week, plus every week search has loaded (on a laptop, once
   * search has been used). id → 'YYYY-MM-DD'.
   */
  function mentionDates() {
    const dates = new Map();
    const saw = (id, date) => { if ((dates.get(id) ?? '') < date) dates.set(id, date); };
    for (const e of searchIndex.entries()) for (const id of e.people) saw(id, e.date);
    for (const day of page?.days ?? []) {
      day.view.state.doc.descendants((node) => {
        const m = node.isText && schema.marks.mention.isInSet(node.marks);
        if (m) saw(m.attrs.person, day.date);
      });
    }
    return dates;
  }
  setPeopleSource({
    get loaded() { return people.loaded; },
    get: (id) => people.get(id),
    match: (query) => people.match(query, mentionDates()),
    add: (name) => people.add(name),
    shortName,
    open: (id) => showPerson(id),
  });
  cleanups.add(() => setPeopleSource(null));

  // -------------------------------------------------------------------------
  // a person's page (ui/person.js): a mention clicked, or chosen in ⌘K

  const personView = els.personView && createPersonView({
    view: els.personView, store, index: searchIndex, people, scrollInsets,
    goTo: async (match) => {
      await afterPerson();
      await goToMatch(match);
    },
    onStatus: (status) => showStatus(status),
    onClosed: () => afterPerson(),
  });
  if (personView) cleanups.add(() => personView.destroy());

  const slug = (name) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  /** The person the URL names (#@ella-martinez), or null. */
  function personFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h.startsWith('@')) return null;
    return people.match('', new Map(), Infinity).find((p) => slug(p.name) === h.slice(1)) ?? null;
  }

  /** Open someone's page, saving the open week first (if it can't save, stay). */
  async function showPerson(id, { push = true } = {}) {
    const person = people.get(id);
    if (!personView || !person) return;
    search?.hideView();
    if (!personView.isOpen && !(await leave())) return notify('Not saved yet: try again in a moment');
    if (push && decodeURIComponent(location.hash) !== `#@${slug(person.name)}`) history.pushState(null, '', `#@${slug(person.name)}`);
    await personView.show(person.id);
  }

  /** Back from a person's page to the week (opened again: edits there may have changed it). */
  async function closePerson() {
    if (await personView.close({ quiet: true })) await afterPerson();
  }
  async function afterPerson() {
    setHash(weekId, { replace: true });
    const target = weekId;
    weekId = null; // open it afresh, with whatever the person page saved
    await open(target);
  }

  /** Open a search match's week, then show the bullet there. */
  async function goToMatch({ week, id }) {
    if (week !== weekId) await navigate(week);
    if (week === weekId && page && !page.reveal(id)) focusTop(); // gone since (moved or deleted)
  }

  // Week/day shortcuts (listed in ui/shortcuts.js). Matched on e.code so
  // modifiers can't change the key (Shift turns '[' into '{').
  //   ⌘[ / ⌘]   previous / next week      ⌘.  this week      ⌘J  the calendar
  //   ⌘K        search
  //   ⌘⌥↑ / ⌘⌥↓ day above (newer) / below (older)
  // (⌘⇧[ / ⌘⇧] would be nicer for days, but browsers reserve them for tabs.)
  //   ⌘⇧← / ⌘⇧→ bring the bullet to the top of today / push it to next week
  //             (in the editor these replace "select to the start/end of the line")
  listen(document, 'keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const send = { ArrowLeft: bringToToday, ArrowRight: pushToNextWeek }[e.code];
    if (send && e.shiftKey && !e.altKey && !e.target.closest?.('input, textarea')) {
      e.preventDefault();
      e.stopPropagation();
      send();
      return;
    }
    if (e.shiftKey) return;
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
      calendar.close();
      navigate(currentWeek());
    } else if (e.code === 'KeyJ') {
      e.preventDefault();
      e.stopPropagation();
      calendar.toggle();
    } else if (e.code === 'KeyK' && search) {
      e.preventDefault();
      e.stopPropagation();
      calendar.close();
      search.open();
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
    if (compareWeeks(target, currentWeek()) > 0) return; // day by day stops at today (› opens next week)
    await navigate(target);
    if (weekId === target) page.focusDay(dir < 0 ? 0 : page.days.length - 1);
  }

  // -------------------------------------------------------------------------
  // Moving bullets to another day: ⌘⇧← bring to today, ⌘⇧→ push to next week
  // (or on a phone, a swipe or drag and keep holding)

  let noticeTimer = null;
  function notify(message, ms = 2500) {
    els.notice.textContent = message;
    els.notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { els.notice.hidden = true; }, ms);
  }

  let moving = false;
  const bringToToday = () => moveTo(today, 'today');
  const pushToNextWeek = () => moveTo(mondayOf(nextWeek()), 'next week');

  /**
   * Move the selected bullets (or the one with the caret) to the top of
   * `date`. On this page, the page does it all. In another week: add them to
   * that week on the server first, then take them out of the open week (which
   * saves as usual). If anything fails in between you get a copy in both
   * weeks, never a lost bullet. The caret stays where it was.
   */
  async function moveTo(date, label) {
    const view = page?.activeView();
    if (!view || moving || personView?.isOpen) return; // (on a person's page: from the week page only)
    const target = weekIdOf(date);
    if (target === weekId) {
      if (page.moveToTopOf(view, date) === 'moved') notify(`Moved to ${label}`);
      return;
    }
    const ids = page.selectedIds(view);
    if (!ids.length) return;
    moving = true;
    try {
      await sendAway(ids, date, target, label);
    } finally {
      moving = false;
    }
  }

  async function sendAway(ids, date, target, label) {
    const fromWeek = weekId;
    const nodes = findBullets(page.snapshot(), ids);
    // Off the side of the page, toward the week they're going to; they come
    // back if the move fails.
    const slide = page.slideOut(ids, compareWeeks(target, fromWeek));
    try {
      let res = await store.getWeek(target);
      const draft = await drafts.get(target).catch(() => null);
      if (draft && !sameDoc(draft.doc, res.doc ?? emptyWeek(target))) {
        slide.clear();
        return notify('Not moved: that week has unsaved changes on this device. Open it first.');
      }
      await updateStoredWeek(target, res, (doc) => addToTop(doc, date, nodes));
    } catch (err) {
      console.warn('[journal] move to', date, err);
      slide.clear();
      return notify(navigator.onLine === false ? 'Not moved: offline' : 'Not moved — try again');
    }
    if (weekId === fromWeek && page) await slide.finished;
    if (weekId === fromWeek && page) page.removeBullets(ids);
    else await removeFromStoredWeek(fromWeek, ids); // you left the week meanwhile
    slide.clear();
    notify(nodes.length > 1 ? `Moved ${nodes.length} to ${label}` : `Moved to ${label}`);
  }

  async function removeFromStoredWeek(id, ids) {
    try {
      const res = await store.getWeek(id);
      if (res.doc) await updateStoredWeek(id, res, (doc) => removeBullets(doc, ids));
    } catch (err) {
      console.warn('[journal] move: the original stays in', id, err);
    }
  }

  /**
   * Save `change(doc)` to a week that isn't open, starting from `res` (what
   * getWeek gave). If someone else saved it meanwhile, apply the change to
   * theirs instead; give up after three tries.
   */
  async function updateStoredWeek(id, res, change) {
    for (let tries = 1; ; tries++) {
      const put = await store.putWeek(id, change(res.doc ?? emptyWeek(id)), res.version);
      if (put.ok) return;
      if (tries === 3) throw new Error('that week keeps changing');
      res = put;
    }
  }

  // -------------------------------------------------------------------------
  // saving at the right moments, and the midnight rollover

  // Leaving: keep the draft and push the save out, with keepalive so it can
  // finish even if the page is being closed or the app backgrounded.
  const goingAway = () => {
    dropStartedTask();
    writeDraft();
    saver?.flush({ keepalive: true });
    personView?.flush({ keepalive: true });
  };
  const comingBack = async () => {
    // The week never loaded (e.g. opened offline): try again.
    if (weekId && els.status.dataset.status === 'load-error') return void open(weekId);
    loadPeople();
    await checkRollover();
    await refresh();
  };
  listen(window, 'online', comingBack);
  listen(window, 'blur', () => {
    dropStartedTask();
    saver?.flush();
  });
  listen(window, 'pagehide', goingAway);
  listen(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') goingAway();
    // After the refresh: a blank task is an edit, and refresh() stands aside for edits.
    else comingBack().then(readyToType);
  });
  listen(window, 'focus', comingBack);

  // Poll while the app is on screen, so a device left open (a phone on the
  // desk) picks up edits made elsewhere without a focus change, and never
  // drifts far out of date. refresh() is a no-op with unsaved edits.
  // Paused while hidden: no background requests, and visibility already
  // refreshes on the way back.
  let pollTimer = null;
  const syncPolling = () => {
    clearInterval(pollTimer);
    pollTimer = document.visibilityState === 'visible' ? setInterval(refresh, pollMs) : null;
  };
  syncPolling();
  listen(document, 'visibilitychange', syncPolling);
  cleanups.add(() => clearInterval(pollTimer));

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
    if (el?.closest?.('.ProseMirror, input, textarea, select, [contenteditable="true"], dialog[open], .calendar, .search, .search-view, .person-view')) return;
    const view = personView?.isOpen ? personView.activeView() : page?.activeView();
    if (!view) return;
    if (e.key.length !== 1) e.preventDefault(); // e.g. Tab shouldn't also move focus to the next button
    view.focus();
    view.dispatch(view.state.tr.scrollIntoView());
  }, true);
  listen(window, 'beforeunload', (e) => {
    if (saver?.unsaved || personView?.unsaved) e.preventDefault(); // browser asks "leave site?"
  });

  /**
   * Called when the app comes back into view. If the date changed while it
   * was open, show the new day (or the new week) — never while typing, since
   * this only runs on focus/visibility.
   */
  async function checkRollover() {
    const t = todayDate(now());
    if (t === today) return;
    if (!isCurrent() && weekIdOf(t) !== weekId) {
      today = t; // viewing another week: just update which week counts as "this week"
      return renderNav();
    }
    // Was on "this week" (or on next week, which just became this week): save,
    // then reopen it (now with today's header), or move on to the new week if
    // we crossed Sunday night. If the save can't go through (offline/conflict),
    // change nothing; the next focus tries again.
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
    const stamp = todayDate(now());
    const [data, type, ext] = kind === 'json' ? [json, 'application/json', 'json'] : [markdown, 'text/markdown', 'md'];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = `journal-export-${stamp}.${ext}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  listen(els.exportJson, 'click', () => download('json'));
  listen(els.exportMd, 'click', () => download('md'));

  // -------------------------------------------------------------------------

  return {
    start: async () => {
      const peopleLoaded = loadPeople();
      const ok = await open(weekFromHash());
      if (!ok) return ok;
      // A person's page in the URL (#@ella-martinez): open it once people are here.
      if (decodeURIComponent(location.hash).startsWith('#@')) {
        await peopleLoaded;
        const person = personFromHash();
        if (person) {
          await showPerson(person.id, { push: false });
          return ok;
        }
        setHash(weekId, { replace: true }); // nobody by that name: just the week
      }
      readyToType();
      return ok;
    },
    get page() { return page; },
    get saver() { return saver; },
    /** The editor the caret is in: a card on a person's page, or the week page's. */
    activeView: () => (personView?.isOpen ? personView.activeView() : page?.activeView()),
    get personOpen() { return !!personView?.isOpen; },
    showPerson,
    store,
    notify,
    destroy() {
      token++;
      clearTimeout(draftTimer);
      saver?.dispose();
      page?.destroy();
      cleanups.runAll();
    },
  };
}

function button(label, onClick) {
  const b = el('button', null, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
