// GET  /api/blob → { text, version }            (version 0 = nothing saved yet)
// PUT  /api/blob { text, baseVersion } → { version }
//                or 409 { text, version } if baseVersion is stale.
// This is the C2 "optimistic versioning" scheme from design.md, in miniature.

const ID = 'spike';

// Create the table on first use (once per isolate), so there's no separate
// migration step for the spike. Same statement as schema.sql.
let ready = null;
const init = (db) => (ready ??= db.prepare(
  'CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, text TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)',
).run());

export async function onRequestGet({ env }) {
  await init(env.DB);
  const row = await env.DB.prepare('SELECT text, version FROM blobs WHERE id = ?').bind(ID).first();
  return Response.json(row ?? { text: '', version: 0 });
}

export async function onRequestPut({ env, request }) {
  await init(env.DB);
  const { text, baseVersion } = await request.json();
  if (typeof text !== 'string' || !Number.isInteger(baseVersion)) {
    return Response.json({ error: 'expected { text: string, baseVersion: integer }' }, { status: 400 });
  }
  const now = new Date().toISOString();
  const result = baseVersion === 0
    ? await env.DB.prepare('INSERT INTO blobs (id, text, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT (id) DO NOTHING')
      .bind(ID, text, now).run()
    : await env.DB.prepare('UPDATE blobs SET text = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?')
      .bind(text, now, ID, baseVersion).run();

  const row = await env.DB.prepare('SELECT text, version FROM blobs WHERE id = ?').bind(ID).first();
  if (result.meta.changes === 0) return Response.json(row, { status: 409 });
  return Response.json({ version: row.version });
}
