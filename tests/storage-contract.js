// The storage contract: every backend must pass this suite.
//   storageContract('memory', () => createMemoryStore())
//   storageContract('server', () => createHttpStore(...))   ← M3
//
// `makeStore()` must return a fresh, empty store each time.

import { describe, it, expect } from 'vitest';
import { InvalidWeekError } from '../src/week/format.js';
import { InvalidPersonError } from '../src/people/people.js';

const T = '2026-12-02T16:00:00.000Z';
const node = (id, text, extra = {}) => ({
  id, kind: 'note', text, created: T, updated: T, completed: null, children: [], ...extra,
});
export const sampleWeek = (week = '2026-W49', text = 'hello') => ({
  schemaVersion: 1,
  week,
  days: {
    '2026-12-02': [node('a', text, { kind: 'open', children: [node('b', 'child')] })],
    '2026-11-30': [],
  },
});

export function storageContract(name, makeStore) {
  describe(`storage contract: ${name}`, () => {
    it('an unsaved week is { doc: null, version: 0 }', async () => {
      const s = await makeStore();
      expect(await s.getWeek('2026-W49')).toEqual({ doc: null, version: 0 });
    });

    it('first save needs baseVersion 0 and returns version 1; get returns it', async () => {
      const s = await makeStore();
      expect(await s.putWeek('2026-W49', sampleWeek(), 0)).toEqual({ ok: true, version: 1 });
      expect(await s.getWeek('2026-W49')).toEqual({ doc: sampleWeek(), version: 1 });
    });

    it('each successful save increments the version', async () => {
      const s = await makeStore();
      let v = 0;
      for (let i = 1; i <= 3; i++) {
        const res = await s.putWeek('2026-W49', sampleWeek('2026-W49', `v${i}`), v);
        expect(res).toEqual({ ok: true, version: i });
        v = res.version;
      }
      expect((await s.getWeek('2026-W49')).doc.days['2026-12-02'][0].text).toBe('v3');
    });

    it('a stale baseVersion is a conflict, returns the current doc, and writes nothing', async () => {
      const s = await makeStore();
      await s.putWeek('2026-W49', sampleWeek('2026-W49', 'one'), 0);
      await s.putWeek('2026-W49', sampleWeek('2026-W49', 'two'), 1);
      const res = await s.putWeek('2026-W49', sampleWeek('2026-W49', 'stale'), 1);
      expect(res).toEqual({ ok: false, conflict: true, doc: sampleWeek('2026-W49', 'two'), version: 2 });
      expect(await s.getWeek('2026-W49')).toEqual({ doc: sampleWeek('2026-W49', 'two'), version: 2 });
    });

    it('baseVersion 0 on an existing week is a conflict', async () => {
      const s = await makeStore();
      await s.putWeek('2026-W49', sampleWeek(), 0);
      const res = await s.putWeek('2026-W49', sampleWeek('2026-W49', 'other device'), 0);
      expect(res).toMatchObject({ ok: false, conflict: true, version: 1 });
    });

    it('a baseVersion ahead of the store is a conflict too', async () => {
      const s = await makeStore();
      expect(await s.putWeek('2026-W49', sampleWeek(), 5)).toEqual({ ok: false, conflict: true, doc: null, version: 0 });
    });

    it('of two concurrent saves from the same base, exactly one wins', async () => {
      const s = await makeStore();
      const results = await Promise.all([
        s.putWeek('2026-W49', sampleWeek('2026-W49', 'laptop'), 0),
        s.putWeek('2026-W49', sampleWeek('2026-W49', 'phone'), 0),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => r.conflict)).toHaveLength(1);
      const winner = results[0].ok ? 'laptop' : 'phone';
      expect((await s.getWeek('2026-W49')).doc.days['2026-12-02'][0].text).toBe(winner);
    });

    it('weeks are independent', async () => {
      const s = await makeStore();
      await s.putWeek('2026-W49', sampleWeek('2026-W49', 'this week'), 0);
      expect(await s.getWeek('2026-W48')).toEqual({ doc: null, version: 0 });
      const lastWeek = { schemaVersion: 1, week: '2026-W48', days: { '2026-11-23': [node('z', 'last week')] } };
      expect(await s.putWeek('2026-W48', lastWeek, 0)).toEqual({ ok: true, version: 1 });
      expect((await s.getWeek('2026-W49')).version).toBe(1);
    });

    it('lists saved weeks, newest first, with versions', async () => {
      const s = await makeStore();
      await s.putWeek('2026-W48', { schemaVersion: 1, week: '2026-W48', days: {} }, 0);
      await s.putWeek('2026-W49', sampleWeek(), 0);
      await s.putWeek('2026-W49', sampleWeek('2026-W49', 'again'), 1);
      const list = await s.listWeeks();
      expect(list.map((w) => [w.id, w.version])).toEqual([['2026-W49', 2], ['2026-W48', 1]]);
      expect(list.every((w) => typeof w.updatedAt === 'string')).toBe(true);
    });

    it('gets several weeks at once, in the order asked, unsaved ones included', async () => {
      const s = await makeStore();
      const last = { schemaVersion: 1, week: '2026-W48', days: { '2026-11-23': [node('z', 'last week')] } };
      await s.putWeek('2026-W48', last, 0);
      await s.putWeek('2026-W49', sampleWeek(), 0);
      await s.putWeek('2026-W49', sampleWeek('2026-W49', 'again'), 1);
      expect(await s.getWeeks(['2026-W48', '2026-W47', '2026-W49'])).toEqual([
        { id: '2026-W48', doc: last, version: 1 },
        { id: '2026-W47', doc: null, version: 0 },
        { id: '2026-W49', doc: sampleWeek('2026-W49', 'again'), version: 2 },
      ]);
      expect(await s.getWeeks([])).toEqual([]);
      await expect(s.getWeeks(['2026-W49', '../etc/passwd'])).rejects.toThrow();
    });

    it('gets more weeks than fit in one request', async () => {
      const s = await makeStore();
      await s.putWeek('2026-W49', sampleWeek(), 0);
      const ids = [];
      for (let y = 2024; y <= 2026; y++) for (let w = 1; w <= 52; w++) ids.push(`${y}-W${String(w).padStart(2, '0')}`);
      const got = await s.getWeeks(ids); // 156 weeks
      expect(got.map((w) => w.id)).toEqual(ids);
      expect(got.filter((w) => w.doc).map((w) => w.id)).toEqual(['2026-W49']);
    });

    it('never shares objects with the caller', async () => {
      const s = await makeStore();
      const mine = sampleWeek();
      await s.putWeek('2026-W49', mine, 0);
      mine.days['2026-12-02'][0].text = 'mutated after save';
      const got = (await s.getWeek('2026-W49')).doc;
      expect(got.days['2026-12-02'][0].text).toBe('hello');
      got.days['2026-12-02'][0].text = 'mutated after get';
      expect((await s.getWeek('2026-W49')).doc.days['2026-12-02'][0].text).toBe('hello');
    });

    it('rejects invalid docs and writes nothing', async () => {
      const s = await makeStore();
      const bad = [
        ['wrong week', sampleWeek('2026-W48')],
        ['day outside week', { schemaVersion: 1, week: '2026-W49', days: { '2026-12-25': [] } }],
        ['bad kind', { schemaVersion: 1, week: '2026-W49', days: { '2026-12-02': [node('a', 'x', { kind: 'todo' })] } }],
        ['duplicate id', { schemaVersion: 1, week: '2026-W49', days: { '2026-12-02': [node('a', 'x'), node('a', 'y')] } }],
        ['missing children', { schemaVersion: 1, week: '2026-W49', days: { '2026-12-02': [{ ...node('a', 'x'), children: undefined }] } }],
        ['future schema', { ...sampleWeek(), schemaVersion: 2 }],
      ];
      for (const [label, doc] of bad) {
        await expect(s.putWeek('2026-W49', doc, 0), label).rejects.toBeInstanceOf(InvalidWeekError);
      }
      expect(await s.getWeek('2026-W49')).toEqual({ doc: null, version: 0 });
    });

    it('rejects malformed week ids', async () => {
      const s = await makeStore();
      await expect(s.getWeek('../etc/passwd')).rejects.toThrow();
      await expect(s.putWeek('2026-W99', sampleWeek(), 0)).rejects.toThrow();
    });

    it('round-trips awkward text exactly (HTML-escaped, unicode, emoji, long)', async () => {
      const s = await makeStore();
      const text = 'a &lt;b&gt; &amp; "quotes" \'single\' — café 日本語 🎉 ' + 'x'.repeat(5000);
      await s.putWeek('2026-W49', sampleWeek('2026-W49', text), 0);
      expect((await s.getWeek('2026-W49')).doc.days['2026-12-02'][0].text).toBe(text);
    });

    it('round-trips a busy week (7 days × 50 bullets, nested)', async () => {
      const s = await makeStore();
      let n = 0;
      const day = () => Array.from({ length: 25 }, () => node(`n${++n}`, `bullet ${n}`, { children: [node(`n${++n}`, `child ${n}`)] }));
      const doc = { schemaVersion: 1, week: '2026-W48', days: {} };
      for (const d of ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']) doc.days[d] = day();
      await s.putWeek('2026-W48', doc, 0);
      expect((await s.getWeek('2026-W48')).doc).toEqual(doc);
    });
  });

  describe(`people: ${name}`, () => {
    it('starts with nobody', async () => {
      const s = await makeStore();
      expect(await s.listPeople()).toEqual([]);
    });

    it('adds people, and lists them by name ignoring case, with their times', async () => {
      const s = await makeStore();
      expect(await s.addPerson({ id: 'p_ella000001', name: 'ella Martinez' })).toEqual({ created: true });
      expect(await s.addPerson({ id: 'p_sam0000001', name: '  Sam Lee ' })).toEqual({ created: true });
      expect(await s.addPerson({ id: 'p_ada0000001', name: 'Ada Ng' })).toEqual({ created: true });
      const people = await s.listPeople();
      expect(people.map((p) => [p.id, p.name])).toEqual([
        ['p_ada0000001', 'Ada Ng'], ['p_ella000001', 'ella Martinez'], ['p_sam0000001', 'Sam Lee'], // trimmed
      ]);
      for (const p of people) {
        expect(p.createdAt).toMatch(/^\d{4}-\d\d-\d\dT/);
        expect(p.updatedAt).toBe(p.createdAt);
        expect(p.mergedInto).toBeNull();
      }
    });

    it('adding an id that exists changes nothing (sending it twice is harmless)', async () => {
      const s = await makeStore();
      await s.addPerson({ id: 'p_priya00001', name: 'Priya' });
      const before = await s.listPeople();
      expect(await s.addPerson({ id: 'p_priya00001', name: 'Someone else' })).toEqual({ created: false });
      expect(await s.listPeople()).toEqual(before);
    });

    it('rejects a bad id or an empty name, and adds nothing', async () => {
      const s = await makeStore();
      await expect(s.addPerson({ id: 'ella', name: 'Ella' })).rejects.toThrow(InvalidPersonError);
      await expect(s.addPerson({ id: 'p_ella000001', name: '  ' })).rejects.toThrow(InvalidPersonError);
      await expect(s.addPerson({ id: 'p_ella000001', name: 'x'.repeat(201) })).rejects.toThrow(InvalidPersonError);
      expect(await s.listPeople()).toEqual([]);
    });

    it('never shares objects with the caller', async () => {
      const s = await makeStore();
      await s.addPerson({ id: 'p_ella000001', name: 'Ella' });
      (await s.listPeople())[0].name = 'changed';
      expect((await s.listPeople())[0].name).toBe('Ella');
    });
  });
}
