// Test helpers: deterministic ids/clock and a compact outline notation.

export function testCtx(options = {}) {
  let n = 0;
  let t = 0;
  return {
    newId: () => `x${++n}`,
    now: () => `2026-12-02T00:00:${String(++t % 60).padStart(2, '0')}.000Z`,
    options,
  };
}

/**
 * Build a tree from an indented outline. Two spaces per level.
 * Prefix "[ ] " = open, "[x] " = done, otherwise note. Ids are the text
 * (or "id:text" to set both).
 */
export function outline(src) {
  const lines = src.split('\n').filter((l) => l.trim());
  const base = Math.min(...lines.map((l) => l.match(/^ */)[0].length));
  const roots = [];
  const stack = [];
  for (const line of lines) {
    const depth = (line.match(/^ */)[0].length - base) / 2;
    let body = line.trim();
    let kind = 'note';
    if (body.startsWith('[ ] ')) { kind = 'open'; body = body.slice(4); }
    else if (body.startsWith('[x] ')) { kind = 'done'; body = body.slice(4); }
    const [id, text] = body.includes(':') ? body.split(':') : [body, body];
    const node = { id, kind, text, created: 'c', completed: kind === 'done' ? 'd' : null, children: [] };
    if (depth === 0) roots.push(node);
    else stack[depth - 1].children.push(node);
    stack.length = depth;
    stack.push(node);
  }
  return roots;
}

/** Render a tree back to the outline notation (ids only), for readable asserts. */
export function show(tree) {
  const lines = [];
  (function walk(list, d) {
    for (const b of list) {
      const box = b.kind === 'open' ? '[ ] ' : b.kind === 'done' ? '[x] ' : '';
      const label = b.id === b.text ? b.id : `${b.id}:${b.text}`;
      lines.push('  '.repeat(d) + box + label);
      walk(b.children, d + 1);
    }
  })(tree, 0);
  return lines.join('\n');
}

export const trim = (s) => {
  const lines = s.split('\n').filter((l) => l.trim());
  const base = Math.min(...lines.map((l) => l.match(/^ */)[0].length));
  return lines.map((l) => l.slice(base)).join('\n');
};
