// Touch: swipe sideways anywhere on the page to indent (→) or outdent (←)
// the bullet the caret is in.
//
// The bullet (with its children) follows the finger until it reaches where
// the change would put it, one indent step over; there it stops, tints and
// gives a haptic tick. Lifting the finger then applies the change; sliding
// back first cancels. A direction the bullet can't go (indenting a first
// child, outdenting a top-level bullet) only gives a little. One swipe is one
// step: swipe again to go further.
//
// A touch that moves vertically first is a scroll and is left alone, as is
// one that starts near the screen's left edge (iOS's back gesture), on a
// button, or that was held still first (a long-press text selection).

import { docToTree, cursorInfo } from '../editor/convert.js';
import { indent, outdent } from '../editor/tree.js';
import { getCtx, applyTreeResult } from '../editor/commands.js';
import { isBlockSelection } from '../editor/blockselect.js';
import { haptic } from '../editor/celebrate.js';
import { closeHistory } from 'prosemirror-history';

const SLOP = 10;   // px before deciding horizontal vs vertical
const EDGE = 24;   // px from the left screen edge left to the system
const HOLD = 450;  // ms still before moving = long-press, not a swipe
const GIVE = 10;   // px a bullet gives in a direction it can't go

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

/**
 * @param focusedView () => the day editor with focus, or null
 * @returns detach()
 */
export function attachSwipe(target, focusedView) {
  let g = null; // the gesture in progress

  const release = () => {
    const li = g?.li;
    g = null;
    if (!li) return;
    li.classList.remove('swiping', 'swipe-armed');
    li.style.transition = 'transform 160ms ease-out';
    li.style.transform = '';
    setTimeout(() => { li.style.transition = ''; }, 200);
  };

  const start = (e) => {
    release();
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX < EDGE || e.target.closest?.('button, input, [popover], .dock')) return;
    const view = focusedView();
    if (!view) return;
    g = { view, x: t.clientX, y: t.clientY, time: performance.now(), li: null, armed: false };
  };

  const move = (e) => {
    if (!g) return;
    if (e.touches.length !== 1) return release();
    const t = e.touches[0];
    const dx = t.clientX - g.x;
    const dy = t.clientY - g.y;
    if (!g.li) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      const cur = cursorInfo(g.view.state);
      const li = cur && g.view.nodeDOM(cur.pos);
      if (Math.abs(dx) <= 1.5 * Math.abs(dy) || performance.now() - g.time > HOLD || !li) {
        g = null; // a scroll or a selection drag
        return;
      }
      g.li = li;
      g.step = parseFloat(getComputedStyle(li).paddingLeft); // one level of indent
      g.can = { 1: shiftBullet(g.view, 1, null), [-1]: shiftBullet(g.view, -1, null) };
      li.classList.add('swiping');
    }
    if (e.cancelable) e.preventDefault();
    const dir = Math.sign(dx);
    const limit = g.can[dir] ? g.step : GIVE;
    const shift = dir * Math.min(Math.abs(dx), limit);
    g.li.style.transform = `translateX(${shift}px)`;
    const armed = g.can[dir] && Math.abs(dx) >= g.step;
    if (armed !== g.armed) {
      g.armed = armed;
      g.dir = dir;
      g.li.classList.toggle('swipe-armed', armed);
      if (armed) haptic(g.view);
    }
  };

  const end = (e) => {
    if (!g) return;
    const done = g.li ? g : null;
    // Drop the transform without animating if the bullet is about to move.
    if (done?.armed) done.li.style.transform = '';
    release();
    if (!done) return;
    if (e.cancelable) e.preventDefault(); // no click / caret placement after a swipe
    if (done.armed) shiftBullet(done.view, done.dir);
  };

  const opts = { passive: false };
  target.addEventListener('touchstart', start, { passive: true });
  target.addEventListener('touchmove', move, opts);
  target.addEventListener('touchend', end, opts);
  target.addEventListener('touchcancel', release);
  return () => {
    target.removeEventListener('touchstart', start);
    target.removeEventListener('touchmove', move, opts);
    target.removeEventListener('touchend', end, opts);
    target.removeEventListener('touchcancel', release);
  };
}
