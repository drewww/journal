// window.notepad: hooks for the console and the browser tests (e2e/).
// Only installed with ?debug or under test.

import { TextSelection } from 'prosemirror-state';
import { cursorInfo, docToTree, posForCursor } from '../editor/convert.js';
import { isBlockSelection } from '../editor/blockselect.js';
import { flatten } from '../editor/tree.js';

export function installTestHooks(getApp) {
  const page = () => getApp()?.page;
  window.notepad = {
    get app() { return getApp(); },
    get page() { return page(); },
    get store() { return getApp()?.store; },
    /** Where the caret is: { day, id, offset, text, kind, block, focused, x }. */
    cursor() {
      const view = page().activeView();
      const cur = cursorInfo(view.state);
      return {
        day: page().days.findIndex((d) => d.view === view),
        id: cur?.id,
        offset: cur?.offset,
        text: cur?.node.firstChild.textContent,
        kind: cur?.node.attrs.kind,
        block: isBlockSelection(view.state.selection),
        focused: view.hasFocus(),
        x: view.coordsAtPos(view.state.selection.head).left,
      };
    },
    /** Outline of a day as "  text" lines with "[ ]"/"[x]" for tasks. */
    outline(day) {
      return flatten(docToTree(page().days[day].view.state.doc)).map(({ node, depth }) =>
        '  '.repeat(depth) + (node.kind === 'open' ? '[ ] ' : node.kind === 'done' ? '[x] ' : '') + node.text);
    },
    /** Dates of the days shown, top to bottom. */
    dates() {
      return page().days.map((d) => d.date);
    },
    /** Put the caret in the bullet whose text starts with `prefix`. */
    place(day, prefix, offset = 0) {
      const view = page().days[day].view;
      const { node } = flatten(docToTree(view.state.doc)).find((f) => f.node.text.startsWith(prefix));
      view.focus();
      view.dispatch(view.state.tr.setSelection(
        TextSelection.create(view.state.doc, posForCursor(view.state.doc, { id: node.id, offset }))));
    },
  };
}
