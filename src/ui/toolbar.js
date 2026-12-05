// Touch toolbar, shown at the start of the bar at the top on touch devices.
// Buttons never take focus, so an open keyboard stays open.

import * as C from '../editor/commands.js';

/**
 * @param getView   () => the day editor the commands act on
 * @param getPage   () => the week page (moves between days, undo)
 * @param addToday  () => start a new task at the top of today
 * @param bringToToday  () => move the bullet to the top of today
 */
export function createToolbar({ getView, getPage, addToday, bringToToday }) {
  const onView = (cmd) => () => {
    const view = getView();
    if (!view) return;
    cmd(view.state, view.dispatch, view);
    view.focus();
  };
  const onPage = (fn) => onView((state, dispatch, view) => getPage() && fn(getPage(), view));
  const actions = [
    ['+', 'New task at the top of today', addToday],
    ['⇤', 'Outdent', onView(C.outdent)],
    ['⇥', 'Indent', onView(C.indent)],
    ['☐', 'Task / note', onView(C.toggleTask)],
    ['✓', 'Done', onView(C.toggleDone)],
    ['↑', 'Move up', onPage((page, view) => page.moveBullet(view, 'up'))],
    ['↓', 'Move down', onPage((page, view) => page.moveBullet(view, 'down'))],
    ['⤒', 'Bring to today', bringToToday],
    ['↶', 'Undo', onPage((page, view) => page.undo(view))],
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
