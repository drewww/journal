import { describe, it, expect } from 'vitest';
import { findBullets, addToTop, removeBullets } from '../src/week/move.js';
import { validateWeek } from '../src/week/format.js';

const T = '2026-12-01T00:00:00.000Z';
const n = (id, children = [], kind = 'open') =>
  ({ id, kind, text: id, created: T, updated: T, completed: null, children });

const lastWeek = () => ({
  schemaVersion: 1,
  week: '2026-W48',
  days: {
    '2026-11-23': [n('mon1'), n('mon2', [n('mon2a')])],
    '2026-11-27': [n('fri1', [n('fri1a')])],
  },
});
const thisWeek = () => ({
  schemaVersion: 1,
  week: '2026-W49',
  days: { '2026-12-02': [n('wed1')] },
});

describe('moving bullets between weeks', () => {
  it('finds bullets with their subtrees, newest day first, as copies', () => {
    const doc = lastWeek();
    const found = findBullets(doc, ['mon2', 'fri1']);
    expect(found.map((b) => b.id)).toEqual(['fri1', 'mon2']);
    expect(found[1].children[0].id).toBe('mon2a');
    found[0].text = 'changed';
    expect(doc.days['2026-11-27'][0].text).toBe('fri1');
  });

  it('adds to the top of a day, keeping every stored field', () => {
    const moved = findBullets(lastWeek(), ['mon2']);
    const out = addToTop(thisWeek(), '2026-12-02', moved);
    expect(out.days['2026-12-02'].map((b) => b.id)).toEqual(['mon2', 'wed1']);
    expect(out.days['2026-12-02'][0]).toEqual(lastWeek().days['2026-11-23'][1]);
    expect(validateWeek(out, '2026-W49')).toEqual([]);
  });

  it('adds to a day that has nothing yet', () => {
    const out = addToTop(thisWeek(), '2026-12-03', [n('x')]);
    expect(out.days['2026-12-03'].map((b) => b.id)).toEqual(['x']);
  });

  it('adding twice is harmless (a retried move never duplicates ids)', () => {
    const moved = findBullets(lastWeek(), ['mon2']);
    const once = addToTop(thisWeek(), '2026-12-02', moved);
    expect(addToTop(once, '2026-12-02', moved)).toEqual(once);
  });

  it('removes bullets with their subtrees, at any depth, dropping emptied days', () => {
    const out = removeBullets(lastWeek(), ['fri1', 'mon2a']);
    expect(out.days).toEqual({ '2026-11-23': [n('mon1'), n('mon2')] });
    expect(removeBullets(out, ['fri1', 'mon2a'])).toEqual(out);
    expect(validateWeek(out, '2026-W48')).toEqual([]);
  });

  it('never changes its inputs', () => {
    const a = lastWeek();
    const b = thisWeek();
    addToTop(b, '2026-12-02', findBullets(a, ['mon1']));
    removeBullets(a, ['mon1']);
    expect(a).toEqual(lastWeek());
    expect(b).toEqual(thisWeek());
  });
});
