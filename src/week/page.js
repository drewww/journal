// The week page: one editor per day, newest at the top, and everything that
// crosses between day editors (arrow keys at edges, the goal column).

import { Selection, TextSelection } from 'prosemirror-state';
import { createDayEditor, setSelection } from '../editor/editor.js';
import { docToTree, treeToDoc, replaceDocTr } from '../editor/convert.js';
import { getCtx, appendBullet, prependBullet } from '../editor/commands.js';
import { nowISO } from '../editor/ids.js';
import { dayFromJSON, dayToJSON, SCHEMA_VERSION } from './serialize.js';
import { formatDayHeader, daysToShow } from './dates.js';

/**
 * @param root      element to render into
 * @param doc       the stored week (week/format.js)
 * @param today     today's date (PT), which decides the days shown
 * @param onChange  () after every edit (the saver debounces)
 * @param onSelect  (info) after every transaction (debug panel)
 * @param scrollInsets  () => { top, bottom }: px hidden at the window's edges
 */
export function createWeekPage(root, { doc: week, today, onChange, onSelect, scrollInsets } = {}) {
  root.replaceChildren();
  const ctx = getCtx();
  const days = [];
  let active = null;

  // The horizontal position to aim for while moving vertically. Set on the
  // first ↑/↓ of a run and kept until any other key or a click, so moving
  // through a short bullet doesn't lose your column.
  let goalX = null;

  const nav = {
    keydown(view, event) {
      const vertical = (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (vertical) {
        if (goalX == null) goalX = caretX(view);
      } else if (!['Shift', 'Meta', 'Control', 'Alt'].includes(event.key)) {
        goalX = null;
      }
      return false;
    },
    pointer() {
      goalX = null;
      return false;
    },
    exit(view, dir) {
      const i = days.findIndex((d) => d.view === view);
      const j = dir === 'up' || dir === 'left' ? i - 1 : i + 1;
      if (j < 0 || j >= days.length) return false;
      enter(days[j].view, dir);
      return true;
    },
  };

  function enter(target, dir) {
    target.focus();
    const { doc } = target.state;
    if (dir === 'left') return setSelection(target, Selection.atEnd(doc));
    if (dir === 'right') return setSelection(target, Selection.atStart(doc));

    // Coming from below → last line; from above → first line. Land at goalX.
    const edge = dir === 'up' ? Selection.atEnd(doc) : Selection.atStart(doc);
    setSelection(target, edge); // also scrolls it into view
    if (goalX == null) return;
    const line = target.coordsAtPos(edge.head);
    const hit = target.posAtCoords({ left: goalX, top: (line.top + line.bottom) / 2 });
    if (!hit) return;
    const $pos = target.state.doc.resolve(hit.pos);
    const sel = $pos.parent.isTextblock ? TextSelection.create(target.state.doc, hit.pos) : Selection.near($pos);
    setSelection(target, sel);
  }

  const withContent = Object.keys(week.days).filter((d) => week.days[d].length);
  for (const date of daysToShow(week.week, today, withContent)) {
    const section = document.createElement('section');
    section.className = 'day';
    // Tap the header to start a new task at the top of that day.
    const header = document.createElement('h2');
    header.className = 'day-header';
    header.title = 'New task at the top of this day';
    const label = document.createElement('span');
    label.className = 'day-label';
    label.textContent = formatDayHeader(date);
    const plus = document.createElement('span');
    plus.className = 'day-add';
    plus.textContent = '+';
    plus.setAttribute('aria-hidden', 'true');
    header.append(label, plus);
    if (date === today) header.dataset.today = '';
    const body = document.createElement('div');
    body.className = 'day-body';
    // The blank space under a day: tap it to start a new bullet there.
    const tail = document.createElement('div');
    tail.className = 'day-tail';
    section.append(header, body, tail);
    root.append(section);

    const day = { date, saved: week.days[date] ?? [], view: null, header };
    header.addEventListener('click', () => addToDay(day, 'top'));
    tail.addEventListener('click', () => addToDay(day, 'bottom'));
    day.view = createDayEditor({
      place: body,
      tree: dayFromJSON(day.saved, ctx),
      nav,
      scrollInsets,
      onChange: (view, tr) => {
        if (tr.docChanged && !tr.getMeta('remote')) onChange?.();
        onSelect?.(info());
      },
      onFocus: (view) => {
        active = view;
        onSelect?.(info());
      },
    });
    days.push(day);
  }
  active = days[0]?.view ?? null;

  /** The week as stored. Empty days are left out. */
  function snapshot() {
    const now = nowISO();
    const out = { schemaVersion: SCHEMA_VERSION, week: week.week, days: {} };
    for (const day of days) {
      day.saved = dayToJSON(docToTree(day.view.state.doc), day.saved, now);
      if (day.saved.length) out.days[day.date] = day.saved;
    }
    return out;
  }

  function info() {
    const day = days.find((d) => d.view === active);
    return day ? { date: day.date, view: day.view } : null;
  }

  /** New task at the top or bottom of a day (reusing a blank one there), focused. */
  function addToDay(day, where) {
    goalX = null;
    day.view.focus();
    (where === 'top' ? prependBullet : appendBullet)(day.view.state, day.view.dispatch);
  }

  // Touch: double-tap a bullet to put the caret at the start of its text.
  // (Replaces iOS's double-tap word selection inside bullets; long-press
  // still selects.) The first tap is left to the browser as usual.
  let lastTap = null;
  let touchStart = null;
  root.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    touchStart = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  root.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    const start = touchStart;
    touchStart = null;
    const day = days.find((d) => d.view.dom.contains(e.target));
    const isTap = start && Math.hypot(t.clientX - start.x, t.clientY - start.y) < 10;
    if (!day || !isTap || e.target.closest('.marker')) {
      lastTap = null;
      return;
    }
    const now = performance.now();
    const tap = { time: now, x: t.clientX, y: t.clientY, view: day.view };
    const double = lastTap && lastTap.view === day.view && now - lastTap.time < 350
      && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 30;
    lastTap = double ? null : tap;
    if (!double) return;

    const hit = day.view.posAtCoords({ left: t.clientX, top: t.clientY });
    if (!hit) return;
    const $pos = day.view.state.doc.resolve(hit.pos);
    if (!$pos.parent.isTextblock) return;
    if (e.cancelable) e.preventDefault();
    goalX = null;
    day.view.focus();
    day.view.dispatch(day.view.state.tr.setSelection(TextSelection.create(day.view.state.doc, $pos.start())));
  }, { passive: false });

  /**
   * Bring the page up to a newer version from the server, day by day: only
   * days whose content changed are touched, and the caret keeps its place
   * (positions are mapped through the change). Returns false if the set of
   * days shown would change — the caller should remount instead.
   */
  function applyRemote(doc) {
    const withContent = Object.keys(doc.days).filter((d) => doc.days[d].length);
    const shown = daysToShow(doc.week, today, withContent);
    if (shown.join() !== days.map((d) => d.date).join()) return false;
    for (const day of days) {
      const nodes = doc.days[day.date] ?? [];
      if (JSON.stringify(nodes) === JSON.stringify(day.saved)) continue;
      day.saved = nodes;
      const tr = replaceDocTr(day.view.state, treeToDoc(dayFromJSON(nodes, getCtx())));
      if (tr) day.view.dispatch(tr.setMeta('remote', true).setMeta('addToHistory', false));
    }
    return true;
  }

  /** Index of the day holding the caret (or last focused), top = 0. */
  function activeDayIndex() {
    const i = days.findIndex((d) => d.view === active);
    return i < 0 ? 0 : i;
  }

  /** Put the caret at the start of a day's first bullet and bring the day into view. */
  function focusDay(i) {
    const day = days[Math.max(0, Math.min(days.length - 1, i))];
    if (!day) return;
    goalX = null;
    day.view.focus({ preventScroll: true });
    day.view.dispatch(day.view.state.tr.setSelection(Selection.atStart(day.view.state.doc)));
    day.header.scrollIntoView({ block: 'nearest' });
  }

  return {
    days,
    weekId: week.week,
    activeView: () => active,
    snapshot,
    focusDay,
    activeDayIndex,
    applyRemote,
    addToTop: () => days[0] && addToDay(days[0], 'top'),
    destroy() {
      for (const d of days) d.view.destroy();
      root.replaceChildren();
    },
  };
}

function caretX(view) {
  try {
    return view.coordsAtPos(view.state.selection.head).left;
  } catch {
    return null;
  }
}
