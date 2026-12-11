import { describe, it, expect } from 'vitest';
import { mentionedBullets, monthLabel, placeOf, putBack } from '../src/people/mentioned.js';

const T = '2026-12-01T00:00:00.000Z';
const n = (id, text, children = []) => ({ id, kind: 'note', text, created: T, updated: T, completed: null, children });
const ella = (name = 'Ella') => `<span data-person="p_ella000001">${name}</span>`;

const W49 = {
  schemaVersion: 1, week: '2026-W49',
  days: {
    '2026-12-02': [
      n('a', `Meet with ${ella()}`, [n('a1', 'notes'), n('a2', `more ${ella()}`)]),
      n('b', 'Planning', [n('b1', `ask ${ella()}`)]),
      n('c', 'nothing'),
    ],
    '2026-11-30': [n('d', `lunch w/ <span data-person="p_old0000001">E</span>`)],
  },
};
const W45 = { schemaVersion: 1, week: '2026-W45', days: { '2026-11-03': [n('e', `${ella()} &amp; me`)] } };
const resolve = (id) => (id === 'p_old0000001' ? { id: 'p_ella000001' } : { id });

describe('the bullets that mention someone', () => {
  it('newest day first, each with its children (not listed again), parents as a breadcrumb; merged ids count', () => {
    const got = mentionedBullets([{ id: '2026-W45', version: 2, doc: W45 }, { id: '2026-W49', version: 5, doc: W49 }, { id: '2026-W40', version: 1, doc: null }], 'p_ella000001', resolve);
    expect(got.map((m) => [m.date, m.node.id, m.path, m.week, m.version])).toEqual([
      ['2026-12-02', 'a', [], '2026-W49', 5],
      ['2026-12-02', 'b1', ['Planning'], '2026-W49', 5],
      ['2026-11-30', 'd', [], '2026-W49', 5],
      ['2026-11-03', 'e', [], '2026-W45', 2],
    ]);
    expect(got[0].node.children.map((c) => c.id)).toEqual(['a1', 'a2']);
    expect(mentionedBullets([{ id: '2026-W49', version: 1, doc: W49 }], 'p_sam0000001')).toEqual([]);
  });

  it('labels months', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(monthLabel('2027-01')).toBe('January 2027');
  });
});

describe('putting an edited card back in its week', () => {
  it('replaces the bullet where it is, at any depth, with what the card holds now', () => {
    const place = placeOf(W49, '2026-12-02', 'b1');
    expect(place).toEqual({ ids: ['b1'], date: '2026-12-02', parentId: 'b', index: 0 });
    const { doc, place: next } = putBack(W49, place, [n('b1', 'ask Ella, edited'), n('new', 'added by Enter')]);
    expect(doc.days['2026-12-02'][1].children.map((c) => [c.id, c.text])).toEqual([['b1', 'ask Ella, edited'], ['new', 'added by Enter']]);
    expect(next.ids).toEqual(['b1', 'new']);
    expect(W49.days['2026-12-02'][1].children).toHaveLength(1); // the original is untouched
  });

  it('an emptied card is taken out; typing in it again puts it back in the same spot', () => {
    let { doc, place } = putBack(W49, placeOf(W49, '2026-12-02', 'a'), []);
    expect(doc.days['2026-12-02'].map((x) => x.id)).toEqual(['b', 'c']);
    ({ doc, place } = putBack(doc, place, [n('z', 'again')]));
    expect(doc.days['2026-12-02'].map((x) => x.id)).toEqual(['z', 'b', 'c']);
    expect(place.ids).toEqual(['z']);
  });

  it('a bullet whose top id changed (merged away) is still found by the rest of its ids', () => {
    let { doc, place } = putBack(W49, placeOf(W49, '2026-11-30', 'd'), [n('d', 'one'), n('d2', 'two')]);
    ({ doc } = putBack(doc, { ...place, ids: ['d', 'd2'] }, [n('d2', 'onetwo')]));
    expect(doc.days['2026-11-30'].map((x) => [x.id, x.text])).toEqual([['d2', 'onetwo']]);
  });

  it('drops a day that ends up empty', () => {
    const { doc } = putBack(W49, placeOf(W49, '2026-11-30', 'd'), []);
    expect(doc.days['2026-11-30']).toBeUndefined();
  });
});
