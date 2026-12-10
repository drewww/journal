// SQL that loads an export file (the Export button's JSON, or
// journal-export.json from the GitHub backup) into the weeks and people
// tables.
// Used by restore.mjs; kept separate so it can be tested on its own.

import { validateWeek } from '../../src/week/format.js';
import { EXPORT_FORMAT } from '../../src/export/export.js';
import { validateNewPerson, camelToSnake } from '../../src/people/people.js';

const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
const value = (v) => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : q(v));

/**
 * @param replace  false: only weeks and people the database doesn't have
 *                 (safe default); true: overwrite, bumping each week's
 *                 version so open devices notice
 * @returns { sql, weeks, people }
 */
export function restoreSQL(text, { replace = false, now = new Date().toISOString() } = {}) {
  const data = JSON.parse(text);
  if (data?.format !== EXPORT_FORMAT) throw new Error('Not a journal export file.');
  const problems = data.weeks.flatMap(({ id, doc }) => validateWeek(doc, id).map((p) => `${id}: ${p}`));
  if (problems.length) throw new Error(`Invalid weeks in the export:\n  ${problems.slice(0, 10).join('\n  ')}`);
  const people = data.people ?? []; // exports from before people had none
  const badPeople = people.flatMap((p) => validateNewPerson(p).map((m) => `${p.id}: ${m}`));
  if (badPeople.length) throw new Error(`Invalid people in the export:\n  ${badPeople.slice(0, 10).join('\n  ')}`);
  const conflict = replace
    ? 'ON CONFLICT (id) DO UPDATE SET doc = excluded.doc, version = weeks.version + 1, updated_at = excluded.updated_at'
    : 'ON CONFLICT (id) DO NOTHING';
  const sql = data.weeks.map(({ id, doc }) =>
    `INSERT INTO weeks (id, doc, version, updated_at) VALUES (${q(id)}, ${q(JSON.stringify(doc))}, 1, ${q(now)}) ${conflict};`);
  // People: every column they were exported with (the table must have them:
  // deploy first, which brings it up to date).
  for (const p of people) {
    const cols = Object.keys(p).map(camelToSnake);
    const odd = cols.find((c) => !/^[a-z][a-z0-9_]*$/.test(c));
    if (odd) throw new Error(`Odd column name for person ${p.id}: ${odd}`);
    const update = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
    sql.push(`INSERT INTO people (${cols.join(', ')}) VALUES (${Object.values(p).map(value).join(', ')}) `
      + (replace ? `ON CONFLICT (id) DO UPDATE SET ${update};` : 'ON CONFLICT (id) DO NOTHING;'));
  }
  return { sql: `${sql.join('\n')}\n`, weeks: data.weeks.map((w) => w.id), people: people.length };
}
