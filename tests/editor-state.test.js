// Editor-level tests that run on ProseMirror state (no browser):
//  - every command's undo restores the exact previous document (T6-style)
//  - T11: editor ↔ week JSON round-trips losslessly
//  - T12: 500 random operations never produce duplicate/missing ids or
//         created > updated
import { describe, it, expect, beforeEach } from 'vitest';
import { TextSelection, AllSelection } from 'prosemirror-state';
import { undo, redo } from 'prosemirror-history';
import { createDayState } from '../src/editor/editor.js';
import * as C from '../src/editor/commands.js';
import { docToTree, treeToDoc, posForCursor } from '../src/editor/convert.js';
import { flatten, insertBullets } from '../src/editor/tree.js';
import { dayToJSON, dayFromJSON } from '../src/week/serialize.js';
import { blockRoots } from '../src/editor/blockselect.js';
import { schema } from '../src/editor/schema.js';
import { outline, testCtx } from './helpers.js';

const nav = { exit: () => false, keydown: () => false, pointer: () => {} };

let ctx;
beforeEach(() => {
  ctx = testCtx();
  C.setCtxFactory(() => ctx);
});

const run = (state, cmd) => {
  let next = state;
  cmd(state, (tr) => { next = state.apply(tr); });
  return next;
};

const at = (state, id, offset) =>
  state.apply(state.tr.setSelection(TextSelection.create(state.doc, posForCursor(state.doc, { id, offset }))));

const withTimes = (tree) => tree.map((b) => ({
  ...b,
  created: '2026-01-01T00:00:00.000Z',
  completed: b.completed && '2026-01-01T00:00:00.000Z',
  children: withTimes(b.children),
}));

const sample = () => withTimes(outline(`
  [ ] a:alpha
    b:bravo
      [x] c:charlie
    d:delta
  [ ] e:echo
    f:foxtrot
  g:golf`));

describe('undo restores exactly', () => {
  const cases = [
    ['split mid-text', 'b', 2, C.enter],
    ['split at end of parent', 'a', 5, C.enter],
    ['merge backward', 'e', 0, C.backspace],
    ['merge forward', 'd', 5, C.del],
    ['indent', 'e', 0, C.indent],
    ['outdent', 'b', 0, C.outdent],
    ['move up', 'e', 0, C.moveUp],
    ['move down', 'b', 0, C.moveDown],
    ['toggle task', 'b', 0, C.toggleTask],
    ['toggle done', 'a', 0, C.toggleDone],
  ];
  for (const [name, id, offset, cmd] of cases) {
    it(name, () => {
      const start = at(createDayState(sample(), nav), id, offset);
      const changed = run(start, cmd);
      expect(changed.doc.eq(start.doc)).toBe(false);
      const undone = run(changed, undo);
      expect(undone.doc.eq(start.doc)).toBe(true);
      expect(run(undone, redo).doc.eq(changed.doc)).toBe(true);
    });
  }

  it('block delete', () => {
    let s = createDayState(sample(), nav);
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc,
      posForCursor(s.doc, { id: 'b', offset: 2 }), posForCursor(s.doc, { id: 'e', offset: 1 }))));
    expect(blockRoots(s).map((r) => r.id)).toEqual(['b', 'd', 'e']);
    const changed = run(s, C.deleteBlock);
    expect(flatten(docToTree(changed.doc)).map((f) => f.node.id)).toEqual(['a', 'g']);
    expect(run(changed, undo).doc.eq(s.doc)).toBe(true);
  });

  it('caret stays in place when toggling a checkbox elsewhere', () => {
    const s = at(createDayState(sample(), nav), 'g', 2);
    const changed = run(s, C.setKinds((k) => (k === 'open' ? 'done' : k), ['e']));
    expect(changed.selection.head).toBe(s.selection.head);
  });
});

// ---------------------------------------------------------------------------

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function checkInvariants(state, prevJSON) {
  state.doc.check(); // schema-valid
  const tree = docToTree(state.doc);
  const ids = flatten(tree).map((f) => f.node.id);
  expect(ids.every(Boolean)).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);

  const json = dayToJSON(tree, prevJSON, ctx.now());
  for (const { node } of flatten(json)) {
    expect(node.created <= node.updated).toBe(true);
    expect(node.kind === 'done').toBe(node.completed != null);
  }
  // T11: lossless round-trip (a lone blank bullet is stored as [] by design)
  if (json.length) expect(treeToDoc(dayFromJSON(json, ctx)).eq(state.doc)).toBe(true);
  return json;
}

describe('fuzz (T12)', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    it(`seed ${seed}: 500 random operations keep the outline consistent`, () => {
      const rand = mulberry32(seed);
      const pick = (arr) => arr[Math.floor(rand() * arr.length)];
      let state = createDayState(sample(), nav);
      let json = dayToJSON(docToTree(state.doc), [], ctx.now());

      const commands = [
        C.enter, C.backspace, C.del, C.indent, C.outdent, C.moveUp, C.moveDown,
        C.toggleTask, C.toggleDone, C.toggleCollapse, undo, redo, 'type', 'block-delete', 'block-paste', 'select-all-delete',
      ];
      for (let i = 0; i < 500; i++) {
        const bullets = flatten(docToTree(state.doc));
        const target = pick(bullets).node;
        const offset = Math.floor(rand() * (target.text.length + 1));
        state = at(state, target.id, rand() < 0.4 ? 0 : rand() < 0.5 ? target.text.length : offset);

        const op = pick(commands);
        if (op === 'type') {
          state = state.apply(state.tr.insertText(pick(['x', 'hello ', '<&>'])));
        } else if (op === 'block-delete' || op === 'block-paste') {
          const other = pick(bullets).node;
          const a = posForCursor(state.doc, { id: target.id, offset: 0 });
          const b = posForCursor(state.doc, { id: other.id, offset: other.text.length });
          state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, Math.min(a, b), Math.max(a, b))));
          if (op === 'block-delete') state = run(state, C.deleteBlock);
          else {
            const forest = withTimes(outline('[ ] p:pasted\n  q:child'));
            const roots = blockRoots(state).map((r) => r.id);
            const where = roots.length > 1 ? { replaceIds: roots } : { afterId: target.id };
            state = run(state, (s, d) => C.applyTreeResult(s, d, insertBullets(docToTree(s.doc), where, forest, ctx)));
          }
        } else if (op === 'select-all-delete') {
          state = state.apply(state.tr.setSelection(new AllSelection(state.doc)));
          state = run(state, C.deleteBlock);
        } else {
          state = run(state, op);
        }
        json = checkInvariants(state, json);
        // The caret is never left inside a collapsed bullet's hidden children.
        if (state.selection instanceof TextSelection) expect(C.hiddenDepth(state.selection.$head)).toBe(-1);
      }
    });
  }
});

describe('schema', () => {
  it('rejects a bullet without a paragraph', () => {
    expect(() => schema.nodes.bullet.createChecked({}, [])).toThrow();
  });
});

describe('bold / italic (⌘B / ⌘I)', () => {
  const select = (state, a, b) => {
    const from = posForCursor(state.doc, a);
    const to = posForCursor(state.doc, b);
    return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
  };

  it('toggles on the selected text, and back off', () => {
    let s = select(createDayState(outline('a:one two'), nav), { id: 'a', offset: 4 }, { id: 'a', offset: 7 });
    s = run(s, C.toggleStyle('bold'));
    expect(docToTree(s.doc)[0].marks).toEqual([{ from: 4, to: 7, type: 'bold' }]);
    s = run(s, C.toggleStyle('bold'));
    expect(docToTree(s.doc)[0]).not.toHaveProperty('marks');
  });

  it('with just a caret, what is typed next is italic', () => {
    let s = at(createDayState(outline('a:one'), nav), 'a', 3);
    s = run(s, C.toggleStyle('italic'));
    s = s.apply(s.tr.insertText('!'));
    expect(docToTree(s.doc)[0].marks).toEqual([{ from: 3, to: 4, type: 'italic' }]);
  });

  it('whole bullets selected: all of each one, then off again', () => {
    let s = createDayState(outline('a:one\n  b:two\nc:three'), nav);
    s = select(s, { id: 'a', offset: 1 }, { id: 'c', offset: 0 });
    s = run(s, C.toggleStyle('bold'));
    const tree = docToTree(s.doc);
    expect(tree[0].marks).toEqual([{ from: 0, to: 3, type: 'bold' }]);
    expect(tree[0].children[0].marks).toEqual([{ from: 0, to: 3, type: 'bold' }]);
    expect(tree[1].marks).toEqual([{ from: 0, to: 5, type: 'bold' }]);
    s = run(s, C.toggleStyle('bold'));
    expect(JSON.stringify(docToTree(s.doc))).not.toContain('marks');
  });
});
