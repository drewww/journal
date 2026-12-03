// Touch toolbar, pinned just above the on-screen keyboard.
// Buttons never take focus, so the keyboard stays open.

import { undo } from 'prosemirror-history';
import * as C from '../editor/commands.js';

const ACTIONS = [
  ['⇤', 'Outdent', C.outdent],
  ['⇥', 'Indent', C.indent],
  ['☐', 'Task / note', C.toggleTask],
  ['✓', 'Done', C.toggleDone],
  ['↑', 'Move up', C.moveUp],
  ['↓', 'Move down', C.moveDown],
  ['↶', 'Undo', undo],
];

export function createToolbar(getView) {
  const bar = document.createElement('div');
  bar.className = 'toolbar';
  for (const [label, title, cmd] of ACTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
      btn.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    }
    // touchstart is prevented, so act on pointerup (fires on touch + mouse).
    btn.addEventListener('pointerup', () => {
      const view = getView();
      if (!view) return;
      cmd(view.state, view.dispatch, view);
      view.focus();
    });
    bar.append(btn);
  }

  // Keep the bar glued to the top of the keyboard (visualViewport shrinks
  // when the iOS keyboard opens; the layout viewport doesn't).
  const vv = window.visualViewport;
  const place = () => {
    if (!vv) return;
    const hidden = window.innerHeight - (vv.offsetTop + vv.height);
    bar.style.transform = `translateY(${-Math.max(0, hidden)}px)`;
  };
  vv?.addEventListener('resize', place);
  vv?.addEventListener('scroll', place);
  place();

  return bar;
}
