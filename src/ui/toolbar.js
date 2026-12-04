// Touch toolbar, shown in the dock (bottom of the window, above the keyboard)
// on touch devices.
// Buttons never take focus, so an open keyboard stays open.

import { undo } from 'prosemirror-history';
import * as C from '../editor/commands.js';

/**
 * @param getView   () => the day editor the commands act on
 * @param addToday  () => start a new task at the top of today
 */
export function createToolbar({ getView, addToday }) {
  const onView = (cmd) => () => {
    const view = getView();
    if (!view) return;
    cmd(view.state, view.dispatch, view);
    view.focus();
  };
  const actions = [
    ['+', 'New task at the top of today', addToday],
    ['⇤', 'Outdent', onView(C.outdent)],
    ['⇥', 'Indent', onView(C.indent)],
    ['☐', 'Task / note', onView(C.toggleTask)],
    ['✓', 'Done', onView(C.toggleDone)],
    ['↑', 'Move up', onView(C.moveUp)],
    ['↓', 'Move down', onView(C.moveDown)],
    ['↶', 'Undo', onView(undo)],
  ];

  const bar = document.createElement('div');
  bar.className = 'toolbar';
  for (const [label, title, run] of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    // Mouse: don't steal focus; act on click.
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', run);
    // Touch: act on touchend and cancel it, which suppresses the follow-up
    // click and keeps focus in the editor. Acting inside touchend also counts
    // as a user gesture, so focusing the editor can open the keyboard.
    btn.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    btn.addEventListener('touchend', (e) => {
      e.preventDefault();
      run();
    }, { passive: false });
    bar.append(btn);
  }
  return bar;
}
