// Search across all weeks, in memory: every
// week is fetched once and kept, then searched on each keystroke. Pure
// matching here; ui/search.js draws the palette (⌘K) and the results view.
//
//   bulletsOf(doc)            a week's bullets as plain-text entries
//   searchBullets(entries, q) the ones matching every word of q, newest first
//   matchRanges(text, q)      where q's words are in text (for <mark>)
//   createSearchIndex(…)      all weeks, kept up to date from the store

import { htmlToText } from '../week/serialize.js';

/**
 * Every bullet in a week, top to bottom within each day:
 *   { week, date, id, kind, text, path: [ancestors' text], order, lower, people: [ids mentioned] }
 */
export function bulletsOf(doc) {
  const out = [];
  for (const [date, nodes] of Object.entries(doc.days)) {
    let order = 0;
    const walk = (list, path) => {
      for (const n of list) {
        const { text, mentions } = htmlToText(n.text);
        out.push({
          week: doc.week, date, id: n.id, kind: n.kind, text, path, order: order++, lower: text.toLowerCase(),
          people: mentions.map((m) => m.person),
        });
        walk(n.children ?? [], [...path, text]);
      }
    };
    walk(nodes, []);
  }
  return out;
}

/** The query's words, lowercased, without repeats. */
export function queryTerms(query) {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
}

/**
 * Entries whose text holds every word of the query (anywhere, in any
 * order), newest day first and top to bottom within a day.
 */
export function searchBullets(entries, query) {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  return entries
    .filter((e) => terms.every((t) => e.lower.includes(t)))
    .sort((a, b) => (a.date === b.date ? a.order - b.order : a.date < b.date ? 1 : -1));
}

/** [from, to) ranges of text matching the query's words, merged and in order. */
export function matchRanges(text, query) {
  const lower = text.toLowerCase();
  const ranges = [];
  for (const t of queryTerms(query)) {
    for (let i = lower.indexOf(t); i >= 0; i = lower.indexOf(t, i + t.length)) ranges.push([i, i + t.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}

/**
 * All weeks' bullets, in memory. load() brings it up to date: the week list
 * first, then only the weeks whose version changed since last time, together
 * (getWeeks). The open week comes from `liveDoc()` instead, so unsaved edits
 * are found too.
 *
 *   store    the storage backend (listWeeks, getWeeks)
 *   liveDoc  () => the open week's doc (or null)
 */
export function createSearchIndex({ store, liveDoc = () => null }) {
  const weeks = new Map(); // id → { version, doc, entries }
  let loading = null;

  async function update() {
    const list = await store.listWeeks();
    const ids = new Set(list.map((w) => w.id));
    for (const id of weeks.keys()) if (!ids.has(id)) weeks.delete(id);
    const stale = list.filter((w) => weeks.get(w.id)?.version !== w.version).map((w) => w.id);
    if (!stale.length) return;
    for (const { id, doc, version } of await store.getWeeks(stale)) {
      weeks.set(id, { version, doc, entries: doc ? bulletsOf(doc) : [] });
    }
  }

  return {
    /** Bring the index up to date. Calls made while loading share the one load. */
    load() {
      loading ??= update().finally(() => { loading = null; });
      return loading;
    },
    get loaded() { return weeks.size > 0; },
    /** The saved weeks loaded so far: [{ id, version, doc }] (doc may be null). */
    weeks() {
      return [...weeks.entries()].map(([id, w]) => ({ id, version: w.version, doc: w.doc }));
    },
    /** Every bullet of the weeks loaded so far (not the open week). */
    entries() {
      return [...weeks.values()].flatMap((w) => w.entries);
    },
    search(query) {
      const live = liveDoc();
      const lists = [];
      for (const [id, w] of weeks) if (id !== live?.week) lists.push(w.entries);
      if (live) lists.push(bulletsOf(live));
      return searchBullets(lists.flat(), query);
    },
  };
}
