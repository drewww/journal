// Whole-bullet selection.
//
// Inside one bullet, selection is ordinary text selection. As soon as a
// selection spans more than one bullet (shift-arrows, mouse drag, Cmd-A), it
// is treated as selecting whole bullets: every bullet whose text the selection
// touches, with its subtree. We highlight those rows and hide the native
// partial-text highlight; copy/cut/delete/toggle then act on whole bullets.

import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { schema } from './schema.js';

export function isBlockSelection(sel) {
  if (sel.empty) return false;
  return !(sel.$from.sameParent(sel.$to) && sel.$from.parent.isTextblock);
}

/** Topmost bullets touched by the selection: [{ id, pos, node }]. */
export function blockRoots(state) {
  const { from, to } = state.selection;
  const roots = [];
  state.doc.descendants((node, pos) => {
    if (node.type !== schema.nodes.bullet) return true;
    const textStart = pos + 1;
    const textEnd = textStart + node.firstChild.nodeSize;
    if (textEnd > from && textStart < to) {
      roots.push({ id: node.attrs.id, pos, node });
      return false; // subtree comes along; don't list children separately
    }
    return true;
  });
  return roots;
}

export const blockSelectPlugin = new Plugin({
  props: {
    decorations(state) {
      if (!isBlockSelection(state.selection)) return null;
      return DecorationSet.create(
        state.doc,
        blockRoots(state).map((r) =>
          Decoration.node(r.pos, r.pos + r.node.nodeSize, { class: 'block-selected' })),
      );
    },
    attributes(state) {
      return isBlockSelection(state.selection) ? { class: 'block-mode' } : {};
    },
    // Typing while whole bullets are selected does nothing (like Workflowy),
    // rather than replacing a chunk of your outline with one character.
    handleTextInput(view) {
      return isBlockSelection(view.state.selection);
    },
  },
});
