// People (docs/thinking/people.md): the rows of the server's `people` table,
// as the app sees them. Shared by the app, the server and the load tool.
//
//   person = { id, name, createdAt, updatedAt, mergedInto, …any later columns }
//
// The table starts with names only; later migrations add columns (nickname,
// title, team, …). Every column is passed along as-is (snake_case in the
// database, camelCase here), so a new column can be filled before the app
// uses it.

import { randomId } from '../editor/ids.js';

export const MAX_NAME = 200;

export const newPersonId = () => randomId('p_');
export const isPersonId = (id) => typeof id === 'string' && /^p_[0-9a-z]{6,32}$/.test(id);

/** Problems with a new person ({ id, name }) as strings; [] if it's fine. */
export function validateNewPerson(p) {
  const problems = [];
  if (!isPersonId(p?.id)) problems.push(`bad person id: ${p?.id}`);
  if (typeof p?.name !== 'string' || !p.name.trim()) problems.push('name must be a non-empty string');
  else if (p.name.length > MAX_NAME) problems.push(`name must be at most ${MAX_NAME} characters`);
  return problems;
}

export class InvalidPersonError extends Error {
  constructor(problems) {
    super(`Invalid person: ${problems.join('; ')}`);
    this.problems = problems;
  }
}

export const snakeToCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
export const camelToSnake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** A database row → a person: every column, camelCased. */
export function rowToPerson(row) {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [snakeToCamel(k), v]));
}

/** People in list order: by name, ignoring case. */
export const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1);
