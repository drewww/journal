// The people, as the app holds them (docs/thinking/people.md): the list from
// the store, kept in memory, plus anyone added here who hasn't reached the
// server yet. The @ list (editor/mentions.js) asks it who matches.
//
//   load()              fetch the list again (on start, and coming back to the app);
//                       also resends people added while the server was out of reach
//   get(id)             a person, following merges; null if unknown
//   match(query, dates) up to `limit` people for what's typed after @
//   add(name)           a new person, usable at once; saved in the background
//   shortName(person)   the text a mention inserts: nickname, else the first word of the name
//   loaded              true once the list has arrived
//   onChange(fn)        fn() whenever the list changes

import { newPersonId, byName } from './people.js';

export const MATCH_LIMIT = 6;

export function shortName(person) {
  return (person.nickname?.trim() || person.name.trim().split(/\s+/)[0]);
}

/**
 * Does `query` (what's typed after @, lowercased) fit this person? The start
 * of any word of their name or nickname ("mart" → Ella Martinez), or of the
 * whole name ("ella m").
 */
export function fits(person, query) {
  if (!query) return true;
  const names = [person.name, person.nickname].filter(Boolean).map((n) => n.toLowerCase());
  return names.some((n) => n.startsWith(query) || n.split(/[\s-]+/).some((w) => w.startsWith(query)));
}

/**
 * Order for the list: people mentioned before first, most recently first
 * (`dates`: id → the latest date they're mentioned on); then everyone else
 * by name.
 */
export function rank(people, dates = new Map()) {
  return [...people].sort((a, b) => {
    const da = dates.get(a.id) ?? '';
    const db = dates.get(b.id) ?? '';
    if (da !== db) return da < db ? 1 : -1;
    return byName(a, b);
  });
}

export function createPeopleDirectory({ store, now = () => new Date().toISOString() }) {
  let people = new Map(); // id → person, from the store
  const pending = new Map(); // id → person added here, not yet confirmed by the store
  const listeners = new Set();
  let loaded = false;
  const changed = () => listeners.forEach((fn) => fn());

  const all = () => [...people.values(), ...[...pending.values()].filter((p) => !people.has(p.id))];

  async function send(person) {
    try {
      await store.addPerson({ id: person.id, name: person.name });
      pending.delete(person.id);
    } catch (err) {
      console.warn('[journal] person not saved yet', person.name, err); // load() tries again
    }
  }

  return {
    get loaded() { return loaded; },

    async load() {
      const list = await store.listPeople();
      people = new Map(list.map((p) => [p.id, p]));
      loaded = true;
      for (const p of pending.values()) {
        if (people.has(p.id)) pending.delete(p.id);
        else send(p);
      }
      changed();
    },

    get(id) {
      const seen = new Set();
      let p = people.get(id) ?? pending.get(id) ?? null;
      while (p?.mergedInto && !seen.has(p.id)) {
        seen.add(p.id);
        p = people.get(p.mergedInto) ?? p;
        if (seen.has(p.id)) break;
      }
      return p;
    },

    match(query, dates, limit = MATCH_LIMIT) {
      const q = query.trim().toLowerCase();
      return rank(all().filter((p) => !p.mergedInto && fits(p, q)), dates).slice(0, limit);
    },

    add(name) {
      const at = now();
      const person = { id: newPersonId(), name: name.trim(), createdAt: at, updatedAt: at, mergedInto: null };
      pending.set(person.id, person);
      changed();
      send(person);
      return person;
    },

    shortName,

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
