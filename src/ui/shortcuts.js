// The keyboard shortcut list (⌘/ or the "?" button), and the touch gestures
// (on phones: the menu's "Gestures & shortcuts", with the gestures first).
// These tables are the documentation; keep them in step with
// editor/editor.js (buildKeymap), app.js (week/day navigation) and
// week/gestures.js. "Mod" is ⌘ on a Mac and Ctrl elsewhere.

const GESTURES = ['Touch gestures', [
  ['Swipe → / ←', 'Indent / outdent the bullet you’re in (tinted green), from anywhere on the page'],
  ['Swipe →, keep holding', 'Push to next week (top-level bullets)'],
  ['Hold, then drag ↑ / ↓', 'Move up / down, on into the next day'],
  ['Hold, drag ↑, keep holding', 'Bring to today (top-level bullets)'],
  ['Pull back', 'Cancel (the label above the bullet says what letting go will do)'],
  ['Tap the ▸ arrow', 'Collapse / expand a bullet’s children'],
]];

const SHORTCUTS = [
  ['Writing', [
    ['Enter', 'New bullet (splits the bullet at the cursor)'],
    ['Tab', 'Indent'],
    ['Shift Tab', 'Outdent'],
    ['Backspace', 'At the start of a bullet: join it to the one above'],
    ['Mod Backspace', 'Delete the bullet (with its children), or the selected bullets'],
    ['Mod Z', 'Undo'],
    ['Mod Shift Z', 'Redo'],
    ['Mod B', 'Bold'],
    ['Mod I', 'Italic'],
    ['Mod V', 'With a URL copied: link the selected text to it'],
    ['@', 'Mention someone: pick from the list (↑ ↓, Enter), or add a new person'],
    ['Mod ;', 'Collapse / expand a bullet’s children (inside them: collapse the parent)'],
  ]],
  ['Tasks', [
    ['Mod Enter', 'Switch between task and note'],
    ['Mod Shift Enter', 'Mark task done / not done'],
  ]],
  ['Moving bullets', [
    ['Mod Shift ↑', 'Move bullet up (with its children), on into the day above'],
    ['Mod Shift ↓', 'Move bullet down, on into the day below'],
    ['Mod Shift ←', 'Bring to the top of today (from any day or week)'],
    ['Mod Shift →', 'Push to next week (the top of next Monday)'],
    ['Shift ↑ / ↓', 'Select whole bullets, then Mod X / Mod V to move them'],
  ]],
  ['Getting around', [
    ['Mod ↑', 'Top of this day'],
    ['Mod ↓', 'Bottom of this day'],
    ['Mod Alt ↑', 'Day above (newer)'],
    ['Mod Alt ↓', 'Day below (older)'],
    ['Mod [', 'Previous week'],
    ['Mod ]', 'Next week'],
    ['Mod .', 'Back to this week'],
    ['Mod J', 'Jump to a week (the calendar; also: click the dates at the top)'],
    ['Mod K', 'Search every week and everyone (Enter: the top one; Mod Enter: all the matches; @ for people)'],
    ['Mod /', 'Show these shortcuts'],
  ]],
  ['Mouse & touch', [
    ['Click a day’s header', 'New task at the top of that day'],
    ['Click a checkbox', 'Mark done / not done'],
    ['Click the ▸ arrow', 'Collapse / expand a bullet’s children'],
    ['Click a link', 'Open it in a new tab'],
    ['Click a name', 'Their page: every bullet that mentions them, editable there (Esc: back)'],
    ['Double-tap a bullet', 'Cursor to the start of it (touch)'],
  ]],
];

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function keysFor(combo) {
  if (!/^(Mod|Shift|Tab|Enter|Backspace)|^[A-Z]$/.test(combo.split(' ')[0])) return null; // a description, not keys
  return combo.split(' ').map((k) => {
    if (k === 'Mod') return isMac ? '⌘' : 'Ctrl';
    if (k === 'Shift') return isMac ? '⇧' : 'Shift';
    if (k === 'Alt') return isMac ? '⌥' : 'Alt';
    return k;
  });
}

/** @param touch  a touch device: title it "Gestures & shortcuts", gestures first */
export function createShortcutsDialog({ touch = false } = {}) {
  const name = touch ? 'Gestures & shortcuts' : 'Keyboard shortcuts';
  const dialog = document.createElement('dialog');
  dialog.className = 'shortcuts';
  dialog.setAttribute('aria-label', name);

  const head = document.createElement('div');
  head.className = 'shortcuts-head';
  const title = document.createElement('h2');
  title.textContent = name;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', () => dialog.close());
  head.append(title, close);
  dialog.append(head);

  for (const [group, rows] of touch ? [GESTURES, ...SHORTCUTS] : [...SHORTCUTS, GESTURES]) {
    const h = document.createElement('h3');
    h.textContent = group;
    const table = document.createElement('table');
    for (const [combo, what] of rows) {
      const tr = document.createElement('tr');
      const keyCell = document.createElement('td');
      const keys = keysFor(combo);
      if (keys) {
        keys.forEach((k, i) => {
          if (k === '/' && i < keys.length - 1) { keyCell.append(' / '); return; } // "↑ / ↓" means either
          const kbd = document.createElement('kbd');
          kbd.textContent = k;
          keyCell.append(kbd);
        });
      } else {
        keyCell.textContent = combo;
      }
      const whatCell = document.createElement('td');
      whatCell.textContent = what.replace(/\bMod /g, isMac ? '⌘' : 'Ctrl+');
      tr.append(keyCell, whatCell);
      table.append(tr);
    }
    dialog.append(h, table);
  }

  // Click on the backdrop closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  document.body.append(dialog);

  const toggle = () => (dialog.open ? dialog.close() : dialog.showModal());
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.code === 'Slash') {
      e.preventDefault();
      toggle();
    }
  }, true);
  return { dialog, toggle };
}
