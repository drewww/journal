import { describe, it, expect } from 'vitest';
import { storageContract, sampleWeek } from './storage-contract.js';
import { createMemoryStore } from '../src/storage/memory.js';
import { exportAll, importAll, weeksToMarkdown } from '../src/export/export.js';
import { validateWeek } from '../src/week/format.js';

storageContract('memory', () => createMemoryStore());

describe('memory store specifics', () => {
  it('can simulate failures for the next n calls', async () => {
    const s = createMemoryStore();
    s.failNext(2);
    await expect(s.getWeek('2026-W49')).rejects.toThrow('simulated');
    await expect(s.putWeek('2026-W49', sampleWeek(), 0)).rejects.toThrow('simulated');
    expect(await s.putWeek('2026-W49', sampleWeek(), 0)).toEqual({ ok: true, version: 1 });
  });

  it('validates its seed', () => {
    expect(() => createMemoryStore({ seed: { '2026-W49': sampleWeek('2026-W48') } })).toThrow();
  });
});

describe('validateWeek', () => {
  it('accepts a good week and an empty one', () => {
    expect(validateWeek(sampleWeek(), '2026-W49')).toEqual([]);
    expect(validateWeek({ schemaVersion: 1, week: '2026-W53', days: {} })).toEqual([]);
  });

  it('reports every problem with a path', () => {
    const doc = sampleWeek();
    doc.days['2026-12-02'][0].children[0].kind = 'maybe';
    doc.days['2026-12-02'][0].updated = 5;
    expect(validateWeek(doc)).toEqual([
      '2026-12-02[0]: updated must be a string',
      '2026-12-02[0][0]: bad kind "maybe"',
    ]);
  });
});

describe('export / import', () => {
  async function filledStore() {
    const s = createMemoryStore();
    await s.putWeek('2026-W48', { schemaVersion: 1, week: '2026-W48', days: { '2026-11-25': [] } }, 0);
    await s.putWeek('2026-W49', sampleWeek('2026-W49', 'a &lt; b'), 0);
    await s.putWeek('2026-W49', sampleWeek('2026-W49', 'a &lt; b, edited'), 1);
    return s;
  }

  it('round-trips: export → import into an empty store → identical weeks', async () => {
    const original = await filledStore();
    const { json } = await exportAll(original, 'NOW');
    const copy = createMemoryStore();
    expect(await importAll(copy, json)).toBe(2);
    for (const id of ['2026-W48', '2026-W49']) {
      expect((await copy.getWeek(id)).doc).toEqual((await original.getWeek(id)).doc);
    }
    expect(JSON.parse(json)).toMatchObject({ format: 'journal-export', exportVersion: 1, exportedAt: 'NOW' });
  });

  it('refuses to import over existing weeks, and refuses invalid files up front', async () => {
    const s = await filledStore();
    const { json } = await exportAll(s);
    await expect(importAll(s, json)).rejects.toThrow('already exists');

    const empty = createMemoryStore();
    const broken = JSON.parse(json);
    broken.weeks.find((w) => w.id === '2026-W49').doc.days['2026-12-02'][0].kind = 'nope';
    await expect(importAll(empty, broken)).rejects.toThrow('Invalid week');
    expect(await empty.listWeeks()).toEqual([]); // nothing half-imported
    await expect(importAll(empty, '{"hello":1}')).rejects.toThrow('Not a journal export');
  });

  it('writes nothing if any target week already exists', async () => {
    const { json } = await exportAll(await filledStore());
    const partial = createMemoryStore();
    await partial.putWeek('2026-W48', { schemaVersion: 1, week: '2026-W48', days: {} }, 0); // the *second* week in the file
    await expect(importAll(partial, json)).rejects.toThrow('2026-W48 already exists');
    expect((await partial.getWeek('2026-W49')).version).toBe(0);
  });

  it('renders readable markdown, newest first, skipping empty days', () => {
    const md = weeksToMarkdown([sampleWeek('2026-W49', 'Call the bank re: wire &lt; $10k &amp; limits')]);
    expect(md).toBe([
      '# 2026-W49 · Nov 30 – Dec 6, 2026',
      '',
      '## Wednesday, Dec 2',
      '',
      '- [ ] Call the bank re: wire < $10k & limits',
      '  - child',
      '',
    ].join('\n'));
  });
});
