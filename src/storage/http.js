// Server storage backend: the storage interface (./interface.js) over the
// Worker's /api/weeks. Must pass the shared contract suite
// (tests-server/http-store.test.js runs it against `wrangler dev`).
//
// Errors:
//   - not signed in   → rejects with UnauthorizedError (and calls onUnauthorized)
//   - invalid doc     → rejects with InvalidWeekError (checked before sending, too)
//   - network/server  → rejects with Error; callers (the saver) retry

import { assertValidWeek, InvalidWeekError } from '../week/format.js';
import { isWeekId } from '../week/dates.js';
import { validateNewPerson, InvalidPersonError } from '../people/people.js';

export class UnauthorizedError extends Error {
  constructor() {
    super('Signed out');
    this.unauthorized = true;
  }
}

/**
 * @param base            URL prefix ('' = same origin)
 * @param fetch           injectable for tests
 * @param onUnauthorized  () when the server says we're signed out
 */
export function createHttpStore({ base = '', fetch = globalThis.fetch.bind(globalThis), onUnauthorized = () => {} } = {}) {
  async function call(method, path, body, { keepalive = false } = {}) {
    const json = body ? JSON.stringify(body) : undefined;
    const res = await fetch(`${base}${path}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: json,
      // Browsers refuse keepalive bodies over 64 KB; a big week relies on the local draft instead.
      keepalive: keepalive && (json?.length ?? 0) < 60_000,
    });
    if (res.status === 401) {
      onUnauthorized();
      throw new UnauthorizedError();
    }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  const checkId = (id) => {
    if (!isWeekId(id)) throw new TypeError(`bad week id: ${id}`);
  };

  return {
    kind: 'http',

    async getWeek(id) {
      checkId(id);
      const { status, data } = await call('GET', `/api/weeks/${id}`);
      if (status !== 200) throw new Error(data.error ?? `HTTP ${status}`);
      return { doc: data.doc, version: data.version };
    },

    /** In requests of up to 100 weeks (the server's limit, server/src/weeks.js), all at once. */
    async getWeeks(ids) {
      ids.forEach(checkId);
      const chunks = [];
      for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
      const parts = await Promise.all(chunks.map(async (chunk) => {
        const { status, data } = await call('GET', `/api/weeks?ids=${chunk.join(',')}`);
        if (status !== 200) throw new Error(data.error ?? `HTTP ${status}`);
        return data;
      }));
      return parts.flat();
    },

    /** `keepalive` lets a save finish while the page is being closed (pagehide). */
    async putWeek(id, doc, baseVersion, { keepalive = false } = {}) {
      checkId(id);
      assertValidWeek(doc, id);
      const { status, data } = await call('PUT', `/api/weeks/${id}`, { doc, baseVersion }, { keepalive });
      if (status === 200) return { ok: true, version: data.version };
      if (status === 409) return { ok: false, conflict: true, doc: data.doc, version: data.version };
      if (status === 400 && data.problems) throw new InvalidWeekError(data.problems);
      throw new Error(data.error ?? `HTTP ${status}`);
    },

    async listWeeks() {
      const { status, data } = await call('GET', '/api/weeks');
      if (status !== 200) throw new Error(data.error ?? `HTTP ${status}`);
      return data;
    },

    async listPeople() {
      const { status, data } = await call('GET', '/api/people');
      if (status !== 200) throw new Error(data.error ?? `HTTP ${status}`);
      return data;
    },

    async addPerson({ id, name }) {
      const problems = validateNewPerson({ id, name });
      if (problems.length) throw new InvalidPersonError(problems);
      const { status, data } = await call('PUT', `/api/people/${id}`, { name });
      if (status === 200) return { created: data.created };
      if (status === 400 && data.problems) throw new InvalidPersonError(data.problems);
      throw new Error(data.error ?? `HTTP ${status}`);
    },
  };
}

// --- session endpoints (used by the sign-in screen) ---------------------------

export async function signIn(password, base = '') {
  const res = await fetch(`${base}/api/login`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export async function signOut({ everywhere = false } = {}, base = '') {
  await fetch(`${base}/api/${everywhere ? 'logout-all' : 'logout'}`, { method: 'POST', credentials: 'same-origin' });
}
