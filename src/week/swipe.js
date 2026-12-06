// Touch: swipe a bullet sideways to indent (→) or outdent (←) it.
//
// The bullet under the finger is the one that moves (with its children), not
// necessarily the one holding the caret, and the caret stays where it was.
// The row follows the finger; past THRESHOLD it's "armed" (tinted, with a
// haptic tick) and lifting the finger then applies the change. Swiping back
// under the threshold before lifting cancels.
//
// A touch that moves vertically first is a scroll and is left alone, as is
// one that starts near the screen's left edge (iOS's back gesture) or that
// was held still first (a long-press text selection).

import { docToTree, treeToDoc, replaceDocTr, selectCursor, cursorInfo } from '../editor/convert.js';
import { indent, outdent } from '../editor/tree.js';
import { getCtx } from '../editor/commands.js';
import { haptic } from '../editor/celebrate.js';

const SLOP = 10;        // px before deciding horizontal vs vertical
const THRESHOLD = 48;   // px to arm
const MAX_SHIFT = 64;   // px the row can follow the finger
const EDGE = 24;        // px from the left screen edge left to the system
const HOLD = 450;       // ms still before moving = long-press, not a swipe

/** Indent (dir > 0) or outdent (dir < 0) bullet `id` in `view`. True if it changed. */
export function shiftBullet(view, id, dir) {
  const { state } = view;
  const op = dir > 0 ? indent : outdent;
  const res = op(docToTree(state.doc), { id, offset: 0 }, getCtx());
  if (!res) return false;
  const tr = replaceDocTr(state, treeToDoc(res.tree));
  if (!tr) return false;
  const caret = view.hasFocus() ? cursorInfo(state) : null;
  if (caret) selectCursor(tr, caret);
  view.dispatch(tr);
  return true;
}

/** @param viewFor (element) => the day's EditorView containing it, or null */
export function attachSwipe(root, viewFor) {
  let g = null; // the gesture in progress

  const reset = () => {
    if (!g) return;
    const { li } = g;
    li.classList.remove('swiping', 'swipe-armed');
    if (li.style.transform) {
      li.style.transition = 'transform 160ms ease-out';
      li.style.transform = '';
      li.addEventListener('transitionend', () => { li.style.transition = ''; }, { once: true });
    }
    g = null;
  };

  root.addEventListener('touchstart', (e) => {
    reset();
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const li = e.target.closest?.('li.bullet');
    const view = li && viewFor(li);
    if (!view || t.clientX < EDGE) return;
    g = { li, view, x: t.clientX, y: t.clientY, time: performance.now(), state: 'pending', armed: false };
  }, { passive: true });

  root.addEventListener('touchmove', (e) => {
    if (!g) return;
    if (e.touches.length !== 1) return reset();
    const t = e.touches[0];
    const dx = t.clientX - g.x;
    const dy = t.clientY - g.y;
    if (g.state === 'pending') {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      const horizontal = Math.abs(dx) > 1.5 * Math.abs(dy);
      if (!horizontal || performance.now() - g.time > HOLD) {
        g = null; // a scroll or a selection drag
        return;
      }
      g.state = 'swiping';
      g.li.classList.add('swiping');
    }
    if (e.cancelable) e.preventDefault();
    const shift = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, dx));
    g.li.style.transform = `translateX(${shift}px)`;
    const armed = Math.abs(dx) >= THRESHOLD;
    if (armed !== g.armed) {
      g.armed = armed;
      g.dir = Math.sign(dx);
      g.li.classList.toggle('swipe-armed', armed);
      if (armed) haptic(g.view);
    }
  }, { passive: false });

  root.addEventListener('touchend', (e) => {
    if (!g) return;
    const done = g.state === 'swiping' ? g : null;
    reset();
    if (!done) return;
    // No click / caret placement after a swipe.
    if (e.cancelable) e.preventDefault();
    const id = done.armed && idOf(done.view, done.li);
    if (id) shiftBullet(done.view, id, done.dir);
  }, { passive: false });

  root.addEventListener('touchcancel', reset);
}

/** The bullet id for a bullet's <li>. */
function idOf(view, li) {
  let id = null;
  view.state.doc.descendants((node, pos) => {
    if (id) return false;
    if (node.type.name === 'bullet' && view.nodeDOM(pos) === li) id = node.attrs.id;
    return !id;
  });
  return id;
}
