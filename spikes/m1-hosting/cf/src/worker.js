// CF variant: a Worker serving the static app (from ./public) plus a tiny API.
//
// GET  /api/blob → { text, version }            (version 0 = nothing saved yet)
// PUT  /api/blob { text, baseVersion } → { version }
//                or 409 { text, version } if baseVersion is stale.
// Sign-in: /api/login, /api/session, /api/logout, /api/logout-all (auth.js).
// /api/blob requires a session.
//
// The version check is the C2 "optimistic versioning" scheme from design.md,
// in miniature. Everything else falls through to the static assets.

import { AUTH_SCHEMA, login, session, logout, logoutAll, currentSession } from './auth.js';

const ID = 'spike';

// Create tables on first use (once per isolate): no separate migration step.
let ready = null;
const init = (db) => (ready ??= db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, text TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)'),
  ...AUTH_SCHEMA.map((sql) => db.prepare(sql)),
]));

async function getBlob(env) {
  const row = await env.DB.prepare('SELECT text, version FROM blobs WHERE id = ?').bind(ID).first();
  return Response.json(row ?? { text: '', version: 0 });
}

async function putBlob(env, request) {
  const { text, baseVersion } = await request.json().catch(() => ({}));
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

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    await init(env.DB);
    const route = `${request.method} ${pathname}`;

    if (route === 'POST /api/login') return login(request, env);
    if (route === 'GET /api/session') return session(request, env);
    if (route === 'POST /api/logout') return logout(request, env);
    if (route === 'POST /api/logout-all') return logoutAll(request, env);

    // Everything below needs a signed-in session.
    if (!(await currentSession(request, env))) return Response.json({ error: 'signed out' }, { status: 401 });
    if (route === 'GET /api/blob') return getBlob(env);
    if (route === 'PUT /api/blob') return putBlob(env, request);
    return Response.json({ error: 'not found' }, { status: 404 });
  },
};
