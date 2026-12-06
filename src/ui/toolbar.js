// Touch toolbar, shown at the start of the bar at the top on touch devices.
// Buttons never take focus, so an open keyboard stays open.

import * as C from '../editor/commands.js';

// An outline icon rather than 🗑, which phones draw as a colour emoji.
const TRASH = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

/**
 * No "new task", "done" or "undo" buttons: tapping a day's header, the
 * checkbox, and the keyboard's own undo cover those. No indent / outdent,
 * next week or today buttons either: the touch gestures do those
 * (week/gestures.js).
 *
 * @param getView   () => the day editor the commands act on
 * @param getPage   () => the week page (moving between days)
 */
export function createToolbar({ getView, getPage }) {
  const onView = (cmd) => () => {
    const view = getView();
    if (!view) return;
    cmd(view.state, view.dispatch, view);
    (getView() ?? view).focus(); // where the caret is now: a move can carry it into another day
  };
  const onPage = (fn) => onView((state, dispatch, view) => getPage() && fn(getPage(), view));
  const actions = [
    ['☐', 'Task / note', onView(C.toggleTask)],
    ['↑', 'Move up', onPage((page, view) => page.moveBullet(view, 'up'))],
    ['↓', 'Move down', onPage((page, view) => page.moveBullet(view, 'down'))],
    [TRASH, 'Delete bullet', onView(C.deleteBullet)],
  ];

  const bar = document.createElement('div');
  bar.className = 'toolbar';
  for (const [label, title, run] of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    if (label.startsWith('<')) btn.innerHTML = label; else btn.textContent = label;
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
