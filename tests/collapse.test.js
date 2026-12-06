// Collapsed bullets: the tree ops, the stored format, and the editor commands.
import { describe, it, expect, beforeEach } from 'vitest';
import { TextSelection } from 'prosemirror-state';
import { undo } from 'prosemirror-history';
import {
  splitBullet, mergeBackward, mergeForward, indent, outdent, moveUp, moveDown,
  deleteBullets, insertBullets, takeBullets, locate, visibleBullets,
} from '../src/editor/tree.js';
import { createDayState } from '../src/editor/editor.js';
import * as C from '../src/editor/commands.js';
import { docToTree, treeToDoc, posForCursor, cursorInfo } from '../src/editor/convert.js';
import { dayToJSON, dayFromJSON } from '../src/week/serialize.js';
import { validateWeek } from '../src/week/format.js';
import { testCtx, outline, show, trim } from './helpers.js';

/** Mark bullets collapsed (in place). */
function fold(tree, ...ids) {
  for (const id of ids) locate(tree, id).node.collapsed = true;
  return tree;
}
const folded = (tree) => visibleBullets(tree).filter((f) => f.node.collapsed).map((f) => f.node.id);
const expectTree = (res, expected) => expect(show(res.tree)).toBe(trim(expected));

// a has children b, c (c has d); then e.
const sample = () => outline(`
  [ ] a
    b
    c
      d
  [ ] e`);

describe('tree ops around a collapsed bullet', () => {
  it('visibleBullets leaves out hidden children', () => {
    expect(visibleBullets(fold(sample(), 'a')).map((f) => f.node.id)).toEqual(['a', 'e']);
    expect(visibleBullets(fold(sample(), 'c')).map((f) => f.node.id)).toEqual(['a', 'b', 'c', 'e']);
  });

  it('Enter at the end of a collapsed bullet adds a sibling after it, not a hidden child', () => {
    const res = splitBullet(fold(sample(), 'a'), { id: 'a', offset: 1 }, testCtx());
    expectTree(res, `
      [ ] a
        b
        c
          d
      [ ] x1:
      [ ] e`);
    expect(res.cursor).toEqual({ id: 'x1', offset: 0 });
    expect(folded(res.tree)).toEqual(['a']);
  });

  it('Enter mid-text of a collapsed bullet: the rest of the text goes to the new sibling, children stay', () => {
    const t = fold(outline(`
      [ ] a:hello
        b`), 'a');
    expectTree(splitBullet(t, { id: 'a', offset: 2 }, testCtx()), `
      [ ] a:he
        b
      [ ] x1:llo`);
  });

  it('Backspace after a collapsed bullet merges into it, not into its hidden last child', () => {
    const res = mergeBackward(fold(sample(), 'a'), { id: 'e', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a:ae
        b
        c
          d`);
    expect(res.cursor).toEqual({ id: 'a', offset: 1 });
    expect(folded(res.tree)).toEqual(['a']);
  });

  it('Backspace bringing children into a collapsed bullet expands it', () => {
    const t = fold(outline(`
      [ ] a
        b
      [ ] e
        f`), 'a');
    const res = mergeBackward(t, { id: 'e', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a:ae
        b
        f`);
    expect(folded(res.tree)).toEqual([]);
  });

  it('Delete at the end of a collapsed bullet pulls in the next visible bullet', () => {
    const res = mergeForward(fold(sample(), 'a'), { id: 'a', offset: 1 }, testCtx());
    expectTree(res, `
      [ ] a:ae
        b
        c
          d`);
  });

  it('indenting into a collapsed bullet expands it', () => {
    const res = indent(fold(sample(), 'a'), { id: 'e', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a
        b
        c
          d
        [ ] e`);
    expect(folded(res.tree)).toEqual([]);
  });

  it('outdenting into a collapsed bullet (its new children) expands it', () => {
    const t = fold(outline(`
      [ ] a
        b
          x
        c`), 'b');
    const res = outdent(t, { id: 'b', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a
      b
        x
        c`);
    expect(folded(res.tree)).toEqual([]);
  });

  it('outdenting a collapsed last child keeps it collapsed', () => {
    const t = fold(outline(`
      [ ] a
        b
          x`), 'b');
    expect(folded(outdent(t, { id: 'b', offset: 0 }, testCtx()).tree)).toEqual(['b']);
  });

  it('a collapsed bullet moves past a sibling with its children', () => {
    const t = fold(outline(`
      [ ] a
        b
      [ ] e`), 'a');
    const res = moveDown(t, { id: 'a', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] e
      [ ] a
        b`);
    expect(folded(res.tree)).toEqual(['a']);
  });

  it('moving a bullet into a collapsed neighbor expands it', () => {
    const up = fold(outline(`
      [ ] a
        b
      [ ] e
        f`), 'a');
    expect(folded(moveUp(up, { id: 'f', offset: 0 }, testCtx()).tree)).toEqual([]);
    const down = fold(outline(`
      [ ] a
        b
      [ ] e
        f`), 'e');
    expect(folded(moveDown(down, { id: 'b', offset: 0 }, testCtx()).tree)).toEqual([]);
  });

  it('deleting the bullet after a collapsed one leaves the caret on the collapsed one', () => {
    const res = deleteBullets(fold(sample(), 'a'), ['e'], testCtx());
    expect(res.cursor).toEqual({ id: 'a', offset: 1 });
  });

  it('taking the bullet after a collapsed one leaves the caret on the collapsed one', () => {
    const res = takeBullets(fold(sample(), 'a'), ['e'], testCtx());
    expect(res.cursor).toEqual({ id: 'a', offset: 0 });
  });

  it('pasting a collapsed bullet leaves the caret on it, not inside it', () => {
    const forest = fold(outline(`
      p
        q`), 'p');
    const res = insertBullets(outline('[ ] a'), { afterId: 'a' }, forest, testCtx());
    const pasted = res.tree[1];
    expect(pasted.collapsed).toBe(true);
    expect(res.cursor.id).toBe(pasted.id);
  });
});

describe('stored format', () => {
  it('round-trips collapsed through the document and JSON', () => {
    const tree = fold(sample(), 'a', 'c');
    const back = docToTree(treeToDoc(tree));
    expect(folded(back)).toEqual(['a']); // c is hidden inside a
    expect(back[0].children[1].collapsed).toBe(true);
    const json = dayToJSON(back, null, 'now');
    expect(json[0].collapsed).toBe(true);
    expect(json[1]).not.toHaveProperty('collapsed');
    expect(dayFromJSON(json, testCtx())).toEqual(back);
  });

  it('drops collapsed from a bullet with no children', () => {
    const tree = outline('[ ] a');
    tree[0].collapsed = true;
    expect(docToTree(treeToDoc(tree))[0]).not.toHaveProperty('collapsed');
    expect(dayToJSON(tree, null, 'now')[0]).not.toHaveProperty('collapsed');
  });

  it('validates collapsed as an optional boolean', () => {
    const node = (extra) => ({ id: 'a', kind: 'open', text: 'a', created: 'c', updated: 'u', completed: null, children: [], ...extra });
    const week = (n) => ({ schemaVersion: 1, week: '2026-W49', days: { '2026-12-02': [n] } });
    expect(validateWeek(week(node({})))).toEqual([]);
    expect(validateWeek(week(node({ collapsed: true })))).toEqual([]);
    expect(validateWeek(week(node({ collapsed: 'yes' })))).toHaveLength(1);
  });
});

describe('editor commands', () => {
  const nav = { exit: () => false, keydown: () => false, pointer: () => {} };
  beforeEach(() => C.setCtxFactory(() => testCtx()));

  const run = (state, cmd) => {
    let next = state;
    cmd(state, (tr) => { next = next.apply(tr); });
    return next;
  };
  const at = (state, id, offset = 0) =>
    state.apply(state.tr.setSelection(TextSelection.create(state.doc, posForCursor(state.doc, { id, offset }))));
  const isFolded = (state, id) => !!locate(docToTree(state.doc), id).node.collapsed;

  it('⌘; folds and unfolds the caret\'s bullet, outside the undo history', () => {
    const start = at(createDayState(sample(), nav), 'a');
    const closed = run(start, C.toggleCollapse);
    expect(isFolded(closed, 'a')).toBe(true);
    expect(run(closed, undo).doc.eq(closed.doc)).toBe(true); // nothing to undo
    expect(isFolded(run(closed, C.toggleCollapse), 'a')).toBe(false);
  });

  it('⌘; on a bullet without children folds its parent and moves the caret up to it', () => {
    const start = at(createDayState(sample(), nav), 'd');
    const next = run(start, C.toggleCollapse);
    expect(isFolded(next, 'c')).toBe(true);
    expect(cursorInfo(next)).toMatchObject({ id: 'c', offset: 1 });
  });

  it('folding by the arrow while the caret is inside moves the caret to the folded bullet', () => {
    const start = at(createDayState(sample(), nav), 'b', 1);
    const next = run(start, C.toggleCollapsedById('a'));
    expect(isFolded(next, 'a')).toBe(true);
    expect(cursorInfo(next)).toMatchObject({ id: 'a', offset: 1 });
  });

  it('a caret put inside hidden children unfolds them', () => {
    const state = createDayState(fold(sample(), 'a'), nav);
    expect(isFolded(at(state, 'b'), 'a')).toBe(false);
  });

  it('but a change from another device moves the caret out instead', () => {
    const state = at(createDayState(sample(), nav), 'b', 1);
    const pos = 1; // the first bullet, "a" (inside the doc's bullet_list)
    const tr = state.tr
      .setNodeMarkup(pos, null, { ...state.doc.nodeAt(pos).attrs, collapsed: true })
      .setMeta('remote', true);
    const next = state.applyTransaction(tr).state;
    expect(isFolded(next, 'a')).toBe(true);
    expect(cursorInfo(next)).toMatchObject({ id: 'a', offset: 1 });
  });

  it('arrows at a bullet\'s edge and ⌘↓ skip hidden children', () => {
    const state = at(createDayState(fold(sample(), 'a'), nav), 'a', 1);
    expect(cursorInfo(run(state, (s, d) => d(s.tr.setSelection(C.adjacentTextblock(s, 1))))).id).toBe('e');
    const fromE = at(state, 'e');
    expect(cursorInfo(run(fromE, (s, d) => d(s.tr.setSelection(C.adjacentTextblock(s, -1))))).id).toBe('a');

    const lastFolded = createDayState(fold(outline(`
      [ ] a
        b`), 'a'), nav);
    expect(cursorInfo(run(lastFolded, C.endOfDay))).toMatchObject({ id: 'a', offset: 1 });
    expect(C.inLastTextblock(at(lastFolded, 'a'))).toBe(true);
  });

  it('with whole bullets selected, ⌘; folds them all, then unfolds them all', () => {
    const tree = outline(`
      [ ] a
        b
      [ ] e
        f
      g`);
    let state = createDayState(tree, nav);
    const from = posForCursor(state.doc, { id: 'a', offset: 0 });
    const to = posForCursor(state.doc, { id: 'g', offset: 1 });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
    state = run(state, C.toggleCollapse);
    expect([isFolded(state, 'a'), isFolded(state, 'e')]).toEqual([true, true]);
    state = run(state, C.toggleCollapse);
    expect([isFolded(state, 'a'), isFolded(state, 'e')]).toEqual([false, false]);
  });
});
