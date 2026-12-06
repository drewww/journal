// ProseMirror document ↔ plain tree (see tree.js), plus cursor ↔ position.

import { TextSelection } from 'prosemirror-state';
import { schema } from './schema.js';

export function docToTree(doc) {
  return listToTree(doc.firstChild);
}

function listToTree(list) {
  const out = [];
  list.forEach((bullet) => {
    const { id, kind, created, completed } = bullet.attrs;
    const para = bullet.firstChild;
    const b = {
      id,
      kind,
      text: para.textContent,
      created,
      completed,
      children: bullet.childCount > 1 ? listToTree(bullet.child(1)) : [],
    };
    const links = paragraphLinks(para);
    if (links.length) b.links = links;
    out.push(b);
  });
  return out;
}

function paragraphLinks(para) {
  const links = [];
  para.forEach((child, offset) => {
    const mark = schema.marks.link.isInSet(child.marks);
    if (!mark) return;
    const last = links[links.length - 1];
    if (last && last.to === offset && last.href === mark.attrs.href) last.to = offset + child.nodeSize;
    else links.push({ from: offset, to: offset + child.nodeSize, href: mark.attrs.href });
  });
  return links;
}

/** A bullet's text as ProseMirror text nodes, with its links marked. */
function textNodes(text, links = []) {
  const out = [];
  let at = 0;
  const plain = (to) => {
    if (to > at) out.push(schema.text(text.slice(at, to)));
    at = Math.max(at, to);
  };
  for (const l of links) {
    const from = Math.max(l.from, at);
    const to = Math.min(l.to, text.length);
    if (to <= from) continue;
    plain(from);
    out.push(schema.text(text.slice(from, to), [schema.marks.link.create({ href: l.href })]));
    at = to;
  }
  plain(text.length);
  return out;
}

export function treeToDoc(tree) {
  const { doc, bullet_list } = schema.nodes;
  return doc.create(null, bullet_list.create(null, tree.map(bulletNode)));
}

function bulletNode(b) {
  const { bullet, bullet_list, paragraph } = schema.nodes;
  const text = b.text.replace(/[\r\n]/g, ' '); // same length, so links still line up
  const content = [paragraph.create(null, textNodes(text, b.links))];
  if (b.children.length) content.push(bullet_list.create(null, b.children.map(bulletNode)));
  const { id, kind, created, completed } = b;
  return bullet.create({ id, kind, created, completed }, content);
}

/** The bullet containing the selection head: { id, offset, pos, node } or null. */
export function cursorInfo(state) {
  const $head = state.selection.$head;
  for (let d = $head.depth; d > 0; d--) {
    const node = $head.node(d);
    if (node.type === schema.nodes.bullet) {
      const inText = $head.parent.type === schema.nodes.paragraph && d === $head.depth - 1;
      return {
        id: node.attrs.id,
        offset: inText ? $head.parentOffset : 0,
        pos: $head.before(d),
        node,
      };
    }
  }
  return null;
}

/** Document position for a { id, offset } cursor, or null. */
export function posForCursor(doc, cursor) {
  let found = null;
  doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type === schema.nodes.bullet && node.attrs.id === cursor.id) {
      const textLen = node.firstChild.content.size;
      found = pos + 2 + Math.min(cursor.offset, textLen);
      return false;
    }
  });
  return found;
}

/**
 * A transaction turning state.doc into newDoc, replacing only the range that
 * differs (keeps steps small and DOM churn low). Falls back to replacing
 * everything if the minimal replace doesn't reproduce newDoc exactly.
 */
export function replaceDocTr(state, newDoc) {
  const oldDoc = state.doc;
  const start = oldDoc.content.findDiffStart(newDoc.content);
  if (start == null) return null;
  let { a: endA, b: endB } = oldDoc.content.findDiffEnd(newDoc.content);
  const overlap = start - Math.min(endA, endB);
  if (overlap > 0) {
    endA += overlap;
    endB += overlap;
  }
  let tr = state.tr;
  try {
    tr.replace(start, endA, newDoc.slice(start, endB));
  } catch {
    tr = null;
  }
  if (!tr || !tr.doc.eq(newDoc)) {
    tr = state.tr.replaceWith(0, oldDoc.content.size, newDoc.content);
  }
  return tr;
}

export function selectCursor(tr, cursor) {
  const pos = posForCursor(tr.doc, cursor);
  if (pos != null) tr.setSelection(TextSelection.create(tr.doc, pos));
  return tr;
}
