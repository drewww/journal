// Bullets ↔ plain text, for the clipboard.
//
//   - [ ] a task
//     - a note under it
//   - [x] a done task
//
// Copying writes this format. Pasting accepts it, and also loose indented
// text from other apps (tabs or 2/4-space indents, optional "-", "*", "•").

import { defaultKind } from '../editor/tree.js';

export function forestToText(forest) {
  return outlineLines(forest, (b) => b.text).join('\n');
}

/**
 * Bullets as "- [ ] text" lines, two spaces per level; `textOf(bullet)`
 * gives each one's text. Also the Markdown export's format (export/export.js).
 */
export function outlineLines(list, textOf, depth = 0, out = []) {
  for (const b of list) {
    const box = b.kind === 'open' ? '[ ] ' : b.kind === 'done' ? '[x] ' : '';
    out.push(`${'  '.repeat(depth)}- ${box}${textOf(b)}`);
    outlineLines(b.children, textOf, depth + 1, out);
  }
  return out;
}

const LINE = /^(\s*)(?:[-*•]\s+)?(?:\[( |x|X)\]\s+)?(.*)$/;

export function textToForest(text, ctx) {
  const raw = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (raw.length === 0) return [];

  const parsed = raw.map((line) => {
    const [, ws, box, rest] = line.match(LINE);
    const width = [...ws].reduce((n, c) => n + (c === '\t' ? 4 : 1), 0);
    return { width, box, text: rest.trimEnd() };
  });
  const anyBoxes = parsed.some((p) => p.box !== undefined);
  const unit = Math.min(...parsed.map((p) => p.width).filter((w) => w > 0), Infinity);

  const roots = [];
  const stack = []; // stack[d] = last bullet at depth d
  for (const p of parsed) {
    let depth = unit === Infinity ? 0 : Math.round(p.width / unit);
    depth = Math.min(depth, stack.length); // can't skip levels
    const kind = p.box === undefined
      ? (anyBoxes ? 'note' : defaultKind(depth))
      : p.box === ' ' ? 'open' : 'done';
    const node = {
      id: ctx.newId(),
      kind,
      text: p.text,
      created: ctx.now(),
      completed: kind === 'done' ? ctx.now() : null,
      children: [],
    };
    if (depth === 0) roots.push(node);
    else stack[depth - 1].children.push(node);
    stack.length = depth;
    stack.push(node);
  }
  return roots;
}
