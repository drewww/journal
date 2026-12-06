// Week JSON (the stored format, design.md Decision B) ↔ in-memory day trees.
//
// Stored node:
//   { id, kind, text, created, updated, completed, children }
// where `text` is an HTML-subset string: escaped plain text, plus
// <a href="…">…</a> for links. In the tree, links are { from, to, href }
// ranges of the plain text (editor/tree.js). Any other tag is dropped on load,
// so bold/italic etc. could be added later without migrating data.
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

const escapeAttr = (s) => escapeText(s).replace(/"/g, '&quot;');

/** Plain text + links → stored HTML. */
export function textToHTML(text, links = []) {
  let out = '';
  let at = 0;
  for (const l of links) {
    if (l.from < at || l.to <= l.from) continue;
    out += escapeText(text.slice(at, l.from));
    out += `<a href="${escapeAttr(l.href)}">${escapeText(text.slice(l.from, l.to))}</a>`;
    at = l.to;
  }
  return out + escapeText(text.slice(at));
}

/** Stored HTML → { text, links }. Tags other than links are dropped. */
export function htmlToText(html) {
  let text = '';
  const links = [];
  let open = null;
  for (const [tok, href] of html.matchAll(/<a\s+href="([^"]*)"[^>]*>|<\/a\s*>|<[^>]*>|[^<]+/gi)) {
    if (href !== undefined) {
      open = { from: text.length, href: unescapeText(href) };
    } else if (/^<\/a/i.test(tok)) {
      if (open && text.length > open.from) links.push({ ...open, to: text.length });
      open = null;
    } else if (tok[0] !== '<') {
      text += unescapeText(tok);
    }
  }
  return { text, links };
}

/** Stored HTML → Markdown text, links as [text](href). */
export function htmlToMarkdown(html) {
  const { text, links } = htmlToText(html);
  let out = '';
  let at = 0;
  for (const l of links) {
    out += text.slice(at, l.from) + `[${text.slice(l.from, l.to)}](${l.href})`;
    at = l.to;
  }
  return out + text.slice(at);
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
  return nodes.map((n) => {
    const { text, links } = htmlToText(n.text);
    const b = {
      id: n.id,
      kind: n.kind,
      text,
      created: n.created,
      completed: n.completed ?? null,
      children: nodesToTree(n.children ?? []),
    };
    if (links.length) b.links = links;
    return b;
  });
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
      const text = textToHTML(b.text, b.links);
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
