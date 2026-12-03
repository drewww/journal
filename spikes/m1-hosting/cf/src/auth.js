// Same-origin sign-in for an installed (home-screen) app.
//
// Why not Cloudflare Access: its login is a chain of cross-site redirects,
// which iOS home-screen apps handle unreliably (see README findings). Here,
// everything happens on the app's own origin:
//
//   POST /api/login {password}  → checks against PASSWORD_HASH (a PBKDF2 hash
//                                 stored as a Worker secret), creates a session,
//                                 sets a long-lived HttpOnly cookie.
//   GET  /api/session           → { signedIn, created } and renews the cookie.
//   POST /api/logout            → ends this device's session.
//   POST /api/logout-all        → ends every session (the "revoke" test).
//
// Sessions: the cookie holds a random 256-bit token; D1 stores only its
// SHA-256, so a copy of the database can't be used to sign in.

const COOKIE = 'np_session';
const SESSION_DAYS = 365;
const RENEW_AFTER_MS = 24 * 3600 * 1000; // touch last_seen / renew cookie at most daily

// Failed-login limits: per IP, plus a global ceiling.
const PER_IP = { max: 5, windowMs: 15 * 60 * 1000 };
const GLOBAL = { max: 30, windowMs: 60 * 60 * 1000 };

export const AUTH_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     created_at TEXT NOT NULL,
     last_seen TEXT NOT NULL,
     label TEXT
   )`,
  `CREATE TABLE IF NOT EXISTS login_failures (
     key TEXT PRIMARY KEY,
     count INTEGER NOT NULL,
     window_start INTEGER NOT NULL
   )`,
];

// ---------------------------------------------------------------------------
// crypto helpers

const enc = new TextEncoder();
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function equal(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyPassword(password, stored) {
  const [scheme, iter, saltB64, hashB64] = (stored ?? '').split('$');
  if (scheme !== 'pbkdf2-sha256') return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations: Number(iter) }, key, 256);
  return equal(new Uint8Array(bits), fromB64(hashB64));
}

const sha256 = async (s) => toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

// ---------------------------------------------------------------------------
// cookies

function readCookie(request) {
  const header = request.headers.get('cookie') ?? '';
  const m = header.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

const sessionCookie = (token, secure) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
const clearCookie = (secure) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;
const isSecure = (request) => new URL(request.url).protocol === 'https:';

// ---------------------------------------------------------------------------
// rate limiting

async function tooManyFailures(db, keys) {
  const now = Date.now();
  for (const [key, { max, windowMs }] of keys) {
    const row = await db.prepare('SELECT count, window_start FROM login_failures WHERE key = ?').bind(key).first();
    if (row && now - row.window_start < windowMs && row.count >= max) {
      return Math.ceil((row.window_start + windowMs - now) / 1000);
    }
  }
  return 0;
}

async function recordFailure(db, keys) {
  const now = Date.now();
  for (const [key, { windowMs }] of keys) {
    await db.prepare(`
      INSERT INTO login_failures (key, count, window_start) VALUES (?1, 1, ?2)
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN ?2 - window_start >= ?3 THEN 1 ELSE count + 1 END,
        window_start = CASE WHEN ?2 - window_start >= ?3 THEN ?2 ELSE window_start END
    `).bind(key, now, windowMs).run();
  }
}

// ---------------------------------------------------------------------------
// handlers

export async function login(request, env) {
  if (!env.PASSWORD_HASH) return Response.json({ error: 'No password set yet (run npm run set-password).' }, { status: 503 });
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const limits = [[`ip:${ip}`, PER_IP], ['global', GLOBAL]];

  const wait = await tooManyFailures(env.DB, limits);
  if (wait) return Response.json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} min.` }, { status: 429 });

  const { password } = await request.json().catch(() => ({}));
  if (typeof password !== 'string' || !(await verifyPassword(password, env.PASSWORD_HASH))) {
    await recordFailure(env.DB, limits);
    return Response.json({ error: 'Wrong password.' }, { status: 401 });
  }

  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = new Date().toISOString();
  const label = (request.headers.get('user-agent') ?? '').slice(0, 200);
  await env.DB.prepare('INSERT INTO sessions (token_hash, created_at, last_seen, label) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), now, now, label).run();
  return Response.json({ ok: true, created: now }, { headers: { 'set-cookie': sessionCookie(token, isSecure(request)) } });
}

/** The current session row (and token), or null. Touches last_seen at most daily. */
export async function currentSession(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  const row = await env.DB.prepare('SELECT token_hash, created_at, last_seen FROM sessions WHERE token_hash = ?')
    .bind(await sha256(token)).first();
  if (!row) return null;
  if (Date.now() - Date.parse(row.last_seen) > RENEW_AFTER_MS) {
    await env.DB.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?')
      .bind(new Date().toISOString(), row.token_hash).run();
    row.renew = true;
  }
  return { ...row, token };
}

export async function session(request, env) {
  const s = await currentSession(request, env);
  if (!s) return Response.json({ signedIn: false }, { status: 401, headers: { 'set-cookie': clearCookie(isSecure(request)) } });
  // Rolling expiry: re-issue the cookie so an app in regular use never times out.
  const headers = s.renew ? { 'set-cookie': sessionCookie(s.token, isSecure(request)) } : {};
  return Response.json({ signedIn: true, created: s.created_at, lastSeen: s.last_seen }, { headers });
}

export async function logout(request, env) {
  const token = readCookie(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return Response.json({ ok: true }, { headers: { 'set-cookie': clearCookie(isSecure(request)) } });
}

export async function logoutAll(request, env) {
  if (!(await currentSession(request, env))) return Response.json({ error: 'signed out' }, { status: 401 });
  const { meta } = await env.DB.prepare('DELETE FROM sessions').run();
  return Response.json({ ok: true, ended: meta.changes }, { headers: { 'set-cookie': clearCookie(isSecure(request)) } });
}
