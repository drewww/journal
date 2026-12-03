// CF variant: a Worker serving the static app (from ./public) plus a tiny API.
//
// GET  /api/blob → { text, version }            (version 0 = nothing saved yet)
// PUT  /api/blob { text, baseVersion } → { version }
//                or 409 { text, version } if baseVersion is stale.
// GET  /api/whoami → { email, iat, exp } from the Cloudflare Access JWT.
//
// The version check is the C2 "optimistic versioning" scheme from design.md,
// in miniature. Everything else falls through to the static assets.

const ID = 'spike';

// Create the table on first use (once per isolate): no separate migration step.
let ready = null;
const init = (db) => (ready ??= db.prepare(
  'CREATE TABLE IF NOT EXISTS blobs (id TEXT PRIMARY KEY, text TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)',
).run());

async function getBlob(env) {
  await init(env.DB);
  const row = await env.DB.prepare('SELECT text, version FROM blobs WHERE id = ?').bind(ID).first();
  return Response.json(row ?? { text: '', version: 0 });
}

async function putBlob(env, request) {
  await init(env.DB);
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

// Access adds a signed JWT to every request it lets through. The spike only
// reads the payload (to see when the session was issued); Access itself does
// the enforcement. The real app (M3) should verify the signature too.
function whoami(request) {
  const jwt = request.headers.get('cf-access-jwt-assertion');
  if (!jwt) return Response.json({ email: null, note: 'no Access JWT (local dev, or Access not enabled)' });
  const payload = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  return Response.json({ email: payload.email, iat: payload.iat, exp: payload.exp });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/blob' && request.method === 'GET') return getBlob(env);
    if (pathname === '/api/blob' && request.method === 'PUT') return putBlob(env, request);
    if (pathname === '/api/whoami') return whoami(request);
    if (pathname.startsWith('/api/')) return Response.json({ error: 'not found' }, { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
