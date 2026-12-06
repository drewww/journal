// Export everything (the menu's Export, and the nightly backup's files).
// Restoring from an export: server/tools/restore.mjs (docs/backup.md).
//
//   exportAll(store) → { json, markdown }
//   exportJSON(weeks, exportedAt), weeksToMarkdown(docs): the two formats on their own
//     json:     { format: 'journal-export', exportVersion: 1, exportedAt, weeks: [{ id, version, doc }] }
//     markdown: every week, newest first, readable on its own

import { sortedDates, htmlToMarkdown } from '../week/serialize.js';
import { formatDayHeader, formatWeekRange } from '../week/dates.js';

export const EXPORT_FORMAT = 'journal-export';

export async function exportAll(store, now = new Date().toISOString()) {
  const list = await store.listWeeks();
  const weeks = [];
  for (const { id } of list) {
    const { doc, version } = await store.getWeek(id);
    if (doc) weeks.push({ id, version, doc });
  }
  return { json: exportJSON(weeks, now), markdown: weeksToMarkdown(weeks.map((w) => w.doc)) };
}

/** The export file for [{ id, version, doc }], newest week first (also written by the nightly backup). */
export function exportJSON(weeks, exportedAt) {
  return JSON.stringify({ format: EXPORT_FORMAT, exportVersion: 1, exportedAt, weeks }, null, 2);
}

export function weeksToMarkdown(docs) {
  const out = [];
  for (const doc of docs) {
    out.push(`# ${doc.week} · ${formatWeekRange(doc.week)}`, '');
    for (const date of sortedDates(doc)) {
      const nodes = doc.days[date];
      if (!nodes.length) continue;
      out.push(`## ${formatDayHeader(date)}`, '');
      (function walk(list, depth) {
        for (const n of list) {
          const box = n.kind === 'open' ? '[ ] ' : n.kind === 'done' ? '[x] ' : '';
          out.push(`${'  '.repeat(depth)}- ${box}${htmlToMarkdown(n.text)}`);
          walk(n.children, depth + 1);
        }
      })(nodes, 0);
      out.push('');
    }
  }
  return out.join('\n');
}
