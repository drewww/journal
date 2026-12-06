import { describe, it, expect } from 'vitest';
import { bulletsOf, searchBullets, matchRanges, queryTerms, createSearchIndex } from '../src/search/search.js';
import { createMemoryStore } from '../src/storage/memory.js';
import { formatShortDate } from '../src/week/dates.js';

const T = '2026-12-01T00:00:00.000Z';
let n = 0;
const node = (text, children = [], kind = 'note') => ({
  id: `n${++n}`, kind, text, created: T, updated: T, completed: kind === 'done' ? T : null, children,
});
const week = (id, days) => ({ schemaVersion: 1, week: id, days });

const W49 = week('2026-W49', {
  '2026-11-30': [node('Call the <strong>dentist</strong>', [], 'open'), node('groceries', [node('milk &amp; eggs')])],
  '2026-12-02': [node('Dentist at 3', [], 'done'), node('<a href="https://x.test">plan trip</a>')],
});
const W40 = week('2026-W40', { '2026-09-29': [node('dentist bill', [], 'open')] });

describe('bulletsOf', () => {
  it('flattens every day into plain-text entries, with ancestors and order', () => {
    const e = bulletsOf(W49);
    expect(e.map((x) => x.text)).toEqual(['Call the dentist', 'groceries', 'milk & eggs', 'Dentist at 3', 'plan trip']);
    const milk = e.find((x) => x.text === 'milk & eggs');
    expect(milk).toMatchObject({ week: '2026-W49', date: '2026-11-30', path: ['groceries'], order: 2, kind: 'note' });
  });
});

describe('searchBullets', () => {
  const all = [...bulletsOf(W40), ...bulletsOf(W49)];
  const texts = (q) => searchBullets(all, q).map((x) => x.text);

  it('is case-insensitive, newest day first, top to bottom within a day', () => {
    expect(texts('DENTIST')).toEqual(['Dentist at 3', 'Call the dentist', 'dentist bill']);
  });
  it('needs every word, in any order', () => {
    expect(texts('bill dentist')).toEqual(['dentist bill']);
    expect(texts('dentist zebra')).toEqual([]);
  });
  it('finds nothing for an empty query', () => {
    expect(texts('   ')).toEqual([]);
  });
  it('searches the text, not the markup', () => {
    expect(texts('strong')).toEqual([]);
    expect(texts('x.test')).toEqual([]);
    expect(texts('&')).toEqual(['milk & eggs']);
  });
});

describe('matchRanges', () => {
  it('marks every occurrence of each word, merging overlaps', () => {
    expect(matchRanges('Dentist dentist', 'dent')).toEqual([[0, 4], [8, 12]]);
    expect(matchRanges('abcdef', 'abc cde')).toEqual([[0, 5]]);
    expect(matchRanges('abc', '')).toEqual([]);
  });
  it('queryTerms drops repeats and blanks', () => {
    expect(queryTerms('  A a  b ')).toEqual(['a', 'b']);
  });
});

describe('createSearchIndex', () => {
  it('loads every week, then only the ones that changed', async () => {
    const store = createMemoryStore({ seed: { '2026-W49': W49, '2026-W40': W40 } });
    const asked = [];
    const counting = { ...store, getWeeks: (ids) => { asked.push(ids); return store.getWeeks(ids); } };
    const index = createSearchIndex({ store: counting });
    expect(index.loaded).toBe(false);
    await index.load();
    expect(asked).toEqual([['2026-W49', '2026-W40']]);
    expect(index.search('dentist').length).toBe(3);

    const changed = week('2026-W40', { '2026-09-29': [node('paid it')] });
    await store.putWeek('2026-W40', changed, 1);
    await index.load();
    expect(asked.at(-1)).toEqual(['2026-W40']);
    await index.load();
    expect(asked).toHaveLength(2); // nothing changed: nothing fetched
    expect(index.search('dentist').length).toBe(2);
    expect(index.search('paid').length).toBe(1);
  });

  it('searches the open week as it is on the page', async () => {
    const store = createMemoryStore({ seed: { '2026-W49': W49 } });
    let live = week('2026-W49', { '2026-12-02': [node('unsaved dentist note')] });
    const index = createSearchIndex({ store, liveDoc: () => live });
    await index.load();
    expect(index.search('dentist').map((x) => x.text)).toEqual(['unsaved dentist note']);
    live = null;
    expect(index.search('dentist').length).toBe(2);
  });

  it('shares one load between calls, and reports a failed one', async () => {
    const store = createMemoryStore({ seed: { '2026-W49': W49, '2026-W40': W40 } });
    const index = createSearchIndex({ store });
    const a = index.load();
    expect(index.load()).toBe(a);
    await a;
    const flaky = { listWeeks: () => Promise.resolve([{ id: '2026-W41', version: 1 }]), getWeeks: () => Promise.reject(new Error('offline')) };
    await expect(createSearchIndex({ store: flaky }).load()).rejects.toThrow('offline');
  });
});

describe('formatShortDate', () => {
  it('adds the year only when it is not this year', () => {
    expect(formatShortDate('2026-12-02', '2026-12-06')).toBe('Wed, Dec 2');
    expect(formatShortDate('2025-12-02', '2026-12-06')).toBe('Tue, Dec 2, 2025');
  });
});
