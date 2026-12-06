// Touch gestures on the week page. Both act on the bullet the caret is in
// (so it doesn't matter where on the page you touch), and only while an
// editor has focus.
//
// Swipe sideways: indent (→) or outdent (←). The bullet (with its children)
// follows the finger until it reaches where the change would put it, one
// indent step over; there it stops, tints and gives a haptic tick. Lifting
// then applies the change; sliding back first cancels. A direction the bullet
// can't go only gives a little. One swipe is one step.
//
// Press and hold, then up: send the bullet to next week. Top-level bullets
// only. Held still for HOLD ms, the bullet lifts (highlight + tick); dragging
// up then carries it up to LIFT px, where it's ready (stronger tint, a second
// tick). Lifting the finger there sends it; lifting anywhere else cancels.
//
// A press on the caret's own line is left to the system, so press-and-hold
// still places the caret precisely there. A press anywhere else that could
// become a send turns off text selection from the moment the finger lands,
// so iOS's long-press (caret placement, the loupe, the callout) never starts.
//
// The bullet is the one the caret was in when the finger landed, and the
// caret is pinned there for the whole gesture: iOS's long-press loupe drags
// the caret along under the finger (even across days), and without the pin
// the bullet under the finger on lift would be the one sent.
//
// A touch that moves vertically before the hold is a scroll and is left
// alone, as is one that starts near the screen's left edge (iOS's back
// gesture) or on a button.

import { docToTree, cursorInfo, selectCursor } from '../editor/convert.js';
import { indent, outdent } from '../editor/tree.js';
import { getCtx, applyTreeResult } from '../editor/commands.js';
import { isBlockSelection } from '../editor/blockselect.js';
import { haptic } from '../editor/celebrate.js';
import { closeHistory } from 'prosemirror-history';

const SLOP = 10;   // px before a touch counts as moving
const EDGE = 24;   // px from the left screen edge left to the system
const HOLD = 350;  // ms still before a press becomes a hold
const GIVE = 10;   // px a bullet gives in a direction it can't go
const LIFT = 44;   // px up a held bullet must be dragged to send it

const op = (dir) => (dir > 0 ? indent : outdent);

/** Indent (dir > 0) or outdent (dir < 0) the caret's bullet. Without dispatch: could it? */
export function shiftBullet(view, dir, dispatch = view.dispatch) {
  const { state } = view;
  const cur = cursorInfo(state);
  if (!cur || isBlockSelection(state.selection)) return false;
  // Each swipe is its own undo step, however quickly they follow each other.
  const each = dispatch && ((tr) => dispatch(closeHistory(tr)));
  return applyTreeResult(state, each, op(dir)(docToTree(state.doc), cur, getCtx()));
}

/** The caret's bullet <li> in `view`, or null. */
function caretBullet(view) {
  const cur = cursorInfo(view.state);
  if (!cur || isBlockSelection(view.state.selection)) return null;
  return view.nodeDOM(cur.pos);
}

/** Is the caret's bullet at the top level of its day (not nested)? */
function caretTopLevel(view) {
  const cur = cursorInfo(view.state);
  return !!cur && view.state.doc.resolve(cur.pos).depth === 1;
}

/** Is (x, y) on the caret's own line of text? */
function onCaretLine(li, x, y) {
  const p = li?.querySelector(':scope > .body > p');
  const r = p?.getBoundingClientRect();
  return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

const CLASSES = ['swiping', 'swipe-armed', 'held', 'send-ready'];

/**
 * @param focusedView  () => the day editor with focus, or null
 * @param onSend       (view) => send the caret's bullet to next week
 * @returns detach()
 */
export function attachGestures(target, { focusedView, onSend }) {
  // The gesture in progress:
  //   mode: 'pending' (finger down, undecided) | 'swipe' | 'held'
  let g = null;

  const release = () => {
    if (!g) return;
    clearTimeout(g.timer);
    document.documentElement.classList.remove('gesture-hold');
    const { li } = g;
    g = null;
    if (!li) return;
    li.classList.remove(...CLASSES);
    li.style.transition = 'transform 160ms ease-out';
    li.style.transform = '';
    setTimeout(() => { li.style.transition = ''; }, 200);
  };

  /** Put the caret (and focus) back where it was when the finger landed. */
  const pin = () => {
    const { view } = g;
    if (!view.hasFocus()) view.focus();
    const { state } = view;
    if (state.selection.eq(g.sel)) return;
    if (state.doc === g.doc) view.dispatch(state.tr.setSelection(g.sel));
    else if (g.cur) view.dispatch(selectCursor(state.tr, g.cur));
  };

  const hold = () => {
    pin();
    const li = g.canSend && caretBullet(g.view);
    if (!li) return release(); // the system's long-press, as usual
    g.mode = 'held';
    g.li = li;
    li.classList.add('held');
    haptic(g.view);
  };

  const start = (e) => {
    release();
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX < EDGE || e.target.closest?.('button, input, [popover], .dock')) return;
    const view = focusedView();
    if (!view) return;
    const canSend = caretTopLevel(view) && !onCaretLine(caretBullet(view), t.clientX, t.clientY);
    g = { view, x: t.clientX, y: t.clientY, mode: 'pending', li: null, armed: false, canSend };
    // Where the caret is now is what the gesture acts on (see pin).
    g.sel = view.state.selection;
    g.doc = view.state.doc;
    g.cur = cursorInfo(view.state);
    // Pre-empt iOS's long-press now: it would start before our hold does.
    if (canSend) document.documentElement.classList.add('gesture-hold');
    g.timer = setTimeout(hold, HOLD);
  };

  const move = (e) => {
    if (!g) return;
    if (e.touches.length !== 1) return release();
    const t = e.touches[0];
    const dx = t.clientX - g.x;
    const dy = t.clientY - g.y;

    if (g.mode === 'pending') {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      clearTimeout(g.timer);
      pin();
      const li = caretBullet(g.view);
      if (Math.abs(dx) <= 1.5 * Math.abs(dy) || !li) return release(); // a scroll
      g.mode = 'swipe';
      g.li = li;
      g.step = parseFloat(getComputedStyle(li).paddingLeft); // one level of indent
      g.can = { 1: shiftBullet(g.view, 1, null), [-1]: shiftBullet(g.view, -1, null) };
      li.classList.add('swiping');
    }
    if (e.cancelable) e.preventDefault();
    pin();

    if (g.mode === 'swipe') {
      const dir = Math.sign(dx);
      const limit = g.can[dir] ? g.step : GIVE;
      g.li.style.transform = `translateX(${dir * Math.min(Math.abs(dx), limit)}px)`;
      const armed = g.can[dir] && Math.abs(dx) >= g.step;
      if (armed !== g.armed) {
        g.armed = armed;
        g.dir = dir;
        g.li.classList.toggle('swipe-armed', armed);
        if (armed) haptic(g.view);
      }
    } else if (g.mode === 'held') {
      // Only upward travel counts; it stops at LIFT.
      const up = Math.max(0, Math.min(LIFT, -dy));
      g.li.style.transform = `translateY(${-up}px)`;
      const armed = -dy >= LIFT && Math.abs(dx) < LIFT;
      if (armed !== g.armed) {
        g.armed = armed;
        g.li.classList.toggle('send-ready', armed);
        if (armed) haptic(g.view);
      }
    }
  };

  const end = (e) => {
    if (!g) return;
    const done = g.mode === 'pending' ? null : g;
    if (done) pin();
    // Drop the transform without animating if the bullet is about to move.
    if (done?.armed) done.li.style.transform = '';
    release();
    if (!done) return;
    if (e.cancelable) e.preventDefault(); // no click / caret placement after a gesture
    if (!done.armed) return;
    if (done.mode === 'swipe') shiftBullet(done.view, done.dir);
    else onSend?.(done.view);
  };

  // iOS may still raise its callout menu on a long press; not during ours.
  const contextmenu = (e) => { if (g?.mode === 'held') e.preventDefault(); };

  const opts = { passive: false };
  target.addEventListener('touchstart', start, { passive: true });
  target.addEventListener('touchmove', move, opts);
  target.addEventListener('touchend', end, opts);
  target.addEventListener('touchcancel', release);
  target.addEventListener('contextmenu', contextmenu);
  return () => {
    release();
    target.removeEventListener('touchstart', start);
    target.removeEventListener('touchmove', move, opts);
    target.removeEventListener('touchend', end, opts);
    target.removeEventListener('touchcancel', release);
    target.removeEventListener('contextmenu', contextmenu);
  };
}
