// The week page: one editor per day, newest at the top, and everything that
// crosses between day editors (arrow keys at edges, the goal column).

import { Selection, TextSelection } from 'prosemirror-state';
import { createDayEditor, setSelection } from '../editor/editor.js';
import { docToTree, posForCursor } from '../editor/convert.js';
import { getCtx, appendBullet } from '../editor/commands.js';
import { nowISO } from '../editor/ids.js';
import { dayFromJSON, dayToJSON, sortedDates, SCHEMA_VERSION } from './serialize.js';
import { formatDayHeader, todayPT } from './dates.js';

/**
 * @param root      element to render into
 * @param week      stored week JSON
 * @param onChange  (weekJSON) — debounced after edits
 * @param onSelect  (info) — after every transaction (debug panel)
 */
export function createWeekPage(root, week, { onChange, onSelect } = {}) {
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

  const today = todayPT();
  for (const date of sortedDates(week)) {
    const section = document.createElement('section');
    section.className = 'day';
    const header = document.createElement('h2');
    header.className = 'day-header';
    header.textContent = formatDayHeader(date);
    if (date === today) header.dataset.today = '';
    const body = document.createElement('div');
    body.className = 'day-body';
    // The blank space under a day: tap it to start a new bullet there.
    const tail = document.createElement('div');
    tail.className = 'day-tail';
    section.append(header, body, tail);
    root.append(section);

    const day = { date, saved: week.days[date], view: null };
    tail.addEventListener('click', () => addToDay(day));
    day.view = createDayEditor({
      place: body,
      tree: dayFromJSON(week.days[date], ctx),
      nav,
      onChange: (view, tr) => {
        if (tr.docChanged) scheduleSave();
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

  let timer = null;
  function scheduleSave() {
    clearTimeout(timer);
    timer = setTimeout(() => onChange?.(snapshot()), 300);
  }

  function snapshot() {
    const now = nowISO();
    const out = { schemaVersion: SCHEMA_VERSION, week: week.week, days: {} };
    for (const day of days) {
      day.saved = dayToJSON(docToTree(day.view.state.doc), day.saved, now);
      out.days[day.date] = day.saved;
    }
    return out;
  }

  function info() {
    const day = days.find((d) => d.view === active);
    return day ? { date: day.date, view: day.view } : null;
  }

  /** New bullet at the end of a day (or its trailing blank one), focused. */
  function addToDay(day) {
    goalX = null;
    day.view.focus();
    appendBullet(day.view.state, day.view.dispatch);
  }

  /** Caret at the end of today's first bullet, without scrolling the page. */
  function focusToday() {
    const first = days[0]?.view;
    if (!first) return;
    first.focus({ preventScroll: true });
    const { doc } = first.state;
    const pos = posForCursor(doc, { id: doc.firstChild.firstChild.attrs.id, offset: Infinity });
    first.dispatch(first.state.tr.setSelection(TextSelection.create(doc, pos)));
    root.closest('.scroller')?.scrollTo(0, 0);
  }

  return {
    days,
    activeView: () => active,
    snapshot,
    focusToday,
    addToToday: () => days[0] && addToDay(days[0]),
    destroy() {
      clearTimeout(timer);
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
