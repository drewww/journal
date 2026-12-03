// The weeks API: the server side of the storage interface
// (src/storage/interface.js). Docs are validated with the same code the
// client uses (src/week/format.js), so the server never stores a bad week.
//
//   GET /api/weeks          → [{ id, version, updatedAt }]  newest first
//   GET /api/weeks/:id      → { doc | null, version }
//   PUT /api/weeks/:id      { doc, baseVersion } → { version }
//                            | 409 { doc, version }  (baseVersion is stale)
//                            | 400 { error, problems }

import { validateWeek } from '../../src/week/format.js';
import { isWeekId } from '../../src/week/dates.js';

const MAX_BODY = 2 * 1024 * 1024; // a busy week is ~100 KB

const bad = (error, extra = {}) => Response.json({ error, ...extra }, { status: 400 });

export async function listWeeks(env) {
  const { results } = await env.DB.prepare('SELECT id, version, updated_at FROM weeks ORDER BY id DESC').all();
  return Response.json(results.map((r) => ({ id: r.id, version: r.version, updatedAt: r.updated_at })));
}

export async function getWeek(env, id) {
  if (!isWeekId(id)) return bad(`bad week id: ${id}`);
  const row = await env.DB.prepare('SELECT doc, version FROM weeks WHERE id = ?').bind(id).first();
  return Response.json(row ? { doc: JSON.parse(row.doc), version: row.version } : { doc: null, version: 0 });
}

export async function putWeek(env, id, request) {
  if (!isWeekId(id)) return bad(`bad week id: ${id}`);
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > MAX_BODY) return Response.json({ error: 'too large' }, { status: 413 });

  let body;
  try {
    body = await request.json();
  } catch {
    return bad('body must be JSON');
  }
  const { doc, baseVersion } = body ?? {};
  if (!Number.isInteger(baseVersion) || baseVersion < 0) return bad('baseVersion must be a non-negative integer');
  const problems = validateWeek(doc, id);
  if (problems.length) return bad('invalid week', { problems });

  const json = JSON.stringify(doc);
  const now = new Date().toISOString();
  // Conditional write: succeeds only if the stored version is baseVersion.
  const result = baseVersion === 0
    ? await env.DB.prepare('INSERT INTO weeks (id, doc, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT (id) DO NOTHING')
      .bind(id, json, now).run()
    : await env.DB.prepare('UPDATE weeks SET doc = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?')
      .bind(json, now, id, baseVersion).run();

  if (result.meta.changes === 1) return Response.json({ version: baseVersion + 1 });
  const row = await env.DB.prepare('SELECT doc, version FROM weeks WHERE id = ?').bind(id).first();
  return Response.json(row ? { doc: JSON.parse(row.doc), version: row.version } : { doc: null, version: 0 }, { status: 409 });
}
