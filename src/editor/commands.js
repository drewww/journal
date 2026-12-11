// Editor commands. ProseMirror commands have the signature
//   (state, dispatch?, view?) => boolean
// returning true if they handled the key. Structural edits delegate to the
// pure ops in tree.js via treeCommand().

import { Selection, TextSelection } from 'prosemirror-state';
import * as T from './tree.js';
import { docToTree, treeToDoc, cursorInfo, replaceDocTr, selectCursor } from './convert.js';
import { isBlockSelection, blockRoots } from './blockselect.js';
import { liveCtx } from './ids.js';
import { schema } from './schema.js';
import { toggleMark } from 'prosemirror-commands';

let ctxFactory = liveCtx;
export const getCtx = () => ctxFactory();
/** Tests swap in deterministic ids and time. */
export function setCtxFactory(fn) {
  ctxFactory = fn;
}

/** Apply a tree-op result ({ tree, cursor } or null) as one transaction. */
export function applyTreeResult(state, dispatch, res) {
  if (!res) return false;
  if (dispatch) {
    const tr = replaceDocTr(state, treeToDoc(res.tree)) ?? state.tr;
    selectCursor(tr, res.cursor);
    dispatch(tr.scrollIntoView());
  }
  return true;
}

/** Wrap a tree op that acts on the bullet under the cursor. */
const treeCommand = (op) => (state, dispatch) => {
  const cur = cursorInfo(state);
  if (!cur) return false;
  return applyTreeResult(state, dispatch, op(docToTree(state.doc), cur, getCtx()));
};

/** Make a command always report "handled" so the key never falls through. */
const always = (cmd) => (state, dispatch, view) => {
  cmd(state, dispatch, view);
  return true;
};

const inParagraph = (state) => state.selection.$head.parent.type === schema.nodes.paragraph;

// ---------------------------------------------------------------------------

export const deleteBlock = (state, dispatch) => {
  if (!isBlockSelection(state.selection)) return false;
  const ids = blockRoots(state).map((r) => r.id);
  return applyTreeResult(state, dispatch, T.deleteBullets(docToTree(state.doc), ids, getCtx()));
};

/** The toolbar's delete: the selected bullets, or the one under the caret (with its children). */
export const deleteBullet = (state, dispatch) => {
  if (isBlockSelection(state.selection)) return deleteBlock(state, dispatch);
  const cur = cursorInfo(state);
  if (!cur) return false;
  return applyTreeResult(state, dispatch, T.deleteBullets(docToTree(state.doc), [cur.id], getCtx()));
};

/**
 * ⌘B / ⌘I: bold or italic on the selected text, or (with just a caret) for
 * what's typed next. With whole bullets selected, on all of each one's text:
 * off if they're all already that way, else on.
 */
export const toggleStyle = (type) => (state, dispatch) => {
  const mark = schema.marks[type];
  if (!isBlockSelection(state.selection)) return toggleMark(mark)(state, dispatch);
  const ranges = [];
  for (const root of blockRoots(state)) {
    root.node.descendants((node, pos) => {
      if (node.type === schema.nodes.paragraph && node.content.size) {
        const from = root.pos + 1 + pos + 1;
        ranges.push({ from, to: from + node.content.size });
      }
    });
  }
  if (!ranges.length) return true;
  const on = !ranges.every(({ from, to }) => fullyMarked(state.doc, from, to, mark));
  if (dispatch) {
    const tr = state.tr;
    for (const { from, to } of ranges) {
      if (on) tr.addMark(from, to, mark.create());
      else tr.removeMark(from, to, mark);
    }
    dispatch(tr);
  }
  return true;
};

function fullyMarked(doc, from, to, mark) {
  let all = true;
  doc.nodesBetween(from, to, (node) => {
    if (node.isText && !mark.isInSet(node.marks)) all = false;
  });
  return all;
}

export const enter = (state, dispatch, view) => {
  if (isBlockSelection(state.selection)) return true;
  if (!state.selection.empty && view) {
    // Replace the selected text first, then split.
    view.dispatch(state.tr.deleteSelection());
    state = view.state;
    dispatch = view.dispatch;
  }
  treeCommand(T.splitBullet)(state, dispatch);
  return true;
};

/** The mention that ends at the caret: { from, to }, or null. */
function mentionEndingAtCaret(state) {
  const { empty, $head } = state.selection;
  if (!empty || $head.parent.type !== schema.nodes.paragraph) return null;
  const mark = $head.nodeBefore && schema.marks.mention.isInSet($head.nodeBefore.marks);
  if (!mark) return null;
  // Back from the caret through text with this same mention (bold inside a
  // mention splits its text into pieces).
  const pieces = [];
  $head.parent.forEach((child, offset) => pieces.push({ child, from: $head.start() + offset }));
  let i = pieces.findIndex((p) => p.from + p.child.nodeSize === $head.pos);
  if (i < 0) return null; // the caret is inside the mention: an ordinary Backspace
  let from = $head.pos;
  while (i >= 0 && schema.marks.mention.isInSet(pieces[i].child.marks)?.attrs.person === mark.attrs.person) {
    from = pieces[i].from;
    i--;
  }
  return { from, to: $head.pos };
}

export const backspace = (state, dispatch) => {
  if (isBlockSelection(state.selection)) return deleteBlock(state, dispatch);
  // A mention goes as a whole, like one word.
  const mention = mentionEndingAtCaret(state);
  if (mention) {
    dispatch?.(state.tr.delete(mention.from, mention.to).scrollIntoView());
    return true;
  }
  const { empty, $head } = state.selection;
  if (!empty || !inParagraph(state) || $head.parentOffset !== 0) return false;
  treeCommand(T.mergeBackward)(state, dispatch);
  return true; // never let ProseMirror's joinBackward restructure the list
};

export const del = (state, dispatch) => {
  if (isBlockSelection(state.selection)) return deleteBlock(state, dispatch);
  const { empty, $head } = state.selection;
  if (!empty || !inParagraph(state) || $head.parentOffset !== $head.parent.content.size) return false;
  treeCommand(T.mergeForward)(state, dispatch);
  return true;
};

/** New task at the top of the day (or reuse a leading blank bullet). */
export const prependBullet = (state, dispatch) =>
  applyTreeResult(state, dispatch, T.prependBullet(docToTree(state.doc), getCtx()));

const blockNoop = (cmd) => (state, dispatch, view) =>
  isBlockSelection(state.selection) ? true : cmd(state, dispatch, view);

export const indent = blockNoop(always(treeCommand(T.indent)));
export const outdent = blockNoop(always(treeCommand(T.outdent)));
// False at the edge of the day, so the week page can carry the bullet into
// the next day (editor.js keymap → nav.move).
export const moveUp = blockNoop(treeCommand(T.moveUp));
export const moveDown = blockNoop(treeCommand(T.moveDown));

/**
 * Change kinds by updating node attributes in place (not via tree.js), so
 * the caret and DOM are untouched — this is also what the checkbox uses.
 */
export const setKinds = (toggle, ids = null) => (state, dispatch) => {
  const targets = ids
    ?? (isBlockSelection(state.selection)
      ? blockRoots(state).map((r) => r.id)
      : [cursorInfo(state)?.id].filter(Boolean));
  if (!targets.length) return false;
  const now = getCtx().now();
  const tr = state.tr;
  const checked = []; // ids just marked done: the editor celebrates these (celebrate.js)
  state.doc.descendants((node, pos) => {
    if (node.type !== schema.nodes.bullet || !targets.includes(node.attrs.id)) return true;
    const next = T.withKind(node.attrs, toggle(node.attrs.kind), now);
    if (next !== node.attrs) tr.setNodeMarkup(pos, null, { ...next });
    if (next.kind === 'done' && node.attrs.kind !== 'done') checked.push(node.attrs.id);
    return true;
  });
  if (checked.length) tr.setMeta('checked', checked);
  if (tr.docChanged && dispatch) dispatch(tr);
  return true;
};

export const toggleTask = setKinds(T.toggledTaskKind);
export const toggleDone = setKinds(T.toggledDoneKind);

// ---------------------------------------------------------------------------
// Selection movement within one day

export const startOfDay = (state, dispatch) => {
  dispatch?.(state.tr.setSelection(Selection.atStart(state.doc)).scrollIntoView());
  return true;
};

export const endOfDay = (state, dispatch) => {
  dispatch?.(state.tr.setSelection(visibleEnd(state.doc)).scrollIntoView());
  return true;
};

/** Is $pos's textblock the first / last one on screen? */
export const inFirstTextblock = (state) =>
  Selection.atStart(state.doc).$head.start() === state.selection.$head.start();
export const inLastTextblock = (state) =>
  visibleEnd(state.doc).$head.start() === state.selection.$head.start();

/** Start of the next textblock / end of the previous one on screen, or null. */
export function adjacentTextblock(state, dir) {
  const $head = state.selection.$head;
  if (!$head.parent.isTextblock) return null;
  return visibleTextblock(state.doc.resolve(dir > 0 ? $head.after() : $head.before()), dir);
}

// ---------------------------------------------------------------------------
// Collapsed bullets. Their children stay in the document, hidden by CSS, so
// anything that walks textblocks (arrows at a bullet's edge, ⌘↓, entering a
// day from below) has to skip them.

/**
 * Depth of the outermost collapsed bullet whose (hidden) children contain
 * $pos, or -1 if $pos is on screen.
 */
export function hiddenDepth($pos) {
  for (let d = 1; d < $pos.depth; d++) {
    const node = $pos.node(d);
    if (node.type === schema.nodes.bullet && node.attrs.collapsed && $pos.index(d) > 0) return d;
  }
  return -1;
}

/** The first textblock on screen from $from in direction dir, as a caret at its near end; or null. */
function visibleTextblock($from, dir) {
  const doc = $from.doc;
  let sel = Selection.findFrom($from, dir, true);
  while (sel instanceof TextSelection) {
    const d = hiddenDepth(sel.$head);
    if (d < 0) return sel;
    // Jump over the collapsed bullet's whole child list.
    const $h = sel.$head;
    sel = Selection.findFrom(doc.resolve(dir > 0 ? $h.after(d + 1) : $h.before(d + 1)), dir, true);
  }
  return null;
}

/** A caret at the end of the last bullet on screen. */
export const visibleEnd = (doc) => visibleTextblock(doc.resolve(doc.content.size), -1) ?? Selection.atEnd(doc);

/** A position moved out of hidden children: to the end of the collapsed bullet's text. */
function onScreen(doc, pos) {
  const $pos = doc.resolve(pos);
  const d = hiddenDepth($pos);
  if (d < 0) return pos;
  return $pos.start(d) + 1 + $pos.node(d).firstChild.content.size;
}

/** Keep a text selection on screen (after collapsing): hidden ends move up to their collapsed bullet. */
export function selectionOnScreen(tr) {
  const sel = tr.selection;
  if (!(sel instanceof TextSelection)) return tr;
  const anchor = onScreen(tr.doc, sel.anchor);
  const head = onScreen(tr.doc, sel.head);
  if (anchor !== sel.anchor || head !== sel.head) tr.setSelection(TextSelection.create(tr.doc, anchor, head));
  return tr;
}

/**
 * Collapse (or expand) bullets, given as [{ pos, node }]. Bullets without
 * children are skipped. Not an undo step: folding isn't an edit.
 */
function setCollapsed(state, dispatch, targets, collapsed) {
  const tr = state.tr;
  for (const { pos, node } of targets) {
    if (node.childCount < 2 || node.attrs.collapsed === collapsed) continue;
    tr.setNodeMarkup(pos, null, { ...node.attrs, collapsed });
  }
  if (!tr.docChanged) return false;
  if (dispatch) dispatch(selectionOnScreen(tr).setMeta('addToHistory', false).scrollIntoView());
  return true;
}

/** The disclosure arrow: fold or unfold one bullet. */
export const toggleCollapsedById = (id) => (state, dispatch) => {
  let target = null;
  state.doc.descendants((node, pos) => {
    if (target) return false;
    if (node.type === schema.nodes.bullet && node.attrs.id === id) target = { pos, node };
  });
  return !!target && setCollapsed(state, dispatch, [target], !target.node.attrs.collapsed);
};

/**
 * ⌘; : fold or unfold the caret's bullet. On a bullet without children,
 * folds its parent (the caret moves up to it). With whole bullets selected:
 * folds them all, or unfolds them all if they're all already folded.
 */
export const toggleCollapse = (state, dispatch) => {
  if (isBlockSelection(state.selection)) {
    const roots = blockRoots(state).filter((r) => r.node.childCount > 1);
    if (!roots.length) return true;
    const collapse = roots.some((r) => !r.node.attrs.collapsed);
    setCollapsed(state, dispatch, roots, collapse);
    return true;
  }
  const $head = state.selection.$head;
  const bullets = [];
  for (let d = $head.depth; d > 0; d--) {
    if ($head.node(d).type === schema.nodes.bullet) bullets.push({ pos: $head.before(d), node: $head.node(d) });
  }
  if (!bullets.length) return false;
  const [own, parent] = bullets;
  if (own.node.childCount > 1) setCollapsed(state, dispatch, [own], !own.node.attrs.collapsed);
  else if (parent) setCollapsed(state, dispatch, [parent], true);
  return true;
};

/**
 * Shift-↓ / Shift-↑. Within a bullet, the browser extends by lines. At the
 * bullet's last/first line, extend by a whole bullet instead — which turns the
 * selection into a whole-bullet (block) selection.
 */
export const extendSelection = (dir) => (state, dispatch, view) => {
  const sel = state.selection;
  const { $head } = sel;
  if (!$head.parent.isTextblock) return false;
  const single = sel.$anchor.sameParent($head);
  if (single && view && !view.endOfTextblock(dir > 0 ? 'down' : 'up')) return false;
  const next = adjacentTextblock(state, dir);
  const head = next
    ? (dir > 0 ? next.$head.end() : next.$head.start())
    : (dir > 0 ? $head.end() : $head.start());
  dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, sel.anchor, head)).scrollIntoView());
  return true;
};
