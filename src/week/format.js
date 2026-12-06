// The stored week format (docs/thinking/design.md Decision B) and its validation.
//
//   {
//     schemaVersion: 1,
//     week: '2026-W49',
//     days: { '2026-12-02': [node, …], … }
//   }
//   node = { id, kind: 'note'|'open'|'done', text, created, updated, completed|null, collapsed?, children: [node] }
//
// `collapsed: true` (optional, only on a bullet with children) means its
// children are folded away. Older versions of the app ignore it and drop it
// when they save, which just expands the bullet again, so it didn't need a
// new schemaVersion.
// `text` is an HTML-subset string: escaped plain text plus <a href> links and
// <strong> / <em> (bold / italic; older versions drop them on load). This format is
// permanent: any change bumps schemaVersion and comes with a migration.
// Shared by the client and (in M3) the server, which rejects invalid docs.

import { isWeekId, weekDates } from './dates.js';

export const SCHEMA_VERSION = 1;
export const KINDS = ['note', 'open', 'done'];

export function emptyWeek(weekId) {
  return { schemaVersion: SCHEMA_VERSION, week: weekId, days: {} };
}

const isStr = (v) => typeof v === 'string';
const MAX_DEPTH = 64;

/** Problems with a week doc, as human-readable strings ([] if valid). */
export function validateWeek(doc, expectedId) {
  const problems = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['not an object'];
  if (doc.schemaVersion !== SCHEMA_VERSION) problems.push(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (!isWeekId(doc.week)) problems.push(`bad week id: ${JSON.stringify(doc.week)}`);
  else if (expectedId && doc.week !== expectedId) problems.push(`week ${doc.week} does not match ${expectedId}`);
  if (!doc.days || typeof doc.days !== 'object' || Array.isArray(doc.days)) return [...problems, 'days must be an object'];

  const allowed = isWeekId(doc.week) ? new Set(weekDates(doc.week)) : null;
  const ids = new Set();
  for (const [date, nodes] of Object.entries(doc.days)) {
    if (allowed && !allowed.has(date)) problems.push(`day ${date} is not in ${doc.week}`);
    if (!Array.isArray(nodes)) {
      problems.push(`day ${date} must be an array`);
      continue;
    }
    checkNodes(nodes, `${date}`, 0, ids, problems);
  }
  return problems;
}

function checkNodes(nodes, path, depth, ids, problems) {
  if (depth > MAX_DEPTH) {
    problems.push(`${path}: nested deeper than ${MAX_DEPTH}`);
    return;
  }
  nodes.forEach((n, i) => {
    const at = `${path}[${i}]`;
    if (!n || typeof n !== 'object') {
      problems.push(`${at}: not an object`);
      return;
    }
    if (!isStr(n.id) || !n.id) problems.push(`${at}: missing id`);
    else if (ids.has(n.id)) problems.push(`${at}: duplicate id ${n.id}`);
    else ids.add(n.id);
    if (!KINDS.includes(n.kind)) problems.push(`${at}: bad kind ${JSON.stringify(n.kind)}`);
    if (!isStr(n.text)) problems.push(`${at}: text must be a string`);
    if (!isStr(n.created)) problems.push(`${at}: created must be a string`);
    if (!isStr(n.updated)) problems.push(`${at}: updated must be a string`);
    if (!(n.completed === null || isStr(n.completed))) problems.push(`${at}: completed must be null or a string`);
    if (n.collapsed !== undefined && typeof n.collapsed !== 'boolean') problems.push(`${at}: collapsed must be a boolean`);
    if (!Array.isArray(n.children)) problems.push(`${at}: children must be an array`);
    else checkNodes(n.children, at, depth + 1, ids, problems);
  });
}

export class InvalidWeekError extends Error {
  constructor(problems) {
    super(`Invalid week: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ' …' : ''}`);
    this.problems = problems;
  }
}

export function assertValidWeek(doc, expectedId) {
  const problems = validateWeek(doc, expectedId);
  if (problems.length) throw new InvalidWeekError(problems);
}
