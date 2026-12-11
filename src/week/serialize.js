// Week JSON (the stored format, week/format.js) ↔ in-memory day trees.
//
// Stored node:
//   { id, kind, text, created, updated, completed, collapsed?, children }
// where `text` is an HTML-subset string: escaped plain text, plus
// <a href="…">…</a> for links, <span data-person="…">…</span> for mentions of
// people, and <strong> / <em> for bold / italic (nested in that order). In
// the tree, links are { from, to, href }, mentions { from, to, person } and
// bold / italic { from, to, type } ranges of the plain text (editor/tree.js).
// Any other tag is dropped on load (older versions of the app drop the
// newer ones too, keeping their text).
//
// `updated` is computed here: a bullet's `updated` is kept from the previous
// saved version if its text and kind are unchanged, otherwise set to now.

import { normalizeMarks, textSpans } from '../editor/tree.js';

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

/**
 * Text with links, mentions and bold / italic as nested spans (editor/tree.js
 * textSpans): link outermost, then mention, bold, italic. A span stays open
 * across pieces while it continues, so text with only links comes out the
 * same as before the others existed.
 */
function renderSpans(text, links, marks, mentions, { esc, open, close }) {
  const same = (a, b) => a.type === b.type && a.href === b.href && a.person === b.person;
  const stack = [];
  let out = '';
  for (const span of textSpans(text, links, marks, mentions)) {
    const want = [
      ...(span.href ? [{ type: 'link', href: span.href }] : []),
      ...(span.person ? [{ type: 'mention', person: span.person }] : []),
      ...span.styles.map((type) => ({ type })),
    ];
    let keep = 0;
    while (keep < stack.length && keep < want.length && same(stack[keep], want[keep])) keep++;
    while (stack.length > keep) out += close(stack.pop());
    for (const w of want.slice(keep)) {
      out += open(w);
      stack.push(w);
    }
    out += esc(text.slice(span.from, span.to));
  }
  while (stack.length) out += close(stack.pop());
  return out;
}

const HTML_TAGS = { bold: 'strong', italic: 'em' };

/** Plain text + links + mentions + bold / italic → stored HTML. */
function textToHTML(text, links = [], marks = [], mentions = []) {
  return renderSpans(text, links, marks, mentions, {
    esc: escapeText,
    open: (s) => (s.type === 'link' ? `<a href="${escapeAttr(s.href)}">`
      : s.type === 'mention' ? `<span data-person="${escapeAttr(s.person)}">` : `<${HTML_TAGS[s.type]}>`),
    close: (s) => (s.type === 'link' ? '</a>' : s.type === 'mention' ? '</span>' : `</${HTML_TAGS[s.type]}>`),
  });
}

/**
 * Stored HTML → { text, links, mentions, marks }. Tags other than links,
 * mentions, bold and italic are dropped (their text is kept).
 */
export function htmlToText(html) {
  let text = '';
  const links = [];
  const mentions = [];
  const marks = [];
  let link = null;
  const spans = []; // open <span>s: a mention ({ from, person }) or null for any other span
  const opened = { bold: [], italic: [] };
  const TOKENS = /<a\s+href="([^"]*)"[^>]*>|<\/a\s*>|<span\s+data-person="([^"]*)"[^>]*>|<span(?:\s[^>]*)?>|<\/span\s*>|<(\/?)(strong|b|em|i)(?:\s[^>]*)?>|<[^>]*>|[^<]+/gi;
  for (const [tok, href, person, closing, tag] of html.matchAll(TOKENS)) {
    if (person !== undefined) {
      spans.push({ from: text.length, person: unescapeText(person) });
    } else if (/^<span/i.test(tok)) {
      spans.push(null);
    } else if (/^<\/span/i.test(tok)) {
      const m = spans.pop();
      if (m && text.length > m.from) mentions.push({ from: m.from, to: text.length, person: m.person });
    } else if (href !== undefined) {
      link = { from: text.length, href: unescapeText(href) };
    } else if (/^<\/a/i.test(tok)) {
      if (link && text.length > link.from) {
        const last = links.at(-1);
        if (last && last.to === link.from && last.href === link.href) last.to = text.length;
        else links.push({ ...link, to: text.length });
      }
      link = null;
    } else if (tag) {
      const type = /^(strong|b)$/i.test(tag) ? 'bold' : 'italic';
      if (!closing) opened[type].push(text.length);
      else if (opened[type].length) marks.push({ from: opened[type].pop(), to: text.length, type });
    } else if (tok[0] !== '<') {
      text += unescapeText(tok);
    }
  }
  return { text, links, mentions, marks: normalizeMarks(marks) };
}

/** Stored HTML → Markdown text: links as [text](href), mentions as @Name, **bold**, _italic_. */
export function htmlToMarkdown(html) {
  const { text, links, marks, mentions } = htmlToText(html);
  const MD = { bold: '**', italic: '_', mention: '' };
  return renderSpans(text, links, marks, mentions, {
    esc: (s) => s,
    open: (s) => (s.type === 'link' ? '[' : s.type === 'mention' ? '@' : MD[s.type]),
    close: (s) => (s.type === 'link' ? `](${s.href})` : MD[s.type]),
  });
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
    const { text, links, mentions, marks } = htmlToText(n.text);
    const b = {
      id: n.id,
      kind: n.kind,
      text,
      created: n.created,
      completed: n.completed ?? null,
      children: nodesToTree(n.children ?? []),
    };
    if (links.length) b.links = links;
    if (mentions.length) b.mentions = mentions;
    if (marks.length) b.marks = marks;
    if (n.collapsed === true && b.children.length) b.collapsed = true;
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
      const text = textToHTML(b.text, b.links, b.marks, b.mentions);
      const p = prev.get(b.id);
      const unchanged = p && p.text === text && p.kind === b.kind;
      const node = {
        id: b.id,
        kind: b.kind,
        text,
        created: b.created,
        updated: unchanged ? p.updated : now,
        completed: b.completed,
      };
      if (b.collapsed && b.children.length) node.collapsed = true;
      node.children = toNodes(b.children);
      return node;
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
