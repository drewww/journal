// Week JSON (the stored format, design.md Decision B) ↔ in-memory day trees.
//
// Stored node:
//   { id, kind, text, created, updated, completed, children }
// where `text` is an HTML-subset string. v1 has no formatting, so it's just
// escaped plain text — but storing it as HTML now means bold/italic/links can
// be added later without migrating data.
//
// `updated` is computed here: a bullet's `updated` is kept from the previous
// saved version if its text and kind are unchanged, otherwise set to now.

export { SCHEMA_VERSION } from './format.js';

export function escapeText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function unescapeText(s) {
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Stored nodes → tree. An empty day becomes one blank bullet to type into. */
export function dayFromJSON(nodes, ctx) {
  const tree = nodesToTree(nodes);
  if (tree.length === 0) {
    tree.push({ id: ctx.newId(), kind: 'open', text: '', created: ctx.now(), completed: null, children: [] });
  }
  return tree;
}

function nodesToTree(nodes) {
  return nodes.map((n) => ({
    id: n.id,
    kind: n.kind,
    text: unescapeText(n.text),
    created: n.created,
    completed: n.completed ?? null,
    children: nodesToTree(n.children ?? []),
  }));
}

/**
 * Tree → stored nodes. `prevNodes` is the last saved version of this day
 * (used for `updated`). A day that's just one blank bullet is stored as [].
 */
export function dayToJSON(tree, prevNodes, now) {
  if (tree.length === 1 && tree[0].text === '' && tree[0].children.length === 0) return [];
  const prev = indexById(prevNodes ?? []);
  const toNodes = (list) =>
    list.map((b) => {
      const text = escapeText(b.text);
      const p = prev.get(b.id);
      const unchanged = p && p.text === text && p.kind === b.kind;
      return {
        id: b.id,
        kind: b.kind,
        text,
        created: b.created,
        updated: unchanged ? p.updated : now,
        completed: b.completed,
        children: toNodes(b.children),
      };
    });
  return toNodes(tree);
}

function indexById(nodes, map = new Map()) {
  for (const n of nodes) {
    map.set(n.id, n);
    indexById(n.children ?? [], map);
  }
  return map;
}

/** Days in display order: newest first. */
export function sortedDates(week) {
  return Object.keys(week.days).sort().reverse();
}
