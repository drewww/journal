// The server backend must pass the same contract as the in-memory one,
// plus server-specific behavior (auth, validation, origin checks).
import { describe, it, expect, inject } from 'vitest';
import { storageContract, sampleWeek } from '../tests/storage-contract.js';
import { createHttpStore, UnauthorizedError } from '../src/storage/http.js';
import { signedInFetch, TEST_PASSWORD } from './server.js';

const url = inject('serverUrl');
const reset = (fetch) => fetch(`${url}/api/test/reset`, { method: 'POST' });

storageContract('server (wrangler dev + local D1)', async () => {
  const fetch = await signedInFetch(url);
  await reset(fetch);
  return createHttpStore({ base: url, fetch });
});

describe('server specifics', () => {
  it('refuses week access when signed out, and reports it', async () => {
    let told = 0;
    const store = createHttpStore({ base: url, onUnauthorized: () => told++ });
    await expect(store.getWeek('2026-W49')).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(store.putWeek('2026-W49', sampleWeek(), 0)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(store.listWeeks()).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(store.listPeople()).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(store.addPerson({ id: 'p_ella000001', name: 'Ella' })).rejects.toBeInstanceOf(UnauthorizedError);
    expect(told).toBe(5);
  });

  it('validates new people on the server too', async () => {
    const fetch = await signedInFetch(url);
    await reset(fetch);
    const put = (id, body) => fetch(`${url}/api/people/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect((await put('nope', { name: 'Ella' })).status).toBe(400);
    expect((await put('p_ella000001', { name: '' })).status).toBe(400);
    expect((await put('p_ella000001', { name: 'Ella' })).status).toBe(200);
  });

  it('validates on the server too (not just in the client)', async () => {
    const fetch = await signedInFetch(url);
    await reset(fetch);
    const doc = sampleWeek();
    doc.days['2026-12-02'][0].kind = 'bogus';
    const res = await fetch(`${url}/api/weeks/2026-W49`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ doc, baseVersion: 0 }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).problems).toContain('2026-12-02[0]: bad kind "bogus"');
    for (const [body, why] of [['not json', 'not JSON'], [JSON.stringify({ doc: sampleWeek(), baseVersion: -1 }), 'negative base']]) {
      const r = await fetch(`${url}/api/weeks/2026-W49`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body });
      expect(r.status, why).toBe(400);
    }
    expect((await (await fetch(`${url}/api/weeks/nonsense`)).status)).toBe(400);
    expect((await fetch(`${url}/api/weeks?ids=2026-W49,nonsense`)).status).toBe(400);
    const tooMany = Array.from({ length: 101 }, (_, i) => `${2020 + Math.floor(i / 52)}-W${String((i % 52) + 1).padStart(2, '0')}`);
    expect((await fetch(`${url}/api/weeks?ids=${tooMany.join(',')}`)).status).toBe(400);
  });

  it('refuses state-changing requests from other origins', async () => {
    const fetch = await signedInFetch(url);
    const res = await fetch(`${url}/api/weeks/2026-W49`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ doc: sampleWeek(), baseVersion: 0 }),
    });
    expect(res.status).toBe(403);
  });

  it('sign out everywhere ends every session', async () => {
    const a = await signedInFetch(url);
    const b = await signedInFetch(url);
    expect((await b(`${url}/api/weeks`)).status).toBe(200);
    await a(`${url}/api/logout-all`, { method: 'POST' });
    expect((await a(`${url}/api/weeks`)).status).toBe(401);
    expect((await b(`${url}/api/weeks`)).status).toBe(401);
  });

  it('serves the app for non-API paths', async () => {
    const res = await fetch(`${url}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch('text/html');
  });

  it('a signed-in device gets a fresh cookie once a day, so regular use never signs it out', async () => {
    const f = await signedInFetch(url);
    const cookieOn = async () => (await f(`${url}/api/weeks/2026-W49`)).headers.get('set-cookie');
    expect(await cookieOn()).toBeNull(); // just signed in: nothing to renew
    await f(`${url}/api/test/age-sessions`, { method: 'POST' });
    const renewed = await cookieOn();
    expect(renewed).toMatch(/journal_session=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=31536000/);
    expect(await cookieOn()).toBeNull(); // at most once a day
  });

  // Locks out this IP's sign-ins; a session from before the lockout clears it
  // afterwards (the test reset) so other test files can still sign in.
  it('wrong passwords are refused, then rate-limited (5 per 15 min per IP)', async () => {
    const before = await signedInFetch(url);
    const tryLogin = (password) => fetch(`${url}/api/login`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }),
    });
    for (let i = 0; i < 5; i++) expect((await tryLogin('wrong')).status).toBe(401);
    expect((await tryLogin(TEST_PASSWORD)).status).toBe(429); // even the right one, while locked
    await reset(before);
  });
});
