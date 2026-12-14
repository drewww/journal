// One day's editor: a ProseMirror view with our schema, keys and plugins.
//
// `nav` is supplied by the week page and handles anything that crosses
// between day editors (arrow keys at the edges, goal column tracking, moving
// a bullet past the edge of its day).

import { celebrate } from './celebrate.js';
import { EditorState, Selection, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';
import { history, undo, redo } from 'prosemirror-history';
import { treeToDoc } from './convert.js';
import { blockSelectPlugin } from './blockselect.js';
import { idsPlugin, clipboardPlugin, currentBulletPlugin, revealPlugin, foundPlugin } from './plugins.js';
import { BulletView } from './bulletview.js';
import { mentionPlugin } from './mentions.js';
import * as C from './commands.js';

export function buildKeymap(nav) {
  // Plain arrows: only intervene at edges. Inside a bullet the browser's own
  // caret movement is used (it handles wrapped lines and the goal column).
  const up = (state, dispatch, view) => {
    if (!state.selection.empty || !C.inFirstTextblock(state) || !view.endOfTextblock('up')) return false;
    return nav.exit(view, 'up');
  };
  const down = (state, dispatch, view) => {
    if (!state.selection.empty || !C.inLastTextblock(state) || !view.endOfTextblock('down')) return false;
    return nav.exit(view, 'down');
  };
  // ←/→ at a bullet boundary: step into the adjacent bullet ourselves rather
  // than trusting each browser to skip the checkbox correctly.
  const left = (state, dispatch, view) => {
    const { empty, $head } = state.selection;
    if (!empty || !$head.parent.isTextblock || $head.parentOffset !== 0) return false;
    const prev = C.adjacentTextblock(state, -1);
    if (prev) {
      dispatch(state.tr.setSelection(prev).scrollIntoView());
      return true;
    }
    return nav.exit(view, 'left');
  };
  const right = (state, dispatch, view) => {
    const { empty, $head } = state.selection;
    if (!empty || !$head.parent.isTextblock || $head.parentOffset !== $head.parent.content.size) return false;
    const next = C.adjacentTextblock(state, 1);
    if (next) {
      dispatch(state.tr.setSelection(next).scrollIntoView());
      return true;
    }
    return nav.exit(view, 'right');
  };

  return {
    Enter: C.enter,
    'Shift-Enter': C.enter,
    // Word/line deletes act like Backspace/Delete at bullet edges (and fall
    // through to the browser mid-text). ⌘Backspace deletes the whole bullet.
    Backspace: C.backspace,
    'Mod-Backspace': C.deleteBullet,
    'Alt-Backspace': C.backspace,
    'Ctrl-h': C.backspace,
    Delete: C.del,
    'Mod-Delete': C.del,
    'Alt-Delete': C.del,
    'Ctrl-d': C.del,

    Tab: C.indent,
    'Shift-Tab': C.outdent,
    // At the edge of the day, the bullet moves on into the next day.
    'Mod-Shift-ArrowUp': (state, dispatch, view) => C.moveUp(state, dispatch, view) || nav.move?.(view, 'up') || true,
    'Mod-Shift-ArrowDown': (state, dispatch, view) => C.moveDown(state, dispatch, view) || nav.move?.(view, 'down') || true,
    'Mod-Enter': C.toggleTask,
    'Mod-Shift-Enter': C.toggleDone,
    'Mod-;': C.toggleCollapse,
    'Mod-b': C.toggleStyle('bold'),
    'Mod-i': C.toggleStyle('italic'),

    ArrowUp: up,
    ArrowDown: down,
    ArrowLeft: left,
    ArrowRight: right,
    'Shift-ArrowUp': C.extendSelection(-1),
    'Shift-ArrowDown': C.extendSelection(1),
    'Mod-ArrowUp': C.startOfDay,
    'Mod-ArrowDown': C.endOfDay,

    'Mod-z': undo,
    'Mod-Shift-z': redo,
    'Mod-y': redo,
  };
}

export function createDayState(tree, nav) {
  return EditorState.create({
    doc: treeToDoc(tree),
    plugins: [
      mentionPlugin, // first: while its list is open it takes ↑ ↓ Enter Tab Escape
      keymap(buildKeymap(nav)),
      keymap(baseKeymap),
      history(),
      idsPlugin,
      blockSelectPlugin,
      clipboardPlugin,
      currentBulletPlugin,
      revealPlugin,
      foundPlugin,
    ],
  });
}

/**
 * @param place     element to mount into
 * @param tree      the day's bullets (tree.js format)
 * @param nav       { exit(view, dir), keydown(view, event), pointer(), move(view, dir) }
 * @param onChange  (view, tr) after every transaction
 * @param onFocus   (view) when this editor gains focus
 * @param scrollInsets  () => { top, bottom }: px covered at the window's edges (the dock)
 */
export function createDayEditor({ place, tree, nav, onChange, onFocus, scrollInsets = () => ({ top: 5, bottom: 24 }) }) {
  // ProseMirror reads these props each time it scrolls the cursor into view;
  // getters keep them in step with the dock's current height.
  const margin = () => ({ ...scrollInsets(), left: 5, right: 5 });
  const view = new EditorView(place, {
    get scrollMargin() { return margin(); },
    get scrollThreshold() { return margin(); },
    state: createDayState(tree, nav),
    nodeViews: {
      bullet: (node, v, getPos) => new BulletView(node, v, getPos),
    },
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr));
      const checked = tr.getMeta('checked');
      if (checked) celebrate(view, checked);
      onChange?.(view, tr);
    },
    handleDOMEvents: {
      keydown: (v, event) => nav.keydown(v, event),
      beforeinput: (v, event) => nativeDelete(v, event),
      // A press on a link doesn't place the caret (or focus the editor);
      // the click that follows opens it.
      mousedown: (v, event) => {
        nav.pointer();
        if (!linkAt(event)) return false;
        event.preventDefault();
        return true;
      },
      touchstart: () => nav.pointer(),
      click: (v, event) => openLink(event),
      focus: (v) => {
        onFocus?.(v);
        return false;
      },
    },
  });
  return view;
}

/**
 * Phone keyboards often delete without a Backspace / Delete key event (or
 * with one ProseMirror can't use), so the browser edits the page itself and
 * ProseMirror reads the result back. Inside a bullet's text that's fine;
 * across bullets (at the start or end of one) the browser's idea of
 * deleting doesn't follow the outline's rules: it added a bullet, or took a
 * collapsed bullet's hidden children with it. So there, do what the keys do.
 */
const BACKWARD = new Set(['deleteContentBackward', 'deleteWordBackward', 'deleteSoftLineBackward', 'deleteHardLineBackward']);
const FORWARD = new Set(['deleteContentForward', 'deleteWordForward', 'deleteSoftLineForward', 'deleteHardLineForward']);
function nativeDelete(view, event) {
  const cmd = BACKWARD.has(event.inputType) ? C.backspace : FORWARD.has(event.inputType) ? C.del : null;
  if (!cmd || event.isComposing) return false;
  if (!cmd(view.state, view.dispatch, view)) return false; // inside the text: the browser's own delete is right
  event.preventDefault();
  return true;
}

const linkAt = (event) => event.target.closest?.('a[href]');

/**
 * Clicking (or tapping) a link opens it in a new tab. So a link's text can't
 * be clicked into; the arrow keys still reach it.
 */
function openLink(event) {
  const a = linkAt(event);
  if (!a) return false;
  event.preventDefault(); // never navigate this page
  window.open(a.href, '_blank', 'noopener');
  return true;
}

/** Put the caret into `view` at a selection, scrolling it into view. */
export function setSelection(view, sel) {
  view.dispatch(view.state.tr.setSelection(sel).scrollIntoView());
}

export { Selection, TextSelection };
