import { describe, it, expect } from 'vitest';
import {
  splitBullet, mergeBackward, mergeForward, indent, outdent, moveUp, moveDown,
  withKind, toggledTaskKind, toggledDoneKind, deleteBullets, insertBullets, locate, prependBullet,
  takeBullets, placeBullets,
} from '../src/editor/tree.js';
import { testCtx, outline, show, expectTree } from './helpers.js';

describe('splitBullet (Enter)', () => {
  it('splits mid-text into a new sibling of the default kind for its depth', () => {
    const t = outline(`
      [ ] a:hello world
        b:child`);
    const res = splitBullet(t, { id: 'b', offset: 3 }, testCtx());
    expectTree(res, `
      [ ] a:hello world
        b:chi
        x1:ld`);
    expect(res.cursor).toEqual({ id: 'x1', offset: 0 });
  });

  it('at root, creates an open task', () => {
    const res = splitBullet(outline('[ ] a'), { id: 'a', offset: 1 }, testCtx());
    expect(res.tree[1]).toMatchObject({ id: 'x1', kind: 'open', text: '' });
  });

  it('at the end of a bullet with children, inserts a first child', () => {
    const t = outline(`
      [ ] a
        b`);
    expectTree(splitBullet(t, { id: 'a', offset: 1 }, testCtx()), `
      [ ] a
        x1:
        b`);
  });

  it('at the start of a non-empty bullet, opens a blank bullet above and keeps the cursor', () => {
    const res = splitBullet(outline('[ ] a\n[ ] b'), { id: 'b', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a
      [ ] x1:
      [ ] b`);
    expect(res.cursor).toEqual({ id: 'b', offset: 0 });
  });

  it('on an empty nested bullet, outdents it (and it becomes a task at root)', () => {
    const t = outline(`
      [ ] a
        e:`);
    const res = splitBullet(t, { id: 'e', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a
      [ ] e:`);
  });

  it('on an empty root bullet, adds another', () => {
    expectTree(splitBullet(outline('[ ] e:'), { id: 'e', offset: 0 }, testCtx()), `
      [ ] e:
      [ ] x1:`);
  });
});

describe('prependBullet (tap a day header)', () => {
  it('adds an open task at the top of the day', () => {
    const res = prependBullet(outline('[ ] a\n  b'), testCtx());
    expectTree(res, `
      [ ] x1:
      [ ] a
        b`);
    expect(res.cursor).toEqual({ id: 'x1', offset: 0 });
  });

  it('reuses a leading blank bullet', () => {
    const res = prependBullet(outline('[ ] e:\n[ ] a'), testCtx());
    expectTree(res, '[ ] e:\n[ ] a');
    expect(res.cursor).toEqual({ id: 'e', offset: 0 });
  });
});

describe('mergeBackward (Backspace at start)', () => {
  it('joins text onto the previous bullet', () => {
    const res = mergeBackward(outline('a:foo\nb:bar'), { id: 'b', offset: 0 }, testCtx());
    expectTree(res, 'a:foobar');
    expect(res.cursor).toEqual({ id: 'a', offset: 3 });
  });

  it('joins into the deepest previous visible bullet; children keep their depth', () => {
    const t = outline(`
      a
        a1
      b
        b1`);
    expectTree(mergeBackward(t, { id: 'b', offset: 0 }, testCtx()), `
      a
        a1:a1b
        b1`);
  });

  it('as a first child, merges into the parent and its children take its place', () => {
    const t = outline(`
      a
        b
          b1
        c`);
    expectTree(mergeBackward(t, { id: 'b', offset: 0 }, testCtx()), `
      a:ab
        b1
        c`);
  });

  it('does nothing on the first bullet of the day', () => {
    expect(mergeBackward(outline('a\nb'), { id: 'a', offset: 0 }, testCtx())).toBeNull();
  });

  it('removes a blank first bullet when others follow', () => {
    const res = mergeBackward(outline('e:\nb'), { id: 'e', offset: 0 }, testCtx());
    expectTree(res, 'b');
  });
});

describe('mergeForward (Delete at end)', () => {
  it('pulls the next visible bullet up', () => {
    const t = outline(`
      a
        b
      c`);
    const res = mergeForward(t, { id: 'a', offset: 1 }, testCtx());
    expectTree(res, `
      a:ab
      c`);
    expect(res.cursor).toEqual({ id: 'a', offset: 1 });
  });

  it('on a blank bullet, removes it rather than pulling the next one into it', () => {
    const t = outline(`
      [ ] a
        e:
      [ ] b`);
    const res = mergeForward(t, { id: 'e', offset: 0 }, testCtx());
    expectTree(res, `
      [ ] a
      [ ] b`);
    expect(res.cursor).toEqual({ id: 'b', offset: 0 });
  });

  it('does nothing at the last bullet', () => {
    expect(mergeForward(outline('a'), { id: 'a', offset: 1 }, testCtx())).toBeNull();
  });
});

describe('indent / outdent', () => {
  it('indents under the previous sibling, with subtree', () => {
    const t = outline(`
      a
      b
        b1`);
    expectTree(indent(t, { id: 'b', offset: 0 }, testCtx()), `
      a
        b
          b1`);
  });

  it('cannot indent a first child', () => {
    expect(indent(outline('a\n  b'), { id: 'b', offset: 0 }, testCtx())).toBeNull();
  });

  it('a blank task indented becomes a note; outdented to root becomes a task', () => {
    const t = outline('[ ] a\n[ ] e:');
    const r1 = indent(t, { id: 'e', offset: 0 }, testCtx());
    expect(locate(r1.tree, 'e').node.kind).toBe('note');
    const r2 = outdent(r1.tree, { id: 'e', offset: 0 }, testCtx());
    expect(locate(r2.tree, 'e').node.kind).toBe('open');
  });

  it('a non-blank bullet keeps its kind when moved between levels', () => {
    const r = indent(outline('[ ] a\n[ ] b'), { id: 'b', offset: 0 }, testCtx());
    expect(locate(r.tree, 'b').node.kind).toBe('open');
  });

  it('outdent: following siblings become children (default)', () => {
    const t = outline(`
      a
        b
        c
        d`);
    expectTree(outdent(t, { id: 'c', offset: 0 }, testCtx()), `
      a
        b
      c
        d`);
  });

  it('cannot outdent a root', () => {
    expect(outdent(outline('a'), { id: 'a', offset: 0 }, testCtx())).toBeNull();
  });
});

describe('moveUp / moveDown', () => {
  const t = outline(`
    a
      a1
      a2
    b
      b1`);

  it('swaps with a sibling, carrying the subtree', () => {
    expectTree(moveUp(t, { id: 'b', offset: 0 }, testCtx()), `
      b
        b1
      a
        a1
        a2`);
  });

  it("first child moving up hops to the end of the parent's previous sibling", () => {
    expectTree(moveUp(t, { id: 'b1', offset: 0 }, testCtx()), `
      a
        a1
        a2
        b1
      b`);
  });

  it("last child moving down hops to the start of the parent's next sibling", () => {
    expectTree(moveDown(t, { id: 'a2', offset: 0 }, testCtx()), `
      a
        a1
      b
        a2
        b1`);
  });

  it('stops at the day boundary', () => {
    expect(moveUp(t, { id: 'a', offset: 0 }, testCtx())).toBeNull();
    expect(moveDown(t, { id: 'b', offset: 0 }, testCtx())).toBeNull();
    expect(moveUp(t, { id: 'a1', offset: 0 }, testCtx())).toBeNull();
  });
});

describe('task kinds', () => {
  it('cycles note → open → note with Cmd-Enter', () => {
    expect(toggledTaskKind('note')).toBe('open');
    expect(toggledTaskKind('open')).toBe('note');
    expect(toggledTaskKind('done')).toBe('note');
  });

  it('sets and clears completed when toggling done', () => {
    const [a] = outline('[ ] a');
    const done = withKind(a, toggledDoneKind(a.kind), 'T1');
    expect(done).toMatchObject({ kind: 'done', completed: 'T1' });
    expect(withKind(done, toggledDoneKind(done.kind), 'T2')).toMatchObject({ kind: 'open', completed: null });
  });

  it('toggling done on a note does nothing', () => {
    const [a] = outline('a');
    expect(withKind(a, toggledDoneKind(a.kind), 'T1')).toBe(a);
  });
});

describe('deleteBullets', () => {
  it('removes subtrees and puts the cursor at the end of the previous bullet', () => {
    const t = outline(`
      a
      b
        b1
      c`);
    const res = deleteBullets(t, ['b'], testCtx());
    expectTree(res, 'a\nc');
    expect(res.cursor).toEqual({ id: 'a', offset: 1 });
  });

  it('leaves one blank task if everything is deleted', () => {
    const res = deleteBullets(outline('a\nb'), ['a', 'b'], testCtx());
    expect(res.tree).toHaveLength(1);
    expect(res.tree[0]).toMatchObject({ text: '', kind: 'open' });
  });
});

describe('insertBullets (paste)', () => {
  const forest = outline(`
    [ ] p
      q`);

  it('inserts after the current bullet with fresh ids, keeping kinds and created', () => {
    const res = insertBullets(outline('a\nb'), { afterId: 'a' }, forest, testCtx());
    expectTree(res, `
      a
      [ ] x1:p
        x2:q
      b`);
    expect(res.tree[1].created).toBe('c');
    expect(res.cursor).toEqual({ id: 'x2', offset: 1 });
  });

  it('replaces the current bullet if it is blank', () => {
    expectTree(insertBullets(outline('a\ne:'), { afterId: 'e' }, forest, testCtx()), `
      a
      [ ] x1:p
        x2:q`);
  });

  it('replaces a block selection', () => {
    expectTree(insertBullets(outline('a\nb\nc'), { replaceIds: ['a', 'b'] }, forest, testCtx()), `
      [ ] x1:p
        x2:q
      c`);
  });
});

describe('takeBullets / placeBullets (moving between days)', () => {
  it('takes a bullet with its subtree; the cursor lands on what now sits in its place', () => {
    const res = takeBullets(outline(`
      a
      [ ] b
        b1
      c`), ['b'], testCtx());
    expectTree(res, 'a\nc');
    expect(show(res.taken)).toBe('[ ] b\n  b1');
    expect(res.cursor).toEqual({ id: 'c', offset: 0 });
  });

  it('takes a nested bullet; cursor falls back to the bullet above when nothing follows', () => {
    const res = takeBullets(outline('a\n  a1\n  a2'), ['a2'], testCtx());
    expectTree(res, 'a\n  a1');
    expect(res.cursor).toEqual({ id: 'a1', offset: 0 });
  });

  it('takes several, in top-to-bottom order whatever order the ids come in', () => {
    const res = takeBullets(outline('a\nb\n  b1\nc\nd'), ['c', 'b1', 'a'], testCtx());
    expectTree(res, 'b\nd');
    expect(res.taken.map((b) => b.id)).toEqual(['a', 'b1', 'c']);
    expect(res.cursor).toEqual({ id: 'b', offset: 0 });
  });

  it('leaves a blank task in a day it empties', () => {
    const res = takeBullets(outline('a\n  a1'), ['a'], testCtx());
    expectTree(res, '[ ] x1:');
    expect(res.cursor).toEqual({ id: 'x1', offset: 0 });
  });

  it('is null when the bullet is not in this day', () => {
    expect(takeBullets(outline('a'), ['zz'], testCtx())).toBeNull();
  });

  it('places at the top or the bottom, at the top level, keeping ids and fields', () => {
    const moved = outline('[x] m\n  m1');
    const top = placeBullets(outline('a\n  a1'), moved, 'top');
    expectTree(top, '[x] m\n  m1\na\n  a1');
    expect(top.tree[0]).toEqual(moved[0]);
    expect(top.cursor).toEqual({ id: 'm', offset: 0 });
    expectTree(placeBullets(outline('a'), moved, 'bottom'), 'a\n[x] m\n  m1');
  });

  it('replaces the blank bullet of an empty day, but not a blank among others', () => {
    expectTree(placeBullets(outline('[ ] e:'), outline('m'), 'top'), 'm');
    expectTree(placeBullets(outline('[ ] e:\na'), outline('m'), 'bottom'), '[ ] e:\na\nm');
  });
});

describe('purity', () => {
  it('never mutates its input', () => {
    const t = outline('a\n  b\nc');
    const snapshot = JSON.stringify(t);
    const ctx = testCtx();
    splitBullet(t, { id: 'b', offset: 0 }, ctx);
    takeBullets(t, ['b'], ctx);
    placeBullets(t, outline('m'), 'top');
    mergeBackward(t, { id: 'c', offset: 0 }, ctx);
    indent(t, { id: 'c', offset: 0 }, ctx);
    outdent(t, { id: 'b', offset: 0 }, ctx);
    moveUp(t, { id: 'c', offset: 0 }, ctx);
    deleteBullets(t, ['a'], ctx);
    insertBullets(t, { afterId: 'a' }, outline('z'), ctx);
    expect(JSON.stringify(t)).toBe(snapshot);
  });
});

describe('links through Enter and Backspace', () => {
  const L = (from, to, href = 'u') => ({ from, to, href });

  it('Enter splits links between the two halves (a link spanning the caret too)', () => {
    const t = outline('a:one two three');
    t[0].links = [L(0, 3, 'u1'), L(4, 9, 'u2')]; // "one", "two t"
    const res = splitBullet(t, { id: 'a', offset: 6 }, testCtx());
    const [a, b] = res.tree;
    expect([a.text, b.text]).toEqual(['one tw', 'o three']);
    expect(a.links).toEqual([L(0, 3, 'u1'), L(4, 6, 'u2')]);
    expect(b.links).toEqual([L(0, 3, 'u2')]);
  });

  it('Enter leaves no links on a half without any', () => {
    const t = outline('a:one two');
    t[0].links = [L(0, 3)];
    const [a, b] = splitBullet(t, { id: 'a', offset: 4 }, testCtx()).tree;
    expect(a.links).toEqual([L(0, 3)]);
    expect(b).not.toHaveProperty('links');
  });

  it('Backspace at the start joins links, shifting the second bullet’s', () => {
    const t = outline('a:ab\nb:cd');
    t[0].links = [L(0, 1, 'u1')];
    t[1].links = [L(1, 2, 'u2')];
    const res = mergeBackward(t, { id: 'b', offset: 0 }, testCtx());
    expect(res.tree[0].text).toBe('abcd');
    expect(res.tree[0].links).toEqual([L(0, 1, 'u1'), L(3, 4, 'u2')]);
  });
});

describe('bold / italic through Enter and Backspace', () => {
  const M = (from, to, type = 'bold') => ({ from, to, type });

  it('Enter splits a run between the two halves', () => {
    const t = outline('a:one two');
    t[0].marks = [M(2, 6), M(0, 1, 'italic')];
    const [a, b] = splitBullet(t, { id: 'a', offset: 4 }, testCtx()).tree;
    expect(a.marks).toEqual([M(0, 1, 'italic'), M(2, 4)]);
    expect(b.marks).toEqual([M(0, 2)]);
  });

  it('Backspace at the start joins two bold runs into one', () => {
    const t = outline('a:ab\nb:cd');
    t[0].marks = [M(1, 2)];
    t[1].marks = [M(0, 1)];
    const res = mergeBackward(t, { id: 'b', offset: 0 }, testCtx());
    expect(res.tree[0].marks).toEqual([M(1, 3)]);
    expect(res.tree[0]).not.toHaveProperty('links');
  });
});

describe('mentions through Enter and Backspace', () => {
  const P = (from, to, person = 'p_ella000001') => ({ from, to, person });

  it('Enter splits them between the two halves', () => {
    const t = outline('a:Ella and Sam');
    t[0].mentions = [P(0, 4), P(9, 12, 'p_sam0000001')];
    const [a, b] = splitBullet(t, { id: 'a', offset: 5 }, testCtx()).tree;
    expect(a.mentions).toEqual([P(0, 4)]);
    expect(b.mentions).toEqual([P(4, 7, 'p_sam0000001')]);
  });

  it('Backspace at the start joins them, shifting the second bullet’s', () => {
    const t = outline('a:Ella\nb: Sam');
    t[0].mentions = [P(0, 4)];
    t[1].mentions = [P(1, 4, 'p_sam0000001')];
    const res = mergeBackward(t, { id: 'b', offset: 0 }, testCtx());
    expect(res.tree[0].mentions).toEqual([P(0, 4), P(5, 8, 'p_sam0000001')]);
  });
});
