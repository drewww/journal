// Loading people from a spreadsheet (docs/thinking/people.md): parse a CSV /
// TSV, match its rows to the people already in the table, and turn that into
// SQL. Used by people.mjs; kept separate so it can be tested on its own.
//
//   parseTable(text)                       → { headers, rows }  rows: arrays of cells
//   planLoad({ text, columns, existing })  → the plan (what would change)
//   loadSQL(plan)                          → SQL for it
//
// Matching, so loading the same sheet again never doubles anyone:
//   1. the same email, when the table has an email column and both have one;
//   2. otherwise the same name, ignoring case;
//   3. otherwise, someone made in the app with only a first name ("Priya")
//      that is the first word of exactly one row's name ("Priya Shah");
//   4. otherwise a new person.
// Nobody is ever deleted. An empty cell never blanks a value, and a name that
// differs only in case isn't rewritten.
//
// The name comes from a "Name" (or "Full name") column, or else from
// "First name" + "Last name" columns (also "Given name" / "Surname" etc.).

import { validateNewPerson, newPersonId } from '../../src/people/people.js';

/** Columns the load never writes: the table keeps them itself. */
const MANAGED = new Set(['id', 'created_at', 'updated_at', 'merged_into']);

/** "Job Title", "job_title", "JobTitle" → "jobtitle", to match headers to columns. */
const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const lower = (s) => String(s ?? '').trim().toLowerCase();
const firstWord = (name) => lower(name).split(/\s+/)[0];

/**
 * Parse CSV, or TSV (what copying cells from a spreadsheet gives). The
 * delimiter is a tab if the first line has one, else a comma. Handles quoted
 * cells ("a, b", "say ""hi""", line breaks inside quotes).
 */
export function parseTable(text) {
  text = text.replace(/^﻿/, '');
  const delimiter = text.split('\n', 1)[0].includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') {
      quoted = true;
    } else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += c;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  return { headers: (nonEmpty[0] ?? []).map((h) => h.trim()), rows: nonEmpty.slice(1) };
}

/**
 * What loading `text` would do.
 *
 * @param columns   the people table's columns (PRAGMA table_info)
 * @param existing  its rows (snake_case keys, as D1 returns them)
 * @returns {
 *   added:     [{ id, name, …columns }]
 *   updated:   [{ id, name, changes: { column: [old, new] }, how }]   how: 'email' | 'name' | 'first name'
 *   unchanged: [{ id, name }]
 *   skipped:   [{ line, reason }]
 *   ignored:   [header]   headers with no matching column
 *   loaded:    [column]   the columns the sheet fills
 * }
 */
export function planLoad({ text, columns, existing, now = new Date().toISOString(), newId = newPersonId }) {
  const { headers, rows } = parseTable(text);
  const writable = columns.filter((c) => !MANAGED.has(c));
  const columnFor = new Map(writable.map((c) => [squash(c), c]));
  columnFor.set('fullname', 'name');
  const map = headers.map((h) => columnFor.get(squash(h)) ?? null);
  // No Name column: build it from first and last names, if the sheet has them.
  const FIRST = ['firstname', 'first', 'givenname', 'forename', 'preferredfirstname'];
  const LAST = ['lastname', 'last', 'surname', 'familyname'];
  const first = map.includes('name') ? -1 : headers.findIndex((h) => FIRST.includes(squash(h)));
  const last = map.includes('name') ? -1 : headers.findIndex((h) => LAST.includes(squash(h)));
  if (!map.includes('name') && first < 0) {
    throw new Error(`The sheet needs a "Name" column, or "First name" and "Last name". Its headers: ${headers.join(', ') || '(none)'}`);
  }
  const ignored = headers.filter((h, i) => !map[i] && h && i !== first && i !== last);
  const loaded = [...new Set([...(first >= 0 ? ['name'] : []), ...map.filter(Boolean)])];

  const plan = { added: [], updated: [], unchanged: [], skipped: [], ignored, loaded };
  const live = existing.filter((p) => !p.merged_into);
  const byEmail = new Map(live.filter((p) => p.email).map((p) => [lower(p.email), p]));
  const byName = new Map(live.map((p) => [lower(p.name), p]));
  const matched = new Map(); // existing id → line, so one person isn't matched twice
  const seen = new Set(); // names and emails already in the sheet
  const pending = []; // rows with no match yet: { line, values }

  rows.forEach((cells, i) => {
    const line = i + 2; // 1-based, after the header
    const values = {};
    map.forEach((col, j) => {
      const v = (cells[j] ?? '').trim();
      if (col && v) values[col] = v;
    });
    if (first >= 0) {
      const [given, family] = [cells[first], last >= 0 ? cells[last] : ''].map((c) => (c ?? '').trim());
      if (given) values.name = family ? `${given} ${family}` : given; // a last name alone isn't a name to mention
    }
    if (!values.name) return plan.skipped.push({ line, reason: 'no name' });
    const keys = [`name:${lower(values.name)}`, ...(values.email ? [`email:${lower(values.email)}`] : [])];
    if (keys.some((k) => seen.has(k))) return plan.skipped.push({ line, reason: `"${values.name}" is already in the sheet` });
    keys.forEach((k) => seen.add(k));

    const byMail = values.email ? byEmail.get(lower(values.email)) : null;
    const person = byMail ?? byName.get(lower(values.name));
    if (person && !matched.has(person.id)) {
      matched.set(person.id, line);
      return update(person, values, byMail ? 'email' : 'name');
    }
    pending.push({ line, values });
  });

  // First names: someone made in the app as just "Priya", and exactly one
  // unmatched row whose name starts with that word.
  for (const person of live) {
    if (matched.has(person.id) || /\s/.test(person.name.trim())) continue;
    const name = lower(person.name);
    const twins = live.filter((p) => !matched.has(p.id) && lower(p.name) === name);
    const rowsFor = pending.filter((r) => firstWord(r.values.name) === name);
    if (twins.length !== 1 || rowsFor.length !== 1) continue;
    matched.set(person.id, rowsFor[0].line);
    pending.splice(pending.indexOf(rowsFor[0]), 1);
    update(person, rowsFor[0].values, 'first name');
  }

  for (const { line, values } of pending) {
    const person = { id: newId(), ...values };
    const problems = validateNewPerson(person);
    if (problems.length) plan.skipped.push({ line, reason: problems.join('; ') });
    else plan.added.push(person);
  }
  plan.now = now;
  return plan;

  function update(person, values, how) {
    const changes = {};
    for (const [col, v] of Object.entries(values)) {
      const same = col === 'name' ? lower(person.name) === lower(v) : String(person[col] ?? '') === v;
      if (!same) changes[col] = [person[col] ?? null, v]; // a name differing only in case stays as it is
    }
    if (Object.keys(changes).length) plan.updated.push({ id: person.id, name: person.name, changes, how });
    else plan.unchanged.push({ id: person.id, name: person.name });
  }
}

const q = (v) => (v == null ? 'NULL' : `'${String(v).replaceAll("'", "''")}'`);

/** The plan as SQL: an UPDATE per changed person, an INSERT per new one. */
export function loadSQL(plan) {
  const sql = [];
  for (const { id, changes } of plan.updated) {
    const set = Object.entries(changes).map(([col, [, v]]) => `${col} = ${q(v)}`);
    sql.push(`UPDATE people SET ${set.join(', ')}, updated_at = ${q(plan.now)} WHERE id = ${q(id)};`);
  }
  for (const person of plan.added) {
    const cols = Object.keys(person);
    sql.push(`INSERT INTO people (${[...cols, 'created_at', 'updated_at'].join(', ')}) `
      + `VALUES (${[...cols.map((c) => q(person[c])), q(plan.now), q(plan.now)].join(', ')});`);
  }
  return sql.length ? `${sql.join('\n')}\n` : '';
}

/** A short report of the plan, for the dry run. */
export function describePlan(plan, { show = 5 } = {}) {
  const out = [];
  const total = plan.added.length + plan.updated.length + plan.unchanged.length;
  out.push(`${total} people in the sheet: ${plan.added.length} new, ${plan.updated.length} updated, `
    + `${plan.unchanged.length} unchanged${plan.skipped.length ? `; ${plan.skipped.length} rows skipped` : ''}.`);
  out.push(`Columns loaded: ${plan.loaded.join(', ')}`);
  if (plan.ignored.length) out.push(`Ignored columns (no such column in the table): ${plan.ignored.join(', ')}`);
  const list = (title, items, fmt) => {
    if (!items.length) return;
    out.push('', `${title}:`);
    for (const item of items.slice(0, show)) out.push(`  ${fmt(item)}`);
    if (items.length > show) out.push(`  … and ${items.length - show} more`);
  };
  list('New', plan.added, (p) => p.name);
  list('Updated', plan.updated, (u) => `${u.name} (matched by ${u.how}): `
    + Object.entries(u.changes).map(([c, [a, b]]) => `${c} ${a ?? '–'} → ${b}`).join(', '));
  list('Skipped', plan.skipped, (s) => `line ${s.line}: ${s.reason}`);
  return out.join('\n');
}
