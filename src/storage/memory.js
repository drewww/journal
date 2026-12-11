// In-memory storage backend: for tests and for dev mode until the server
// exists (M3). Implements the storage interface (see ./interface.js) and
// passes the shared contract suite (tests/storage-contract.js).
//
// Test knobs: `latency` (ms, per call), `failNext(n, error)` to make the
// next n calls reject (e.g. to simulate the network dropping).

import { assertValidWeek } from '../week/format.js';
import { isWeekId } from '../week/dates.js';
import { validateNewPerson, InvalidPersonError, byName } from '../people/people.js';

/**
 * @param seed    { [weekId]: weekDoc }
 * @param people  [person] to start with (as the server would list them)
 */
export function createMemoryStore({ seed = {}, people: seedPeople = [], latency = 0, now = () => new Date().toISOString() } = {}) {
  const weeks = new Map(); // id → { doc, version, updatedAt }
  for (const [id, doc] of Object.entries(seed)) {
    assertValidWeek(doc, id);
    weeks.set(id, { doc: structuredClone(doc), version: 1, updatedAt: now() });
  }

  const people = new Map(seedPeople.map((p) => [p.id, structuredClone(p)])); // id → person

  let failures = [];
  const settle = async () => {
    if (latency) await new Promise((r) => setTimeout(r, latency));
    if (failures.length) throw failures.shift();
  };

  return {
    kind: 'memory',

    async getWeek(id) {
      if (!isWeekId(id)) throw new TypeError(`bad week id: ${id}`);
      await settle();
      const w = weeks.get(id);
      return w ? { doc: structuredClone(w.doc), version: w.version } : { doc: null, version: 0 };
    },

    async getWeeks(ids) {
      for (const id of ids) if (!isWeekId(id)) throw new TypeError(`bad week id: ${id}`);
      await settle();
      return ids.map((id) => {
        const w = weeks.get(id);
        return w ? { id, doc: structuredClone(w.doc), version: w.version } : { id, doc: null, version: 0 };
      });
    },

    async putWeek(id, doc, baseVersion) {
      if (!isWeekId(id)) throw new TypeError(`bad week id: ${id}`);
      assertValidWeek(doc, id);
      const copy = structuredClone(doc); // snapshot now: callers may keep mutating theirs
      await settle();
      const current = weeks.get(id);
      const currentVersion = current?.version ?? 0;
      if (baseVersion !== currentVersion) {
        return { ok: false, conflict: true, doc: current ? structuredClone(current.doc) : null, version: currentVersion };
      }
      const version = currentVersion + 1;
      weeks.set(id, { doc: copy, version, updatedAt: now() });
      return { ok: true, version };
    },

    async listWeeks() {
      await settle();
      return [...weeks.entries()]
        .map(([id, w]) => ({ id, version: w.version, updatedAt: w.updatedAt }))
        .sort((a, b) => (a.id < b.id ? 1 : -1));
    },

    async listPeople() {
      await settle();
      return [...people.values()].map((p) => structuredClone(p)).sort(byName);
    },

    async addPerson({ id, name }) {
      const problems = validateNewPerson({ id, name });
      if (problems.length) throw new InvalidPersonError(problems);
      await settle();
      if (people.has(id)) return { created: false };
      const at = now();
      people.set(id, { id, name: name.trim(), createdAt: at, updatedAt: at, mergedInto: null });
      return { created: true };
    },

    /** Test helper: the next `n` calls reject with `error`. */
    failNext(n = 1, error = new Error('simulated network failure')) {
      failures = Array.from({ length: n }, () => error);
    },
  };
}
