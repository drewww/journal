// The Notepad Worker. Static files (the built app) are served from ../dist
// by the assets binding; only /api/* reaches this code.
//
//   POST /api/login, GET /api/session, POST /api/logout, POST /api/logout-all
//   GET /api/weeks, GET|PUT /api/weeks/:id        (signed-in only)
//   POST /api/test/reset                          (only if ALLOW_TEST_RESET=1, for tests)

import { login, session, logout, logoutAll, currentSession } from './auth.js';
import { listWeeks, getWeek, putWeek } from './weeks.js';

const json = (body, status = 200) => Response.json(body, { status });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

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

      if (route === 'POST /api/test/reset' && env.ALLOW_TEST_RESET === '1') {
        await env.DB.batch([env.DB.prepare('DELETE FROM weeks'), env.DB.prepare('DELETE FROM login_failures')]);
        return json({ ok: true });
      }
      return json({ error: 'not found' }, 404);
    } catch (err) {
      console.error(route, err);
      return json({ error: 'server error' }, 500);
    }
  },
};

function sameOrigin(request, url) {
  const origin = request.headers.get('origin');
  return !origin || origin === url.origin; // no Origin header: not a browser cross-site request
}
