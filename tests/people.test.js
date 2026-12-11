import { describe, it, expect, vi } from 'vitest';
import { TextSelection } from 'prosemirror-state';
import { createPeopleDirectory, fits, rank, shortName, matchScore } from '../src/people/directory.js';
import { createMemoryStore } from '../src/storage/memory.js';
import { createDayState } from '../src/editor/editor.js';
import { posForCursor, docToTree } from '../src/editor/convert.js';
import * as C from '../src/editor/commands.js';
import { outline } from './helpers.js';

const T = '2026-11-01T00:00:00.000Z';
const person = (id, name, extra = {}) => ({ id, name, createdAt: T, updatedAt: T, mergedInto: null, ...extra });
const ELLA = person('p_ella000001', 'Ella Martinez');
const ALEX = person('p_alex000001', 'Alexandra Chen-Wong', { nickname: 'Alex' });
const SAM = person('p_sam0000001', 'Sam Lee');

describe('who fits what was typed after @', () => {
  it('the start of any word of the name or nickname, or of the whole name; ignoring case', () => {
    for (const q of ['', 'e', 'ella', 'mart', 'ella m']) expect(fits(ELLA, q), q).toBe(true);
    for (const q of ['lla', 'martinez x', 'sam']) expect(fits(ELLA, q), q).toBe(false);
    for (const q of ['alex', 'chen', 'wong', 'alexandra c']) expect(fits(ALEX, q), q).toBe(true);
  });

  it('the short name is the nickname, else the first word of the name', () => {
    expect(shortName(ELLA)).toBe('Ella');
    expect(shortName(ALEX)).toBe('Alex');
    expect(shortName(person('p_x00000001', '  Mary   Kate '))).toBe('Mary');
  });

  it('people mentioned before come first, most recently first; then everyone by name', () => {
    const dates = new Map([['p_sam0000001', '2026-11-02'], ['p_alex000001', '2026-12-01']]);
    expect(rank([SAM, ELLA, ALEX], dates).map((p) => p.id)).toEqual(['p_alex000001', 'p_sam0000001', 'p_ella000001']);
    expect(rank([SAM, ELLA, ALEX]).map((p) => p.name)).toEqual(['Alexandra Chen-Wong', 'Ella Martinez', 'Sam Lee']);
  });
});

describe('the people directory', () => {
  it('loads the list, matches, and follows merges', async () => {
    const old = person('p_old0000001', 'Ella', { mergedInto: 'p_ella000001' });
    const d = createPeopleDirectory({ store: createMemoryStore({ people: [ELLA, SAM, old] }) });
    expect(d.loaded).toBe(false);
    await d.load();
    expect(d.loaded).toBe(true);
    expect(d.match('el').map((p) => p.id)).toEqual(['p_ella000001']); // not the merged row
    expect(d.get('p_old0000001')).toEqual(ELLA);
    expect(d.get('p_nobody0001')).toBeNull();
  });

  it('a new person can be mentioned at once, and is saved in the background', async () => {
    const store = createMemoryStore();
    const d = createPeopleDirectory({ store });
    await d.load();
    const changes = vi.fn();
    d.onChange(changes);
    const zed = d.add(' Zed Ortiz ');
    expect(zed).toMatchObject({ id: expect.stringMatching(/^p_/), name: 'Zed Ortiz' });
    expect(d.get(zed.id)).toEqual(zed);
    expect(d.match('zed')).toEqual([zed]);
    expect(changes).toHaveBeenCalled();
    await vi.waitFor(async () => expect((await store.listPeople()).map((p) => p.id)).toEqual([zed.id]));
    // Once saved, still known (mentions of them stay mentions; ⌘K finds them).
    expect(d.get(zed.id)).toEqual(zed);
    expect(d.match('zed')).toEqual([zed]);
    expect(d.best('zed')).toEqual([zed]);
  });

  it('if the server can’t be reached, the next load sends the new person again', async () => {
    const store = createMemoryStore();
    const d = createPeopleDirectory({ store });
    await d.load();
    store.failNext(1);
    const zed = d.add('Zed');
    await new Promise((r) => setTimeout(r, 0));
    expect(await store.listPeople()).toEqual([]);
    expect(d.get(zed.id)).toEqual(zed); // still usable meanwhile
    await d.load();
    await vi.waitFor(async () => expect((await store.listPeople()).map((p) => p.id)).toEqual([zed.id]));
  });
});

describe('Backspace and mentions', () => {
  const nav = { exit: () => false, keydown: () => false, pointer: () => {} };
  const run = (state, cmd) => {
    let next = state;
    cmd(state, (tr) => { next = state.apply(tr); });
    return next;
  };
  function stateWith(text, mentions, offset) {
    const tree = outline(`a:${text}`);
    tree[0].mentions = mentions;
    const s = createDayState(tree, nav);
    return s.apply(s.tr.setSelection(TextSelection.create(s.doc, posForCursor(s.doc, { id: 'a', offset }))));
  }

  it('at the end of a mention, removes it whole (even with bold inside it)', () => {
    let s = stateWith('hi Ella there', [{ from: 3, to: 7, person: 'p_ella000001' }], 7);
    const tree = docToTree(s.doc);
    tree[0].marks = [{ from: 5, to: 7, type: 'bold' }];
    s = createDayState(tree, nav);
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, posForCursor(s.doc, { id: 'a', offset: 7 }))));
    s = run(s, C.backspace);
    expect(docToTree(s.doc)[0].text).toBe('hi  there');
  });

  it('inside a mention, or after plain text, it’s an ordinary Backspace', () => {
    const inside = stateWith('hi Ella', [{ from: 3, to: 7, person: 'p_ella000001' }], 5);
    expect(C.backspace(inside, () => {})).toBe(false); // left to the browser: one character
    const after = stateWith('hi Ella x', [{ from: 3, to: 7, person: 'p_ella000001' }], 9);
    expect(C.backspace(after, () => {})).toBe(false);
  });
});

describe('people in ⌘K', () => {
  it('scores: exactly a name, nickname or short name; the name starts with it; another word does', () => {
    expect(matchScore(ELLA, 'ella')).toBe(4);
    expect(matchScore(ALEX, 'alex')).toBe(4);
    expect(matchScore(ELLA, 'Ella Martinez')).toBe(4);
    expect(matchScore(ELLA, 'ella m')).toBe(3);
    expect(matchScore(ELLA, 'e')).toBe(3);
    expect(matchScore(ELLA, 'mart')).toBe(2);
    expect(matchScore(ELLA, 'm')).toBe(0); // one letter: only the start of the name
    expect(matchScore(ELLA, 'artinez')).toBe(0);
    expect(matchScore(ELLA, '')).toBe(0);
  });

  it('best matches first, then people mentioned lately, then by name; at most three', async () => {
    const people = [person('p_sam0000001', 'Sam Lee'), person('p_samo000001', 'Sam Ortiz'), person('p_samantha01', 'Samantha Green'), person('p_ross000001', 'Ross Samuels'), ELLA];
    const d = createPeopleDirectory({ store: createMemoryStore({ people }) });
    await d.load();
    expect(d.best('sam').map((p) => p.name)).toEqual(['Sam Lee', 'Sam Ortiz', 'Samantha Green']);
    expect(d.best('sam', new Map([['p_samo000001', '2026-12-01']])).map((p) => p.name)).toEqual(['Sam Ortiz', 'Sam Lee', 'Samantha Green']);
    expect(d.best('sam', new Map(), 10).map((p) => p.name)).toEqual(['Sam Lee', 'Sam Ortiz', 'Samantha Green', 'Ross Samuels']);
    expect(d.best('zzz')).toEqual([]);
  });
});
