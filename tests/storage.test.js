import { describe, it, expect } from 'vitest';
import { storageContract, sampleWeek } from './storage-contract.js';
import { createMemoryStore } from '../src/storage/memory.js';
import { exportAll, weeksToMarkdown } from '../src/export/export.js';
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

describe('export', () => {
  async function filledStore() {
    const s = createMemoryStore();
    await s.putWeek('2026-W48', { schemaVersion: 1, week: '2026-W48', days: { '2026-11-25': [] } }, 0);
    await s.putWeek('2026-W49', sampleWeek('2026-W49', 'a &lt; b'), 0);
    await s.putWeek('2026-W49', sampleWeek('2026-W49', 'a &lt; b, edited'), 1);
    return s;
  }

  it('exports every saved week, newest first, with its version', async () => {
    const original = await filledStore();
    const { json } = await exportAll(original, 'NOW');
    const data = JSON.parse(json);
    expect(data).toMatchObject({ format: 'journal-export', exportVersion: 1, exportedAt: 'NOW' });
    expect(data.weeks.map((w) => [w.id, w.version])).toEqual([['2026-W49', 2], ['2026-W48', 1]]);
    for (const { id, doc } of data.weeks) expect(doc).toEqual((await original.getWeek(id)).doc);
  });

  it('exports the people too', async () => {
    const s = await filledStore();
    await s.addPerson({ id: 'p_ella000001', name: 'Ella' });
    const data = JSON.parse((await exportAll(s, 'NOW')).json);
    expect(data.people).toEqual(await s.listPeople());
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
