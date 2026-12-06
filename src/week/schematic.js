// A week page as a schematic (docs/thinking/calendar.md, "Phone: the week strip"):
// for each day shown, newest first, the bars a card draws. No text, just
// the shape: a bar per bullet line, indented like the bullet, as long as the
// text on that line. A collapsed bullet's children aren't drawn, as on the
// page. Pure; ui/weekstrip.js draws it.

import { daysToShow, weekday } from './dates.js';

const CHARS_PER_LINE = 44; // roughly a line of the week page on a phone
const MAX_LINES = 4;       // per bullet

/**
 * @param weekId
 * @param doc    the stored week, or null (not saved / not loaded yet)
 * @param today
 * @returns [{ date, weekend, lines: [{ depth, kind, width }] }]
 *   kind: 'open' | 'done' | 'note' on a bullet's first line, null on the
 *   lines it wraps onto; width: 0–1 of the line.
 */
export function schematic(weekId, doc, today) {
  const withContent = doc ? Object.keys(doc.days).filter((d) => doc.days[d]?.length) : [];
  return daysToShow(weekId, today, withContent).map((date) => {
    const lines = [];
    const walk = (nodes, depth) => {
      for (const n of nodes) {
        const len = textLength(n.text);
        const count = Math.max(1, Math.min(MAX_LINES, Math.ceil(len / CHARS_PER_LINE)));
        for (let i = 0; i < count; i++) {
          const rest = len - i * CHARS_PER_LINE;
          const width = rest >= CHARS_PER_LINE ? 1 : Math.max(0.08, rest / CHARS_PER_LINE);
          lines.push({ depth, kind: i === 0 ? n.kind : null, width: round(width) });
        }
        if (!n.collapsed) walk(n.children ?? [], depth + 1);
      }
    };
    walk(doc?.days[date] ?? [], 0);
    return { date, weekend: weekday(date) >= 5, lines };
  });
}

/** Characters of a stored bullet's text (HTML subset: tags dropped, entities count as one). */
export function textLength(html = '') {
  return html.replace(/<[^>]*>/g, '').replace(/&(#\d+|#x[\da-f]+|\w+);/gi, '_').trim().length;
}

const round = (x) => Math.round(x * 100) / 100;
