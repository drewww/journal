// The week page: one editor per day, newest at the top, and everything that
// crosses between day editors (arrow keys at edges, the goal column, moving
// bullets from one day to another).

import { Selection, TextSelection } from 'prosemirror-state';
import { createDayEditor, setSelection } from '../editor/editor.js';
import { docToTree, treeToDoc, replaceDocTr, selectCursor, cursorInfo, posForCursor } from '../editor/convert.js';
import { getCtx, prependBullet, applyTreeResult, moveUp, moveDown, visibleEnd } from '../editor/commands.js';
import { isBlockSelection, blockRoots } from '../editor/blockselect.js';
import { takeBullets, placeBullets, locate } from '../editor/tree.js';
import { nowISO } from '../editor/ids.js';
import { dayFromJSON, dayToJSON, SCHEMA_VERSION } from './serialize.js';
import { formatDayHeader, daysToShow } from './dates.js';
import { attachGestures } from './gestures.js';

/**
 * @param root      element to render into
 * @param doc       the stored week (week/format.js)
 * @param today     today's date (PT), which decides the days shown
 * @param onChange  () after every edit (the saver debounces)
 * @param scrollInsets  () => { top, bottom }: px hidden at the window's edges
 * @param onSend    (view, 'next' | 'today') touch gesture: push the caret's bullet
 *                  to next week / bring it to today
 */
export function createWeekPage(root, { doc: week, today, onChange, scrollInsets, onSend } = {}) {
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
      // ⌘Z / ⌘⇧Z right after a move between days: undo/redo it in both days.
      if ((event.metaKey || event.ctrlKey) && !event.altKey) {
        const key = event.key.toLowerCase();
        const handled = key === 'z' ? (event.shiftKey ? redoMove() : undoMove())
          : key === 'y' && !event.shiftKey ? redoMove() : false;
        if (handled) {
          event.preventDefault();
          return true;
        }
      }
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
    /** ⌘⇧↑/↓ at the edge of a day: on into the day above (its end) or below (its start). */
    move(view, dir) {
      const i = days.findIndex((d) => d.view === view);
      const j = dir === 'up' ? i - 1 : i + 1;
      const cur = cursorInfo(view.state);
      if (j < 0 || j >= days.length || !cur) return false;
      return moveBetween(days[i], days[j], [cur.id], dir === 'up' ? 'bottom' : 'top', { follow: true });
    },
  };

  // -------------------------------------------------------------------------
  // Moving bullets between days. Each day is its own editor with its own
  // undo history, so a move is two edits kept out of both histories, and the
  // page undoes/redoes the pair itself. Only the latest move can be undone
  // that way (any other edit forgets it), which keeps ⌘Z from ever undoing
  // just one half of a move.

  const MOVE = 'crossDayMove';
  let lastMove = null; // { from, to, before: [doc, doc], after: [doc, doc], cursor, stay, follow, undone }

  /** The bullets a move acts on: the selected ones, or the one with the caret (not a lone blank). */
  function selectedIds(view) {
    const { state } = view;
    if (isBlockSelection(state.selection)) return blockRoots(state).map((r) => r.id);
    const cur = cursorInfo(state);
    if (!cur) return [];
    const blank = cur.node.textContent === '' && cur.node.childCount === 1;
    return blank ? [] : [cur.id];
  }

  function setDoc(view, doc, cursor) {
    const tr = replaceDocTr(view.state, doc) ?? view.state.tr;
    if (cursor) selectCursor(tr, cursor);
    view.dispatch(tr.setMeta(MOVE, true).setMeta('addToHistory', false));
  }

  /** Put the caret on a bullet and show it. */
  function focusAt(view, cursor) {
    goalX = null;
    view.focus({ preventScroll: true });
    const tr = selectCursor(view.state.tr, cursor);
    view.dispatch(tr.scrollIntoView());
  }

  /**
   * Move bullets from one day to the top or bottom of another. `follow`: the
   * caret goes with them; otherwise it stays in the source day, on whatever
   * took their place.
   */
  function moveBetween(from, to, ids, where, { follow }) {
    const view = from.view;
    const cur = cursorInfo(view.state);
    const out = takeBullets(docToTree(view.state.doc), ids, getCtx());
    if (!out) return false;
    const into = placeBullets(docToTree(to.view.state.doc), out.taken, where);
    const before = [from.view.state.doc, to.view.state.doc];
    // Keep the caret's offset when it travels with its bullet.
    const moved = cur && ids.includes(cur.id) ? { id: cur.id, offset: cur.offset } : into.cursor;
    setDoc(from.view, treeToDoc(out.tree), follow ? null : out.cursor);
    setDoc(to.view, treeToDoc(into.tree));
    lastMove = {
      from, to, before, after: [from.view.state.doc, to.view.state.doc],
      cursor: moved, stay: out.cursor, follow, undone: false,
    };
    if (follow) focusAt(to.view, moved);
    return true;
  }

  function undoMove() {
    const m = lastMove;
    if (!m || m.undone || !m.from.view.state.doc.eq(m.after[0]) || !m.to.view.state.doc.eq(m.after[1])) return false;
    setDoc(m.from.view, m.before[0]);
    setDoc(m.to.view, m.before[1]);
    m.undone = true;
    focusAt(m.from.view, m.cursor);
    return true;
  }

  function redoMove() {
    const m = lastMove;
    if (!m || !m.undone || !m.from.view.state.doc.eq(m.before[0]) || !m.to.view.state.doc.eq(m.before[1])) return false;
    setDoc(m.from.view, m.after[0]);
    setDoc(m.to.view, m.after[1]);
    m.undone = false;
    if (m.follow) focusAt(m.to.view, m.cursor);
    else focusAt(m.from.view, m.stay);
    return true;
  }

  function enter(target, dir) {
    target.focus();
    const { doc } = target.state;
    if (dir === 'left') return setSelection(target, visibleEnd(doc));
    if (dir === 'right') return setSelection(target, Selection.atStart(doc));

    // Coming from below → last line; from above → first line. Land at goalX.
    const edge = dir === 'up' ? visibleEnd(doc) : Selection.atStart(doc);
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
    section.append(header, body);
    root.append(section);

    const day = { date, saved: week.days[date] ?? [], view: null, header };
    header.addEventListener('click', () => addToTop(day));
    day.view = createDayEditor({
      place: body,
      tree: dayFromJSON(day.saved, ctx),
      nav,
      scrollInsets,
      onChange: (view, tr) => {
        if (tr.docChanged && !tr.getMeta(MOVE)) lastMove = null; // any other edit: the move is history
        if (tr.docChanged && !tr.getMeta('remote')) onChange?.();
      },
      onFocus: (view) => {
        active = view;
      },
    });
    days.push(day);
  }
  active = days[0]?.view ?? null;

  /** The week as stored. Empty days are left out. */
  function snapshot() {
    const now = nowISO();
    const out = { schemaVersion: SCHEMA_VERSION, week: week.week, days: {} };
    // Compare against every day, so a bullet moved to another day keeps its `updated`.
    const saved = days.flatMap((d) => d.saved);
    for (const day of days) {
      day.saved = dayToJSON(docToTree(day.view.state.doc), saved, now);
      if (day.saved.length) out.days[day.date] = day.saved;
    }
    return out;
  }

  /** New task at the top of a day (reusing a blank one there), focused. */
  function addToTop(day) {
    goalX = null;
    day.view.focus();
    prependBullet(day.view.state, day.view.dispatch);
  }

  const detachGestures = attachGestures(document, {
    focusedView: () => days.find((d) => d.view.hasFocus())?.view ?? null,
    canMove: canMoveBullet,
    onMove: moveBullet,
    onSend: (view, where) => onSend?.(view, where),
  });

  /** ⌘⇧↑/↓, the toolbar's arrows, a touch gesture: within the day, or on into the next one. */
  function moveBullet(view, dir) {
    const cmd = dir === 'up' ? moveUp : moveDown;
    return cmd(view.state, view.dispatch, view) || nav.move(view, dir);
  }

  /** Could moveBullet move the caret's bullet? */
  function canMoveBullet(view, dir) {
    if (isBlockSelection(view.state.selection) || !cursorInfo(view.state)) return false;
    if ((dir === 'up' ? moveUp : moveDown)(view.state, null, view)) return true;
    const i = days.findIndex((d) => d.view === view);
    const j = dir === 'up' ? i - 1 : i + 1;
    return j >= 0 && j < days.length;
  }

  // Touch: double-tap a bullet to put the caret at the start of its text.
  // (Replaces iOS's double-tap word selection inside bullets; long-press
  // still selects.) The first tap is left to the browser as usual. Taps on
  // links and checkboxes don't count: those act on their own.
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
    if (!day || !isTap || e.target.closest('.marker, .disclosure, a[href]')) {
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

  /**
   * Search found this bullet: caret at its start (expanding any collapsed
   * bullets it's inside), scrolled to the middle of the window, flashing.
   * False if it isn't on this page (any more).
   */
  function reveal(id) {
    for (const day of days) {
      const pos = posForCursor(day.view.state.doc, { id, offset: 0 });
      if (pos == null) continue;
      goalX = null;
      const { view } = day;
      view.focus({ preventScroll: true });
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)).setMeta('found', id));
      const li = bulletDoms(view, [id])[0];
      li?.querySelector(':scope > .body > p')?.scrollIntoView({ block: 'center' });
      return true;
    }
    return false;
  }

  /**
   * ⌘⇧← / ⌘⇧→ when the target day is on this page: the selected bullets (or
   * the one with the caret) go to the top of `date`. From another day the
   * caret stays put, so you can work down a list; within the same day it's a
   * move to the top, and the caret follows. Returns 'moved', 'top' (within
   * the day), or null (nothing to move, or that day isn't on this page).
   */
  function moveToTopOf(view, date) {
    const from = days.find((d) => d.view === view);
    const to = days.find((d) => d.date === date);
    const ids = from ? selectedIds(view) : [];
    if (!to || !ids.length) return null;
    if (from !== to) return moveBetween(from, to, ids, 'top', { follow: false }) ? 'moved' : null;
    // Same day: one ordinary (undoable) edit.
    const cur = cursorInfo(view.state);
    const out = takeBullets(docToTree(view.state.doc), ids, getCtx());
    const res = placeBullets(out.tree, out.taken, 'top');
    if (cur && ids.includes(cur.id)) res.cursor = { id: cur.id, offset: cur.offset };
    applyTreeResult(view.state, view.dispatch, res);
    return 'top';
  }

  /**
   * Bullets leaving for another week slide off the page sideways (dir 1:
   * right, toward a later week; -1: left, toward an earlier one), then the
   * gap they leave closes. They stay in the doc meanwhile, only out of sight:
   * once the move has gone through, await `finished`, removeBullets, then
   * clear(); if it didn't, clear() brings them back. `finished` resolves at
   * once with "reduce motion".
   */
  function slideOut(ids, dir) {
    const lis = days.flatMap((d) => bulletDoms(d.view, ids));
    if (!lis.length || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return { finished: Promise.resolve(), clear() {} };
    }
    document.documentElement.classList.add('sliding-out');
    const anims = [];
    const finished = Promise.all(lis.map(async (li) => {
      const r = li.getBoundingClientRect();
      const dx = dir > 0 ? innerWidth - r.left : -r.right; // just past the window's edge
      const slide = li.animate([
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${dx}px)`, opacity: 0 },
      ], { duration: 260, easing: 'cubic-bezier(.5, 0, .75, 0)', fill: 'forwards' });
      anims.push(slide);
      await slide.finished;
      const cs = getComputedStyle(li);
      const close = li.animate([
        { height: `${r.height}px`, marginTop: cs.marginTop, marginBottom: cs.marginBottom, overflow: 'hidden' },
        { height: '0px', marginTop: '0px', marginBottom: '0px', overflow: 'hidden' },
      ], { duration: 160, easing: 'ease-out', fill: 'forwards' });
      anims.push(close);
      await close.finished;
    })).catch(() => {}); // cleared early
    const clear = () => {
      for (const a of anims) a.cancel();
      document.documentElement.classList.remove('sliding-out');
    };
    return { finished, clear };
  }

  /** The <li> of each of these bullets in `view`. */
  function bulletDoms(view, ids) {
    const out = [];
    view.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'bullet' || !ids.includes(node.attrs.id)) return true;
      const dom = view.nodeDOM(pos);
      if (dom) out.push(dom);
      return false; // its children go with it
    });
    return out;
  }

  /** Take bullets out of whichever days hold them (after they were moved to another week). */
  function removeBullets(ids) {
    for (const day of days) {
      const out = takeBullets(docToTree(day.view.state.doc), ids, getCtx());
      if (!out) continue;
      const tr = replaceDocTr(day.view.state, treeToDoc(out.tree));
      if (!tr) continue;
      if (day.view === active) selectCursor(tr, out.cursor);
      day.view.dispatch(tr.setMeta('addToHistory', false));
    }
  }

  /**
   * A blank task at the top of the top day, caret in it. An existing blank
   * one there is reused. Returns the id of the task if it's a new one.
   */
  function startTask() {
    const day = days[0];
    if (!day) return null;
    const first = docToTree(day.view.state.doc)[0];
    const reused = first && first.text === '' && first.children.length === 0;
    addToTop(day);
    return reused ? null : cursorInfo(day.view.state)?.id ?? null;
  }

  /** Remove a bullet if it's still blank (no text, no children). */
  function dropIfBlank(id) {
    for (const day of days) {
      const node = locate(docToTree(day.view.state.doc), id)?.node;
      if (!node) continue;
      if (node.text === '' && node.children.length === 0) removeBullets([id]);
      return;
    }
  }

  return {
    days,
    selectedIds,
    moveToTopOf,
    reveal,
    removeBullets,
    slideOut,
    moveBullet,
    activeView: () => active,
    snapshot,
    focusDay,
    startTask,
    dropIfBlank,
    activeDayIndex,
    applyRemote,
    destroy() {
      detachGestures();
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
