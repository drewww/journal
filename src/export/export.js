// Export everything (and import it back): the v1 safety net.
//
//   exportAll(store) → { json, markdown }
//   exportJSON(weeks, exportedAt), weeksToMarkdown(docs): the two formats on their own
//     json:     { format: 'journal-export', exportVersion: 1, exportedAt, weeks: [{ id, version, doc }] }
//     markdown: every week, newest first, readable on its own
//   importAll(store, json) → number of weeks written (into weeks not yet saved)

import { sortedDates, unescapeText } from '../week/serialize.js';
import { formatDayHeader, formatWeekRange } from '../week/dates.js';
import { assertValidWeek } from '../week/format.js';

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

export async function importAll(store, json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (data?.format !== EXPORT_FORMAT) throw new Error('Not a journal export file.');
  // Check everything before writing anything, so an import is all-or-nothing
  // (barring another device saving one of these weeks in the meantime).
  for (const { id, doc } of data.weeks) assertValidWeek(doc, id);
  for (const { id } of data.weeks) {
    if ((await store.getWeek(id)).version !== 0) {
      throw new Error(`Week ${id} already exists; import only into weeks that haven't been saved.`);
    }
  }
  let written = 0;
  for (const { id, doc } of data.weeks) {
    const res = await store.putWeek(id, doc, 0);
    if (!res.ok) throw new Error(`Week ${id} already exists; import only into weeks that haven't been saved.`);
    written++;
  }
  return written;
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
          out.push(`${'  '.repeat(depth)}- ${box}${unescapeText(n.text)}`);
          walk(n.children, depth + 1);
        }
      })(nodes, 0);
      out.push('');
    }
  }
  return out.join('\n');
}
