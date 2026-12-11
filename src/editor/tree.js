// Pure outline operations on a plain-JS tree.
//
// A day is an array of bullets:
//   { id, kind: 'note'|'open'|'done', text, links?, mentions?, marks?, collapsed?, created, completed, children: [] }
// `links` ([{ from, to, href }]), `mentions` ([{ from, to, person }]) and
// `marks` ([{ from, to, type: 'bold'|'italic' }], see normalizeMarks) are
// offsets into text, only there when non-empty.
// `collapsed: true` hides a bullet's children; only there when it has some.
// Ops never leave the cursor on a hidden bullet, and anything that puts a
// bullet into a collapsed one's children (indent, a move) expands it.
//
// Every structural edit in the editor (split, merge, indent, outdent, move,
// delete, paste) is one of these functions. The editor converts its document
// to a tree, runs the op, and converts back. Keeping them pure makes them easy
// to read and to unit-test without a browser.
//
// Each op takes (tree, cursor, ctx) and returns { tree, cursor } or null when
// it doesn't apply. `cursor` is { id, offset } — a bullet and a text offset.
// `ctx` is { now, newId } so tests can control time and ids.

export const defaultKind = (depth) => (depth === 0 ? 'open' : 'note');

function newBullet(ctx, depth, text = '') {
  return {
    id: ctx.newId(),
    kind: defaultKind(depth),
    text,
    created: ctx.now(),
    completed: null,
    children: [],
  };
}

const clone = (tree) => structuredClone(tree);

/** The ranges (links or marks) within text[from, to), shifted to start at 0. */
function sliceRanges(ranges = [], from, to) {
  return ranges
    .filter((r) => r.to > from && r.from < to)
    .map((r) => ({ ...r, from: Math.max(r.from, from) - from, to: Math.min(r.to, to) - from }));
}

const shiftRanges = (ranges = [], by) => ranges.map((r) => ({ ...r, from: r.from + by, to: r.to + by }));

function setMentions(b, mentions) {
  if (mentions.length) b.mentions = mentions;
  else delete b.mentions;
}

function setLinks(b, links) {
  if (links.length) b.links = links;
  else delete b.links;
}

function setMarks(b, marks) {
  marks = normalizeMarks(marks);
  if (marks.length) b.marks = marks;
  else delete b.marks;
}

/** The kinds of run kept in a bullet's `marks`. */
export const STYLES = ['bold', 'italic'];

/**
 * A bullet's text cut wherever a link, a mention or a bold / italic run
 * starts or ends: [{ from, to, href, person, styles }], href / person null
 * outside links / mentions, styles in STYLES order.
 */
export function textSpans(text, links = [], marks = [], mentions = []) {
  const clamp = (n) => Math.min(Math.max(n, 0), text.length);
  const cuts = new Set([0, text.length]);
  for (const r of [...links, ...marks, ...mentions]) {
    cuts.add(clamp(r.from));
    cuts.add(clamp(r.to));
  }
  const points = [...cuts].sort((a, b) => a - b);
  return points.slice(0, -1).map((from, i) => {
    const to = points[i + 1];
    const covers = (r) => r.from <= from && r.to >= to;
    return {
      from,
      to,
      href: links.find(covers)?.href ?? null,
      person: mentions.find(covers)?.person ?? null,
      styles: STYLES.filter((type) => marks.some((m) => m.type === type && covers(m))),
    };
  });
}

/**
 * Bold / italic runs in one canonical form: non-empty, runs of a type that
 * touch or overlap merged, sorted by start then type.
 */
export function normalizeMarks(marks = []) {
  const out = [];
  const sorted = marks.filter((m) => m.to > m.from).sort((a, b) => a.from - b.from || a.type.localeCompare(b.type));
  for (const m of sorted) {
    const last = out.findLast((o) => o.type === m.type);
    if (last && last.to >= m.from) last.to = Math.max(last.to, m.to);
    else out.push({ from: m.from, to: m.to, type: m.type });
  }
  return out.sort((a, b) => a.from - b.from || a.type.localeCompare(b.type));
}
const isBlank = (b) => b.text === '' && b.children.length === 0;

/** Find a bullet: { node, list, index, parent, depth } or null. */
export function locate(tree, id) {
  function walk(list, parent, depth) {
    for (let index = 0; index < list.length; index++) {
      const node = list[index];
      if (node.id === id) return { node, list, index, parent, depth };
      const found = walk(node.children, node, depth + 1);
      if (found) return found;
    }
    return null;
  }
  return walk(tree, null, 0);
}

/**
 * Pre-order (= visual top-to-bottom) list of { node, depth }. With
 * `visible`, the children of collapsed bullets are left out.
 */
export function flatten(tree, { visible = false } = {}) {
  const out = [];
  (function walk(list, depth) {
    for (const node of list) {
      out.push({ node, depth });
      if (!(visible && isCollapsed(node))) walk(node.children, depth + 1);
    }
  })(tree, 0);
  return out;
}

/** Bullets on screen, top to bottom (collapsed bullets' children left out). */
export const visibleBullets = (tree) => flatten(tree, { visible: true });

/** Does this bullet hide its children? */
const isCollapsed = (b) => !!b.collapsed && b.children.length > 0;

function expand(b) {
  delete b.collapsed;
}

// ---------------------------------------------------------------------------
// Enter

export function splitBullet(tree, cursor, ctx) {
  tree = clone(tree);
  const loc = locate(tree, cursor.id);
  if (!loc) return null;
  const b = loc.node;

  // Enter on an empty nested bullet: outdent it instead.
  if (isBlank(b) && loc.depth > 0) return outdent(tree, cursor, ctx);

  // Caret at the very start of a non-empty bullet: open a new bullet above,
  // leaving this one (and its id) intact.
  if (cursor.offset === 0 && b.text !== '') {
    loc.list.splice(loc.index, 0, newBullet(ctx, loc.depth));
    return { tree, cursor: { id: b.id, offset: 0 } };
  }

  const after = b.text.slice(cursor.offset);
  const afterLinks = sliceRanges(b.links, cursor.offset, b.text.length);
  const afterMarks = sliceRanges(b.marks, cursor.offset, b.text.length);
  const afterMentions = sliceRanges(b.mentions, cursor.offset, b.text.length);
  setLinks(b, sliceRanges(b.links, 0, cursor.offset));
  setMentions(b, sliceRanges(b.mentions, 0, cursor.offset));
  setMarks(b, sliceRanges(b.marks, 0, cursor.offset));
  b.text = b.text.slice(0, cursor.offset);

  // A bullet with children: the new one becomes its first child (the outliner
  // convention); otherwise, or if they're collapsed, it's the next sibling.
  let created;
  if (b.children.length > 0 && !isCollapsed(b)) {
    created = newBullet(ctx, loc.depth + 1, after);
    b.children.unshift(created);
  } else {
    created = newBullet(ctx, loc.depth, after);
    loc.list.splice(loc.index + 1, 0, created);
  }
  setLinks(created, afterLinks);
  setMentions(created, afterMentions);
  setMarks(created, afterMarks);
  return { tree, cursor: { id: created.id, offset: 0 } };
}

/**
 * Tapping a day's header / "+": a new task at the top of the day. If the day
 * already starts with a blank bullet, use that one instead.
 */
export function prependBullet(tree, ctx) {
  tree = clone(tree);
  const first = tree[0];
  if (first && isBlank(first)) return { tree, cursor: { id: first.id, offset: 0 } };
  const b = newBullet(ctx, 0);
  tree.unshift(b);
  return { tree, cursor: { id: b.id, offset: 0 } };
}

// ---------------------------------------------------------------------------
// Backspace at start / Delete at end

export function mergeBackward(tree, cursor, ctx) {
  tree = clone(tree);
  // The bullet above on screen: a collapsed bullet, not its hidden last child.
  const flat = visibleBullets(tree);
  const i = flat.findIndex((f) => f.node.id === cursor.id);
  if (i < 0) return null;
  const loc = locate(tree, cursor.id);
  const b = loc.node;

  if (i === 0) {
    // First bullet of the day: only an empty bullet with others after it is removed.
    if (isBlank(b) && flat.length > 1) {
      loc.list.splice(loc.index, 1);
      return { tree, cursor: { id: flatten(tree)[0].node.id, offset: 0 } };
    }
    return null;
  }

  const prev = flat[i - 1].node;
  loc.list.splice(loc.index, 1);
  const offset = prev.text.length;
  setLinks(prev, [...(prev.links ?? []), ...shiftRanges(b.links, offset)]);
  setMentions(prev, [...(prev.mentions ?? []), ...shiftRanges(b.mentions, offset)]);
  setMarks(prev, [...(prev.marks ?? []), ...shiftRanges(b.marks, offset)]);
  prev.text += b.text;

  if (b.children.length > 0) {
    if (loc.parent === prev) {
      // We were prev's first child: our children take our place.
      loc.list.splice(loc.index, 0, ...b.children);
    } else {
      // prev is inside our previous sibling's subtree (or is that sibling):
      // our children join the end of that sibling's children, keeping depth.
      const sibling = loc.list[loc.index - 1];
      expand(sibling);
      sibling.children.push(...b.children);
    }
  }
  return { tree, cursor: { id: prev.id, offset } };
}

export function mergeForward(tree, cursor, ctx) {
  const flat = visibleBullets(tree);
  const i = flat.findIndex((f) => f.node.id === cursor.id);
  if (i < 0 || i === flat.length - 1) return null;
  const next = flat[i + 1].node;
  if (isBlank(flat[i].node)) {
    // A blank bullet just goes away. Merging would pull the next bullet's
    // text into it, at the blank one's depth and kind (it'd look indented).
    tree = clone(tree);
    const loc = locate(tree, cursor.id);
    loc.list.splice(loc.index, 1);
    return { tree, cursor: { id: next.id, offset: 0 } };
  }
  return mergeBackward(tree, { id: flat[i + 1].node.id, offset: 0 }, ctx);
}

// ---------------------------------------------------------------------------
// Tab / Shift-Tab

export function indent(tree, cursor, ctx) {
  tree = clone(tree);
  const loc = locate(tree, cursor.id);
  if (!loc || loc.index === 0) return null;
  const b = loc.node;
  const prevSibling = loc.list[loc.index - 1];
  loc.list.splice(loc.index, 1);
  expand(prevSibling);
  prevSibling.children.push(b);
  // A fresh empty bullet takes on the default kind for its new depth, so
  // "Enter, Tab, type" under a task gives you a note.
  if (isBlank(b)) b.kind = defaultKind(loc.depth + 1);
  return { tree, cursor };
}

export function outdent(tree, cursor, ctx) {
  tree = clone(tree);
  const loc = locate(tree, cursor.id);
  if (!loc || !loc.parent) return null;
  const b = loc.node;
  const wasBlank = isBlank(b);
  const parentLoc = locate(tree, loc.parent.id);

  // Following siblings become the outdented bullet's children (so nothing
  // jumps above it).
  const following = loc.list.splice(loc.index + 1);
  loc.list.splice(loc.index, 1);
  if (following.length) expand(b);
  b.children.push(...following);
  parentLoc.list.splice(parentLoc.index + 1, 0, b);
  if (wasBlank) b.kind = defaultKind(parentLoc.depth);
  return { tree, cursor };
}

// ---------------------------------------------------------------------------
// Cmd-Shift-Up / Down. Moves a bullet (with subtree) past its neighbor,
// keeping its depth. At the first/last sibling it hops into the parent's
// neighbor. It never leaves the day.

export function moveUp(tree, cursor, ctx) {
  tree = clone(tree);
  const loc = locate(tree, cursor.id);
  if (!loc) return null;
  const { list, index, node } = loc;
  if (index > 0) {
    [list[index - 1], list[index]] = [list[index], list[index - 1]];
    return { tree, cursor };
  }
  if (!loc.parent) return null;
  const parentLoc = locate(tree, loc.parent.id);
  if (parentLoc.index === 0) return null;
  list.splice(index, 1);
  const into = parentLoc.list[parentLoc.index - 1];
  expand(into);
  into.children.push(node);
  return { tree, cursor };
}

export function moveDown(tree, cursor, ctx) {
  tree = clone(tree);
  const loc = locate(tree, cursor.id);
  if (!loc) return null;
  const { list, index, node } = loc;
  if (index < list.length - 1) {
    [list[index], list[index + 1]] = [list[index + 1], list[index]];
    return { tree, cursor };
  }
  if (!loc.parent) return null;
  const parentLoc = locate(tree, loc.parent.id);
  if (parentLoc.index === parentLoc.list.length - 1) return null;
  list.splice(index, 1);
  const into = parentLoc.list[parentLoc.index + 1];
  expand(into);
  into.children.unshift(node);
  return { tree, cursor };
}

// ---------------------------------------------------------------------------
// Task state

/** Cmd-Enter: note ↔ task. */
export const toggledTaskKind = (kind) => (kind === 'note' ? 'open' : 'note');
/** Checkbox / Cmd-Shift-Enter: open ↔ done. Notes are unaffected. */
export const toggledDoneKind = (kind) => (kind === 'open' ? 'done' : kind === 'done' ? 'open' : 'note');

/** New attrs after a kind change; `completed` tracks the done state. */
export function withKind(bullet, kind, now) {
  if (kind === bullet.kind) return bullet;
  return { ...bullet, kind, completed: kind === 'done' ? now : null };
}

// ---------------------------------------------------------------------------
// Whole-bullet delete & paste

/** Remove bullets (each with its subtree). `ids` are the selected roots. */
export function deleteBullets(tree, ids, ctx) {
  tree = clone(tree);
  const flat = visibleBullets(tree);
  const first = flat.findIndex((f) => ids.includes(f.node.id));
  if (first < 0) return null;
  const prev = first > 0 ? flat[first - 1].node : null;

  for (const id of ids) {
    const loc = locate(tree, id);
    if (loc) loc.list.splice(loc.index, 1);
  }
  if (tree.length === 0) tree.push(newBullet(ctx, 0));

  const cursor = prev
    ? { id: prev.id, offset: prev.text.length }
    : { id: tree[0].id, offset: 0 };
  return { tree, cursor };
}

/**
 * Insert a forest of bullets (from the clipboard).
 *  - replaceIds: selected roots to replace (block selection), or
 *  - afterId: insert as siblings after this bullet (replacing it if it's blank).
 * Inserted bullets get fresh ids but keep kind/created/completed.
 */
export function insertBullets(tree, { afterId, replaceIds }, forest, ctx) {
  if (forest.length === 0) return null;
  tree = clone(tree);
  forest = reId(clone(forest), ctx);

  let list, index;
  if (replaceIds?.length) {
    const loc = locate(tree, replaceIds[0]);
    if (!loc) return null;
    ({ list, index } = loc);
    for (const id of replaceIds) {
      const l = locate(tree, id);
      if (l) l.list.splice(l.index, 1);
    }
  } else {
    const loc = locate(tree, afterId);
    if (!loc) return null;
    list = loc.list;
    if (isBlank(loc.node)) {
      list.splice(loc.index, 1);
      index = loc.index;
    } else {
      index = loc.index + 1;
    }
  }
  list.splice(index, 0, ...forest);

  const inserted = visibleBullets(forest);
  const last = inserted[inserted.length - 1].node;
  return { tree, cursor: { id: last.id, offset: last.text.length } };
}

function reId(forest, ctx) {
  for (const { node } of flatten(forest)) {
    node.id = ctx.newId();
    node.created ??= ctx.now();
  }
  return forest;
}

// ---------------------------------------------------------------------------
// Moving bullets between days (week/page.js does the cross-editor part)

/**
 * Take bullets (each with its subtree) out of a day, to move them elsewhere.
 * Returns { tree, taken, cursor }: `taken` in top-to-bottom order, `cursor`
 * on the bullet that now sits where the first one was (else the one above).
 * A day left empty gets a blank bullet. Null if none of `ids` are here.
 */
export function takeBullets(tree, ids, ctx) {
  tree = clone(tree);
  const flat = visibleBullets(tree).map((f) => f.node);
  const taken = [];
  const gone = new Set();
  (function walk(list) {
    for (let i = 0; i < list.length; i++) {
      if (ids.includes(list[i].id)) {
        taken.push(list[i]);
        for (const f of flatten([list[i]])) gone.add(f.node.id);
        list.splice(i--, 1);
      } else {
        walk(list[i].children);
      }
    }
  })(tree);
  if (!taken.length) return null;

  const first = flat.findIndex((n) => gone.has(n.id));
  const next = flat.slice(first).find((n) => !gone.has(n.id))
    ?? flat.slice(0, first).reverse().find((n) => !gone.has(n.id));
  if (tree.length === 0) tree.push(newBullet(ctx, 0));
  const cursor = next ? { id: next.id, offset: 0 } : { id: tree[0].id, offset: 0 };
  return { tree, taken, cursor };
}

/**
 * Put bullets at the top or bottom of a day, at the top level. A day that's
 * just one blank bullet is replaced. Cursor: start of the first one.
 */
export function placeBullets(tree, bullets, where) {
  tree = clone(tree);
  bullets = clone(bullets);
  if (tree.length === 1 && isBlank(tree[0])) tree = [];
  if (where === 'top') tree.unshift(...bullets);
  else tree.push(...bullets);
  return { tree, cursor: { id: bullets[0].id, offset: 0 } };
}
