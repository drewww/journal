// Export everything (the menu's Export, and the nightly backup's files).
// Restoring from an export: server/tools/restore.mjs (docs/backup.md).
//
//   exportAll(store) → { json, markdown }
//   exportJSON(weeks, exportedAt, people), weeksToMarkdown(docs): the two formats on their own
//     json:     { format: 'journal-export', exportVersion: 1, exportedAt, weeks: [{ id, version, doc }],
//                 people: [person] }   (people: every row, every column; src/people/people.js)
//     markdown: every week, newest first, readable on its own

import { sortedDates, htmlToMarkdown } from '../week/serialize.js';
import { outlineLines } from '../week/plaintext.js';
import { formatDayHeader, formatWeekRange } from '../week/dates.js';

export const EXPORT_FORMAT = 'journal-export';

export async function exportAll(store, now = new Date().toISOString()) {
  const list = await store.listWeeks();
  const weeks = (await store.getWeeks(list.map((w) => w.id))).filter((w) => w.doc);
  const people = await store.listPeople();
  return { json: exportJSON(weeks, now, people), markdown: weeksToMarkdown(weeks.map((w) => w.doc)) };
}

/**
 * The export file for [{ id, version, doc }], newest week first, and the
 * people, by name (also written by the nightly backup).
 */
export function exportJSON(weeks, exportedAt, people = []) {
  return JSON.stringify({ format: EXPORT_FORMAT, exportVersion: 1, exportedAt, weeks, people }, null, 2);
}

export function weeksToMarkdown(docs) {
  const out = [];
  for (const doc of docs) {
    out.push(`# ${doc.week} · ${formatWeekRange(doc.week)}`, '');
    for (const date of sortedDates(doc)) {
      const nodes = doc.days[date];
      if (!nodes.length) continue;
      out.push(`## ${formatDayHeader(date)}`, '', ...outlineLines(nodes, (n) => htmlToMarkdown(n.text)), '');
    }
  }
  return out.join('\n');
}
