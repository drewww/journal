// The bullets that mention a person, for their page (ui/person.js): each
// with its children, and its parents as a breadcrumb. Pure.
//
//   mentionedBullets(weeks, personId, resolve)
//     weeks    [{ id, version, doc }]  every saved week
//     resolve  (id) => the person a mention's id means now (following merges), or null
//   → [{ week, version, date, node, path }]  newest day first, then in order on the day
//     node: the stored node (with its children); path: its parents' text

import { htmlToText } from '../week/serialize.js';

export function mentionedBullets(weeks, personId, resolve = (id) => ({ id })) {
  const out = [];
  const mentions = (n) => htmlToText(n.text).mentions.some((m) => resolve(m.person)?.id === personId);
  for (const { id: week, version, doc } of weeks) {
    if (!doc) continue;
    for (const [date, nodes] of Object.entries(doc.days)) {
      let order = 0;
      const walk = (list, path) => {
        for (const node of list) {
          // A bullet that mentions them comes with all its children (not
          // listed again, even if they mention them too).
          if (mentions(node)) out.push({ week, version, date, node, path, order: order++ });
          else walk(node.children ?? [], [...path, htmlToText(node.text).text]);
        }
      };
      walk(nodes, []);
    }
  }
  return out
    .sort((a, b) => (a.date === b.date ? a.order - b.order : a.date < b.date ? 1 : -1))
    .map(({ order, ...rest }) => rest);
}

/** "2026-12" → "December 2026". */
export function monthLabel(yyyymm) {
  const [y, m] = yyyymm.split('-').map(Number);
  return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y}`;
}

/**
 * Where a card's bullets sit in their week: the ids of the top-level bullets
 * it shows now, and the spot they're in (day, parent bullet or null for the
 * day itself, position), kept even while the card is empty.
 *   place = { ids: [id], date, parentId, index }
 */
export function placeOf(doc, date, id) {
  const found = locateIn(doc.days[date] ?? [], id, null);
  return found ? { ids: [id], date, parentId: found.parentId, index: found.index } : null;
}

/**
 * The week doc with a card's bullets replaced by `nodes` (the card as edited:
 * Enter at its top level can make it several bullets, deleting it all makes
 * it none). Returns { doc, place } with the place updated. An emptied day is
 * dropped. The doc passed in isn't changed.
 */
export function putBack(doc, place, nodes) {
  const out = structuredClone(doc);
  const ids = new Set(place.ids);
  let list = null;
  let index = place.index;
  let parentId = place.parentId;
  // Where the card's bullets are now…
  const holder = place.ids.length ? findListWith(out.days[place.date] ?? [], ids, null) : null;
  if (holder) {
    ({ list, parentId } = holder);
    index = list.findIndex((n) => ids.has(n.id));
    for (let i = list.length - 1; i >= 0; i--) if (ids.has(list[i].id)) list.splice(i, 1);
  } else {
    // …or, if the card was emptied, the spot it was in.
    const day = (out.days[place.date] ??= []);
    list = parentId ? locateIn(day, parentId, null)?.node.children : day;
    if (!list) return { doc, place }; // its parent is gone: nowhere to put it
  }
  index = Math.min(index, list.length);
  list.splice(index, 0, ...structuredClone(nodes));
  if (!out.days[place.date].length) delete out.days[place.date];
  return { doc: out, place: { ids: nodes.map((n) => n.id), date: place.date, parentId, index } };
}

function locateIn(list, id, parentId) {
  for (let index = 0; index < list.length; index++) {
    const node = list[index];
    if (node.id === id) return { node, index, parentId };
    const found = locateIn(node.children ?? [], id, node.id);
    if (found) return found;
  }
  return null;
}

function findListWith(list, ids, parentId) {
  if (list.some((n) => ids.has(n.id))) return { list, parentId };
  for (const node of list) {
    node.children ??= [];
    const found = findListWith(node.children, ids, node.id);
    if (found) return found;
  }
  return null;
}
