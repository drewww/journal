// The calendar panel (docs/thinking/calendar.md): click the week label or press ⌘J.
// Months as rows, weeks as tiles (layout in week/calendar.js). Hovering a
// tile shows its days, and the line at the bottom reads out the day under
// the pointer ("Wed, Dec 23 · 3 weeks from now"). Click a tile, or use the
// arrows and Enter, to open that week.
//
//   panel     the popover element (#calendar)
//   invoker   the week label button (it toggles the panel)
//   store     for listWeeks(): which weeks have writing
//   state     () => ({ today, weekId, isOpenable(id) })
//   navigate  (weekId) => opens the week

import { calendarRows, describeDay, describeWeek } from '../week/calendar.js';
import { weekIdOf, compareWeeks, weekday } from '../week/dates.js';

export function createCalendar({ panel, invoker, store, state, navigate }) {
  const scroller = el('div', 'cal-scroll');
  const readout = el('p', 'cal-readout');
  readout.setAttribute('aria-live', 'polite');
  panel.replaceChildren(scroller, readout);

  let saved = null; // Set of week ids that have been saved (null until loaded)
  let earliest = null;
  let selected = null; // the week the keyboard is on
  let returnTo = null; // focus before opening, given back on close without navigating
  const cleanups = [];
  const listen = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };

  const isOpen = () => panel.matches(':popover-open');
  const tiles = () => [...scroller.querySelectorAll('.cal-week')];
  const tileFor = (id) => scroller.querySelector(`[data-week="${id}"]`);

  // -------------------------------------------------------------------------
  // drawing

  function render() {
    const { today, weekId, isOpenable } = state();
    const current = weekIdOf(today);
    const rows = calendarRows({ today, earliest });
    const frag = document.createDocumentFragment();
    let year = null;
    for (const row of rows) {
      if (row.year !== year) {
        year = row.year;
        frag.append(el('div', 'cal-year', String(year)));
      }
      const r = el('div', 'cal-row');
      r.dataset.month = row.month;
      if (Number(row.month.slice(5)) % 2) r.dataset.odd = '';
      const weeks = el('div', 'cal-weeks');
      for (const t of row.weeks) weeks.append(drawTile(t, { today, current, weekId, isOpenable }));
      r.append(el('span', 'cal-month', row.label), weeks);
      frag.append(r);
    }
    scroller.replaceChildren(frag);
    select(selected && tileFor(selected) ? selected : weekId, { focus: false });
  }

  function drawTile(t, { today, current, weekId, isOpenable }) {
    const b = el('button', 'cal-week');
    b.type = 'button';
    b.tabIndex = -1;
    b.dataset.week = t.id;
    b.setAttribute('aria-label', describeWeek(t.id, today));
    if (t.id === current) b.dataset.this = '';
    if (t.id === weekId) b.dataset.open = '';
    if (saved?.has(t.id)) b.dataset.content = '';
    if (!isOpenable(t.id)) b.setAttribute('aria-disabled', 'true');
    else if (saved && earliest && compareWeeks(t.id, earliest) < 0) b.dataset.before = '';
    if (t.other) {
      b.style.setProperty('--other-from', `${(t.other[0] / 7) * 100}%`);
      b.style.setProperty('--other-to', `${(t.other[1] / 7) * 100}%`);
      b.style.setProperty('--split', `${(t.split / 7) * 100}%`);
      b.dataset.split = '';
      if (t.other[0] === 0) b.dataset.lead = '';
    }
    b.append(el('span', 'cal-label', String(Number(t.monday.slice(8)))));
    const days = el('span', 'cal-days');
    for (const d of t.days) {
      const s = el('span', null, String(Number(d.slice(8))));
      s.dataset.date = d;
      if (d.endsWith('-01')) s.dataset.first = '';
      if (d === today) s.dataset.today = '';
      days.append(s);
    }
    b.append(days);
    if (t.id === current) {
      const dot = el('span', 'cal-today');
      dot.style.setProperty('--day', weekday(today));
      b.append(dot);
    }
    return b;
  }

  // -------------------------------------------------------------------------
  // selection (keyboard) and the readout

  function select(id, { focus = true } = {}) {
    const next = tileFor(id);
    if (!next) return;
    for (const t of tiles()) t.tabIndex = -1;
    scroller.querySelector('[data-selected]')?.removeAttribute('data-selected');
    next.tabIndex = 0;
    next.dataset.selected = '';
    selected = id;
    showWeek(id);
    if (focus) {
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest' });
    }
  }

  const showWeek = (id) => { readout.textContent = describeWeek(id, state().today); };

  function hoverDay(tile, clientX) {
    const r = tile.getBoundingClientRect();
    const i = Math.max(0, Math.min(6, Math.floor(((clientX - r.left) / r.width) * 7)));
    const span = tile.querySelector('.cal-days').children[i];
    const prev = scroller.querySelector('.cal-days [data-hover]');
    if (prev !== span) {
      prev?.removeAttribute('data-hover');
      span.dataset.hover = '';
    }
    readout.textContent = describeDay(span.dataset.date, state().today);
  }

  listen(scroller, 'pointermove', (e) => {
    const t = e.target.closest?.('.cal-week');
    if (t) hoverDay(t, e.clientX);
    else unhover();
  });
  listen(scroller, 'pointerleave', unhover);
  function unhover() {
    scroller.querySelector('.cal-days [data-hover]')?.removeAttribute('data-hover');
    if (selected) showWeek(selected);
  }

  // -------------------------------------------------------------------------
  // choosing a week

  function choose(id) {
    const t = tileFor(id);
    if (!t || t.getAttribute('aria-disabled') === 'true') return;
    returnTo = null; // opening the week puts the cursor in it
    close();
    navigate(id);
  }

  listen(scroller, 'click', (e) => {
    const t = e.target.closest('.cal-week');
    if (t) choose(t.dataset.week);
  });

  listen(panel, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(); // Safari doesn't always close popovers on Escape
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (selected) choose(selected);
      return;
    }
    if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      select(weekIdOf(state().today));
      return;
    }
    const all = tiles();
    const i = all.findIndex((t) => t.dataset.week === selected);
    let target = null;
    if (e.key === 'ArrowLeft') target = all[i - 1];
    else if (e.key === 'ArrowRight') target = all[i + 1];
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') target = sameColumn(all[i], e.key === 'ArrowUp' ? -1 : 1);
    else return;
    e.preventDefault();
    if (target) select(target.dataset.week);
  });

  /** The tile in the row above / below that's nearest in position. */
  function sameColumn(tile, dir) {
    if (!tile) return null;
    let row = tile.closest('.cal-row');
    do row = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
    while (row && !row.classList.contains('cal-row'));
    if (!row) return null;
    const x = tile.getBoundingClientRect().left;
    let best = null;
    for (const t of row.querySelectorAll('.cal-week')) {
      if (!best || Math.abs(t.getBoundingClientRect().left - x) < Math.abs(best.getBoundingClientRect().left - x)) best = t;
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // opening and closing

  function place() {
    const anchor = invoker.closest('nav') ?? invoker;
    const r = anchor.getBoundingClientRect();
    panel.style.top = `${Math.round(r.bottom + 6)}px`;
    panel.style.left = `${Math.round(Math.max(8, r.left))}px`;
    panel.style.width = `${Math.round(r.width)}px`; // as wide as the week page
  }

  listen(panel, 'beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    returnTo = document.activeElement !== document.body ? document.activeElement : null;
    selected = null;
    justOpened = true;
    place();
    render();
    loadSaved();
  });
  // Focus goes in as soon as it's shown (not on the later 'toggle' event, so
  // keys pressed right after ⌘J already move around the calendar).
  let justOpened = false;
  function shown() {
    if (!justOpened) return;
    justOpened = false;
    centerOn(state().weekId);
    select(selected, { focus: true });
  }
  listen(panel, 'toggle', (e) => {
    if (e.newState === 'open') shown();
    else {
      scroller.querySelector('.cal-days [data-hover]')?.removeAttribute('data-hover');
      const back = returnTo;
      returnTo = null;
      if (back?.isConnected) back.focus({ preventScroll: true });
    }
  });
  listen(window, 'resize', () => { if (isOpen()) place(); });

  function centerOn(id) {
    const t = tileFor(id);
    if (!t) return;
    const row = t.closest('.cal-row');
    scroller.scrollTop = row.offsetTop - scroller.clientHeight / 2 + row.offsetHeight / 2;
  }

  /** Which weeks have writing: once per opening, then redraw if it changed. */
  async function loadSaved() {
    let list;
    try {
      list = await store.listWeeks();
    } catch {
      return; // offline: the tiles just don't show which weeks have writing
    }
    const ids = new Set(list.map((w) => w.id));
    const first = [...ids].sort()[0] ?? null;
    const same = saved && first === earliest && ids.size === saved.size && [...ids].every((id) => saved.has(id));
    saved = ids;
    earliest = first;
    if (same || !isOpen()) return;
    const top = scroller.scrollTop;
    const firstRow = scroller.querySelector('.cal-row')?.dataset.month;
    const hadFocus = panel.contains(document.activeElement);
    render();
    // Rows added above (writing older than a year): keep the view still.
    const anchorRow = firstRow && scroller.querySelector(`.cal-row[data-month="${firstRow}"]`);
    scroller.scrollTop = top + (anchorRow ? anchorRow.offsetTop - scroller.querySelector('.cal-row').offsetTop : 0);
    if (hadFocus) tileFor(selected)?.focus({ preventScroll: true });
  }

  function open() {
    if (isOpen()) return;
    panel.showPopover();
    shown();
  }
  function close() { if (isOpen()) panel.hidePopover(); }

  return {
    open,
    close,
    toggle: () => (isOpen() ? close() : open()),
    get isOpen() { return isOpen(); },
    destroy() {
      close();
      cleanups.forEach((fn) => fn());
    },
  };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
