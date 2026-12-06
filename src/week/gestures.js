// Touch gestures on the week page. All act on the bullet the caret is in
// (so it doesn't matter where on the page you touch), and only while an
// editor has focus. That bullet is always lightly tinted on touch screens
// (editor/plugins.js currentBulletPlugin), so you can see what will move.
//
//   swipe → / ←                    indent / outdent
//   swipe →, keep holding          push to next week (top-level bullets)
//   hold, then drag ↑ / ↓          move up / down (on into the next day at an edge)
//   hold, drag ↑, keep holding     bring to today (top-level bullets; today is
//                                  at the top of the week)
//
// The bullet follows the finger until it reaches the threshold, then stops;
// there a label says what will happen and you get a haptic tick. Keeping the
// finger at the end of a swipe → or a drag ↑ for ESCALATE ms (where allowed)
// turns it into a send, with a new label and another tick. Lift to do it; pull back first
// to cancel. One gesture is one step. A direction the bullet can't go only
// gives a little.
//
// During a gesture only the moving bullet is marked: the caret's tint and
// the caret itself are hidden, since iOS's loupe keeps dragging the caret
// around under the finger (pin, below, puts it back) and they'd flicker after it.
//
// The bullet is the one the caret was in when the finger landed, and the
// caret is pinned there for the whole gesture: iOS's long-press loupe drags
// the caret along under the finger (even across days), and without the pin
// the bullet under the finger on lift would be the one acted on.
//
// A press on the caret's own line is left to the system, so press-and-hold
// still places the caret precisely there. Anywhere else, text selection is
// turned off when our hold begins (HOLD ms, ahead of iOS's own long-press),
// so the loupe and callout don't start under ours. Not earlier: turning it
// off on the focused editor as the finger lands broke swipes on iOS.
//
// A sideways drag after a hold is still a swipe (people often pause first).
//
// During a gesture, the page doesn't scroll: iOS may already have begun a scroll
// from the finger's drift during the hold, and once it has, cancelling touch
// moves no longer stops it. So the page is locked (overflow hidden, and any
// scroll that still happens is undone) until the finger lifts.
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

const SLOP = 10;        // px before a touch counts as moving
const EDGE = 24;        // px from the left screen edge left to the system
const HOLD = 350;       // ms still before a press becomes a hold
const GIVE = 10;        // px a bullet gives in a direction it can't go
const LIFT = 44;        // px a held bullet must be dragged up / down
const ESCALATE = 600;   // ms at the end of a swipe before it becomes a send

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

// What each armed gesture does, and its label.
const ACTIONS = {
  indent: 'Indent →',
  outdent: '← Outdent',
  up: '↑ Move up',
  down: '↓ Move down',
  next: 'Next week ↦',
  today: '⇈ Bring to today',
  holdNext: 'Hold for next week ↦',
  holdToday: '↑ Hold to bring to today',
};

const CLASSES = ['swiping', 'held', 'armed', 'sending'];

/**
 * @param focusedView  () => the day editor with focus, or null
 * @param canMove      (view, 'up' | 'down') => could the caret's bullet move that way?
 * @param onMove       (view, 'up' | 'down') => move it
 * @param onSend       (view, 'next' | 'today') => push it to next week / bring it to today
 * @returns detach()
 */
export function attachGestures(target, { focusedView, canMove, onMove, onSend }) {
  // The gesture in progress:
  //   mode: 'pending' (finger down, undecided) | 'swipe' | 'held'
  //   action: what lifting the finger now would do (a key of ACTIONS), or null
  let g = null;

  /** Show what lifting now would do (null: nothing). */
  const setAction = (action, { sending = false } = {}) => {
    const doable = action && !action.startsWith('hold');
    if (action === g.action) return;
    if (doable || sending) haptic(g.view);
    g.action = action;
    g.li.classList.toggle('armed', !!doable);
    g.li.classList.toggle('sending', sending);
    if (action) g.li.dataset.action = ACTIONS[action];
    else delete g.li.dataset.action;
  };

  // Scroll lock during a gesture (see above).
  let lockedAt = null;
  const holdScroll = () => {
    if (lockedAt !== null && window.scrollY !== lockedAt) window.scrollTo(0, lockedAt);
  };
  const lockScroll = () => {
    if (lockedAt !== null) return;
    lockedAt = window.scrollY;
    document.documentElement.classList.add('gesture-lock');
    window.addEventListener('scroll', holdScroll);
  };
  const unlockScroll = () => {
    if (lockedAt === null) return;
    lockedAt = null;
    document.documentElement.classList.remove('gesture-lock');
    window.removeEventListener('scroll', holdScroll);
  };

  const release = () => {
    if (!g) return;
    unlockScroll();
    clearTimeout(g.timer);
    clearTimeout(g.escalate);
    document.documentElement.classList.remove('gesture-hold', 'gesture-active');
    const { li } = g;
    g = null;
    if (!li) return;
    li.classList.remove(...CLASSES);
    delete li.dataset.action;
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
    const li = g.canHold && caretBullet(g.view);
    if (!li) return release(); // the system's long-press, as usual
    g.mode = 'held';
    g.li = li;
    lockScroll();
    g.can = { up: canMove(g.view, 'up'), down: canMove(g.view, 'down') };
    li.classList.add('held');
    document.documentElement.classList.add('gesture-hold', 'gesture-active');
    haptic(g.view);
  };

  const start = (e) => {
    release();
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX < EDGE || e.target.closest?.('button, input, [popover], .dock')) return;
    const view = focusedView();
    if (!view) return;
    const li = caretBullet(view);
    const canHold = !!li && !onCaretLine(li, t.clientX, t.clientY);
    g = {
      view, x: t.clientX, y: t.clientY, mode: 'pending', li: null, action: null,
      canHold, canSend: caretTopLevel(view),
      // Where the caret is now is what the gesture acts on (see pin).
      sel: view.state.selection, doc: view.state.doc, cur: cursorInfo(view.state),
    };
    g.timer = setTimeout(hold, HOLD);
  };

  /** At the end of a swipe / drag in direction `dir`: after ESCALATE ms, `send` (if any). */
  const escalateTo = (dir, send) => {
    if (g.escalateDir === dir) return; // already counting (or sent)
    clearTimeout(g.escalate);
    g.escalateDir = dir;
    g.escalate = send ? setTimeout(() => setAction(send, { sending: true }), ESCALATE) : null;
  };
  const calm = () => {
    clearTimeout(g.escalate);
    g.escalate = null;
    g.escalateDir = null;
  };

  const swipeMove = (dx) => {
    const dir = Math.sign(dx);
    const can = g.can[dir];
    const send = g.canSend && dir > 0 ? 'next' : null;
    const limit = can || send ? g.step : GIVE;
    g.li.style.transform = `translateX(${dir * Math.min(Math.abs(dx), limit)}px)`;
    if (limit !== g.step || Math.abs(dx) < g.step) {
      // Pulled back (or not there yet): nothing happens, and a send starts over.
      calm();
      return setAction(null);
    }
    escalateTo(dir, send);
    if (g.action === send && send) return; // already a send
    setAction(can ? (dir > 0 ? 'indent' : 'outdent') : 'holdNext');
  };

  const startSwipe = (li) => {
    g.mode = 'swipe';
    g.li = li;
    g.step = parseFloat(getComputedStyle(li).paddingLeft); // one level of indent
    g.can = { 1: shiftBullet(g.view, 1, null), [-1]: shiftBullet(g.view, -1, null) };
    li.classList.remove('held');
    li.style.transform = '';
    li.classList.add('swiping');
    document.documentElement.classList.add('gesture-active');
    lockScroll();
  };

  const sideways = (dx, dy) => Math.abs(dx) >= SLOP && Math.abs(dx) > 1.5 * Math.abs(dy);

  const heldMove = (dx, dy) => {
    // Held, then dragged sideways (before anything vertical armed): a swipe.
    if (!g.action && sideways(dx, dy)) {
      startSwipe(g.li);
      return swipeMove(dx);
    }
    const dir = dy < 0 ? 'up' : 'down';
    const can = g.can[dir];
    const send = g.canSend && dir === 'up' ? 'today' : null;
    const limit = can || send ? LIFT : GIVE;
    g.li.style.transform = `translateY(${Math.sign(dy) * Math.min(Math.abs(dy), limit)}px)`;
    if (limit !== LIFT || Math.abs(dy) < LIFT || Math.abs(dx) >= LIFT) {
      // Pulled back (or not there yet): nothing happens, and a send starts over.
      calm();
      return setAction(null);
    }
    escalateTo(dir, send);
    if (g.action === send && send) return; // already a send
    setAction(can ? dir : 'holdToday');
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
      if (!sideways(dx, dy) || !li) return release(); // a scroll
      startSwipe(li);
    }
    if (e.cancelable) e.preventDefault();
    pin();
    if (g.mode === 'swipe') swipeMove(dx);
    else heldMove(dx, dy);
  };

  const end = (e) => {
    if (!g) return;
    const done = g.mode === 'pending' ? null : g;
    if (done) pin();
    const { action, view, li } = done ?? {};
    const doable = action && !action.startsWith('hold');
    // Drop the transform without animating if the bullet is about to move.
    if (doable) li.style.transform = '';
    release();
    if (!done) return;
    if (e.cancelable) e.preventDefault(); // no click / caret placement after a gesture
    if (action === 'indent' || action === 'outdent') shiftBullet(view, action === 'indent' ? 1 : -1);
    else if (action === 'up' || action === 'down') onMove(view, action);
    else if (action === 'next' || action === 'today') onSend(view, action);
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
