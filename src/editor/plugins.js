// Small plugins: unique ids, whole-bullet clipboard, the caret's bullet.

import { Plugin, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { schema, linkHref } from './schema.js';
import { isBlockSelection, blockRoots } from './blockselect.js';
import { docToTree, cursorInfo } from './convert.js';
import { locate, insertBullets } from './tree.js';
import { applyTreeResult, deleteBlock, getCtx, hiddenDepth, selectionOnScreen } from './commands.js';
import { forestToText, textToForest } from '../week/plaintext.js';

/**
 * Safety net: after any change, make sure every bullet has an id and no two
 * share one. Our own ops already assign ids; this catches anything else
 * (e.g. browser input quirks). The later duplicate gets a new id.
 */
export const idsPlugin = new Plugin({
  appendTransaction(trs, _old, state) {
    if (!trs.some((t) => t.docChanged)) return null;
    const seen = new Set();
    let tr = null;
    const ctx = getCtx();
    state.doc.descendants((node, pos) => {
      if (node.type !== schema.nodes.bullet) return true;
      const { id } = node.attrs;
      if (!id || seen.has(id)) {
        const fresh = ctx.newId();
        seen.add(fresh);
        tr ??= state.tr;
        tr.setNodeMarkup(pos, null, {
          ...node.attrs,
          id: fresh,
          created: id ? ctx.now() : (node.attrs.created ?? ctx.now()),
        });
      } else {
        seen.add(id);
      }
      return true;
    });
    return tr;
  },
});

/**
 * The caret never sits in a collapsed bullet's hidden children. Our own
 * commands avoid that, so this catches the rest (undo, browser quirks): the
 * bullets hiding it are expanded. Except after a change from another device
 * (which may just have folded them): then the caret moves up instead, so
 * the fold isn't undone and saved straight back.
 */
export const revealPlugin = new Plugin({
  appendTransaction(trs, _old, state) {
    const sel = state.selection;
    if (!(sel instanceof TextSelection) || !trs.some((t) => t.docChanged || t.selectionSet)) return null;
    if (hiddenDepth(sel.$anchor) < 0 && hiddenDepth(sel.$head) < 0) return null;
    if (trs.some((t) => t.getMeta('remote'))) return selectionOnScreen(state.tr);
    const tr = state.tr;
    for (const $pos of [sel.$anchor, sel.$head]) {
      for (let d = 1; d < $pos.depth; d++) {
        const node = tr.doc.nodeAt($pos.before(d));
        if (node?.type === schema.nodes.bullet && node.attrs.collapsed && $pos.index(d) > 0) {
          tr.setNodeMarkup($pos.before(d), null, { ...node.attrs, collapsed: false });
        }
      }
    }
    return tr.setMeta('addToHistory', false);
  },
});

// ---------------------------------------------------------------------------
// Clipboard. Whole-bullet selections copy as bullets (with subtrees and
// kinds). We remember the last copy in memory so pasting into another day
// restores the exact bullets; text from other apps is parsed from plain text.

let lastCopy = null; // { text, forest } — shared by all day editors

function copyBlock(view, event) {
  const tree = docToTree(view.state.doc);
  const forest = blockRoots(view.state).map((r) => locate(tree, r.id).node);
  const text = forestToText(forest);
  lastCopy = { text, forest: structuredClone(forest) };
  event.clipboardData.setData('text/plain', text);
  event.preventDefault();
}

function paste(view, event) {
  const raw = event.clipboardData?.getData('text/plain') ?? '';
  const text = raw.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  if (!text) return true;
  const { state } = view;
  const block = isBlockSelection(state.selection);
  if (!block && pasteLink(view, text)) return true;
  const ctx = getCtx();

  let forest = null;
  if (lastCopy && lastCopy.text === text) forest = structuredClone(lastCopy.forest);
  else if (text.includes('\n') || block) forest = textToForest(text, ctx);

  if (!forest) {
    view.dispatch(state.tr.insertText(text).scrollIntoView());
    return true;
  }
  const tree = docToTree(state.doc);
  const where = block
    ? { replaceIds: blockRoots(state).map((r) => r.id) }
    : { afterId: cursorInfo(state).id };
  applyTreeResult(state, view.dispatch, insertBullets(tree, where, forest, ctx));
  return true;
}

/**
 * Pasting a URL: over selected text, makes that text a link to it (the
 * text stays); with just a caret, inserts the URL as a link.
 */
function pasteLink(view, text) {
  const href = linkHref(text);
  if (!href) return false;
  const { state } = view;
  const { from, to, empty, $from, $to } = state.selection;
  if (!$from.sameParent($to) || $from.parent.type !== schema.nodes.paragraph) return false;
  const mark = schema.marks.link.create({ href });
  const tr = empty
    ? state.tr.replaceSelectionWith(schema.text(href, [mark]), false)
    : state.tr.removeMark(from, to, schema.marks.link).addMark(from, to, mark);
  view.dispatch(tr.scrollIntoView());
  return true;
}

export const clipboardPlugin = new Plugin({
  props: {
    handleDOMEvents: {
      copy(view, event) {
        if (!isBlockSelection(view.state.selection)) return false;
        copyBlock(view, event);
        return true;
      },
      cut(view, event) {
        if (!isBlockSelection(view.state.selection)) return false;
        copyBlock(view, event);
        deleteBlock(view.state, view.dispatch);
        return true;
      },
      // No drag-and-drop of text: it can't do anything useful in an outline.
      dragstart(_view, event) {
        event.preventDefault();
        return true;
      },
    },
    handlePaste: paste,
    handleDrop: () => true,
  },
});

/**
 * Marks the bullet with the caret (class "current") so touch styles can
 * show which bullet a gesture would act on (week/gestures.js). Not for block
 * selections, which have their own highlight.
 */
export const currentBulletPlugin = new Plugin({
  props: {
    decorations(state) {
      if (isBlockSelection(state.selection)) return null;
      const cur = cursorInfo(state);
      if (!cur) return null;
      return DecorationSet.create(state.doc, [
        Decoration.node(cur.pos, cur.pos + cur.node.nodeSize, { class: 'current' }),
      ]);
    },
  },
});

/**
 * A bullet found by search (ui/search.js) gets the class "found", which
 * flashes it (styles.css). Set with the meta `found: id`; the next edit
 * clears it. (Not the edit that expands its collapsed parents to show it:
 * that one is appended to the same transaction.)
 */
export const foundPlugin = new Plugin({
  state: {
    init: () => null,
    apply(tr, id) {
      const found = tr.getMeta('found');
      if (found !== undefined) return found;
      return tr.docChanged && !tr.getMeta('appendedTransaction') ? null : id;
    },
  },
  props: {
    decorations(state) {
      const id = foundPlugin.getState(state);
      if (!id) return null;
      let deco = null;
      state.doc.descendants((node, pos) => {
        if (deco) return false;
        if (node.type === schema.nodes.bullet && node.attrs.id === id) {
          deco = Decoration.node(pos, pos + node.nodeSize, { class: 'found' });
          return false;
        }
        return true;
      });
      return deco && DecorationSet.create(state.doc, [deco]);
    },
  },
});
