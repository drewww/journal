// Start a local copy of the Journal Worker (`wrangler dev`) for tests:
// throwaway database, a known test password, and the test-only reset route.

import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../server/tools/password.mjs';

export const TEST_PASSWORD = 'test-password-for-local-only';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const serverDir = join(root, 'server');
const wrangler = join(serverDir, 'node_modules/.bin/wrangler');

/**
 * @param vars  extra Worker vars (e.g. the backup settings, pointed at a fake GitHub)
 */
export async function startServer({ port, build = false, vars = {} }) {
  const dist = join(root, 'dist');
  if (build) execFileSync('npx', ['vite', 'build'], { cwd: root, stdio: 'ignore', env: { ...process.env, JOURNAL_TEST: '1' } });
  if (!existsSync(join(dist, 'index.html'))) {
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>placeholder</title>');
  }
  const persist = mkdtempSync(join(tmpdir(), 'journal-test-'));
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
  execFileSync(wrangler, ['d1', 'migrations', 'apply', 'journal', '--local', '--persist-to', persist], { cwd: serverDir, env, stdio: 'ignore' });

  const hash = await hashPassword(TEST_PASSWORD);
  const child = spawn(wrangler, [
    'dev', '--port', String(port), '--persist-to', persist, '--log-level', 'warn',
    '--var', `PASSWORD_HASH:${hash}`, '--var', 'ALLOW_TEST_RESET:1',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
    '--test-scheduled', // GET /__scheduled runs the cron handler
  ], { cwd: serverDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });

  const url = `http://localhost:${port}`;
  for (let i = 0; i < 150; i++) {
    try {
      const res = await fetch(`${url}/api/weeks`); // 401 = up
      if (res.status === 401) break;
    } catch { /* not up yet */ }
    if (child.exitCode !== null) throw new Error(`wrangler dev exited:\n${output}`);
    await new Promise((r) => setTimeout(r, 200));
    if (i === 149) throw new Error(`wrangler dev didn't start:\n${output}`);
  }
  return {
    url,
    stop() {
      child.kill();
      rmSync(persist, { recursive: true, force: true });
    },
  };
}

/** Sign in with the test password; returns a fetch that sends the session cookie. */
export async function signedInFetch(url) {
  const res = await fetch(`${url}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: TEST_PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return (input, init = {}) => fetch(input, { ...init, headers: { ...init.headers, cookie } });
}
