// SQL that loads an export file (the Export button's JSON, or
// journal-export.json from the GitHub backup) into the weeks table.
// Used by restore.mjs; kept separate so it can be tested on its own.

import { validateWeek } from '../../src/week/format.js';
import { EXPORT_FORMAT } from '../../src/export/export.js';

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

/**
 * @param replace  false: only weeks the database doesn't have (safe default);
 *                 true: overwrite, bumping each week's version so open
 *                 devices notice
 * @returns { sql, weeks }
 */
export function restoreSQL(text, { replace = false, now = new Date().toISOString() } = {}) {
  const data = JSON.parse(text);
  if (data?.format !== EXPORT_FORMAT) throw new Error('Not a journal export file.');
  const problems = data.weeks.flatMap(({ id, doc }) => validateWeek(doc, id).map((p) => `${id}: ${p}`));
  if (problems.length) throw new Error(`Invalid weeks in the export:\n  ${problems.slice(0, 10).join('\n  ')}`);
  const conflict = replace
    ? 'ON CONFLICT (id) DO UPDATE SET doc = excluded.doc, version = weeks.version + 1, updated_at = excluded.updated_at'
    : 'ON CONFLICT (id) DO NOTHING';
  const sql = data.weeks.map(({ id, doc }) =>
    `INSERT INTO weeks (id, doc, version, updated_at) VALUES (${q(id)}, ${q(JSON.stringify(doc))}, 1, ${q(now)}) ${conflict};`);
  return { sql: `${sql.join('\n')}\n`, weeks: data.weeks.map((w) => w.id) };
}
