// The Journal Worker. Static files (the built app) are served from ../dist
// by the assets binding; only /api/* reaches this code.
//
//   POST /api/login, GET /api/session, POST /api/logout, POST /api/logout-all
//   GET /api/weeks, GET|PUT /api/weeks/:id        (signed-in only)
//   GET /api/backup (status), POST /api/backup (back up now)   (signed-in only)
//
// Plus the nightly backup to GitHub (cron trigger in wrangler.jsonc; backup.js).
//   POST /api/test/reset                          (only if ALLOW_TEST_RESET=1, for tests)

import { login, session, logout, logoutAll, currentSession } from './auth.js';
import { listWeeks, getWeek, putWeek } from './weeks.js';
import { runBackup, backupStatus } from './backup.js';

const json = (body, status = 200) => Response.json(body, { status });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Server-Timing: how long the Worker spent (mostly waiting on D1), so the
    // app can tell server time from network time (src/perf.js).
    const t0 = Date.now();
    const res = await api(request, env, url);
    const out = new Response(res.body, res);
    out.headers.set('server-timing', `app;dur=${Date.now() - t0}`);
    return out;
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runBackup(env));
  },
};

async function api(request, env, url) {
  const { pathname } = url;
  // Same-origin only for anything that changes state: the session cookie is
  // SameSite=Strict already; this also refuses cross-site form posts.
  if (request.method !== 'GET' && !sameOrigin(request, url)) return json({ error: 'cross-origin request refused' }, 403);

  const route = `${request.method} ${pathname}`;
  try {
    if (route === 'POST /api/login') return await login(request, env);
    if (route === 'GET /api/session') return await session(request, env);
    if (route === 'POST /api/logout') return await logout(request, env);
    if (route === 'POST /api/logout-all') return await logoutAll(request, env);

    if (!(await currentSession(request, env))) return json({ error: 'signed out' }, 401);

    if (route === 'GET /api/weeks') return await listWeeks(env);
    const week = pathname.match(/^\/api\/weeks\/([^/]+)$/);
    if (week && request.method === 'GET') return await getWeek(env, decodeURIComponent(week[1]));
    if (week && request.method === 'PUT') return await putWeek(env, decodeURIComponent(week[1]), request);

    if (route === 'GET /api/backup') return json(await backupStatus(env));
    if (route === 'POST /api/backup') return json(await runBackup(env));

    if (route === 'POST /api/test/reset' && env.ALLOW_TEST_RESET === '1') {
      await env.DB.batch(['weeks', 'login_failures', 'backup_status'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  } catch (err) {
    console.error(route, err);
    return json({ error: 'server error' }, 500);
  }
}

function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  return !origin || origin === url.origin; // no Origin header: not a browser cross-site request
}
