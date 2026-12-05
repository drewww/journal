// Per-installation settings: journal.config.json at the repo root. Not in git
// (it's yours, not the app's); `npm run setup` writes it, docs/self-host.md
// explains it. Example: journal.config.example.json.
//
//   workerName    the Worker's name in Cloudflare                 "journal"
//   databaseName  the D1 database's name                          "journal"
//   databaseId    the D1 database's id (setup fills it in)
//   domain        your own (sub)domain, or null for the free workers.dev address
//   timeZone      decides when "today" starts                     "Europe/London"
//   accountId     only if your Cloudflare login has several accounts
//
// The committed server/wrangler.jsonc is generic (local dev and tests use it
// as is). Commands that touch your real Worker go through wrangler() below,
// which writes server/wrangler.deploy.json (base + your settings) and points
// wrangler at it.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = join(SERVER, '..');
export const CONFIG_PATH = process.env.JOURNAL_CONFIG ? resolve(process.env.JOURNAL_CONFIG) : join(ROOT, 'journal.config.json');
export const DEPLOY_CONFIG = join(SERVER, 'wrangler.deploy.json');
export const DEFAULT_TIME_ZONE = 'America/Los_Angeles';

const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

export function isTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return typeof tz === 'string' && tz.length > 0;
  } catch {
    return false;
  }
}

/** Problems with a settings object, as sentences ([] if fine). */
export function validateConfig(c) {
  if (!c || typeof c !== 'object') return ['the file must contain a JSON object'];
  const problems = [];
  if (!NAME.test(c.workerName ?? '')) problems.push('workerName: lowercase letters, digits and dashes');
  if (!NAME.test(c.databaseName ?? '')) problems.push('databaseName: lowercase letters, digits and dashes');
  if (!/^[0-9a-f-]{36}$/.test(c.databaseId ?? '')) problems.push('databaseId: the database id from `wrangler d1 create` (run npm run setup)');
  if (c.domain != null && !DOMAIN.test(c.domain)) problems.push('domain: a host name like journal.example.com, or null');
  if (!isTimeZone(c.timeZone)) problems.push('timeZone: an IANA zone like America/New_York');
  if (c.accountId != null && !/^[0-9a-f]{32}$/.test(c.accountId)) problems.push('accountId: 32 hex characters, or leave it out');
  return problems;
}

export function readConfig() {
  if (!existsSync(CONFIG_PATH)) {
    throw new Error(`No ${CONFIG_PATH}. Run \`npm run setup\` first (docs/self-host.md).`);
  }
  const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  const problems = validateConfig(config);
  if (problems.length) throw new Error(`${CONFIG_PATH}:\n  ${problems.join('\n  ')}`);
  return config;
}

/** JSON with // comments (wrangler.jsonc) → object. Leaves "//" inside strings alone. */
export function parseJSONC(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\') out += text[++i];
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else {
      out += ch;
    }
  }
  return JSON.parse(out);
}

/** The base wrangler config with this installation's settings applied. */
export function deployWranglerConfig(base, c) {
  const out = structuredClone(base);
  out.name = c.workerName;
  out.d1_databases = out.d1_databases.map((d) =>
    (d.binding === 'DB' ? { ...d, database_name: c.databaseName, database_id: c.databaseId } : d));
  if (c.domain) {
    out.routes = [{ pattern: c.domain, custom_domain: true }];
    out.workers_dev = false;
  } else {
    delete out.routes;
    out.workers_dev = true;
  }
  if (c.accountId) out.account_id = c.accountId;
  return out;
}

export function writeDeployConfig(config = readConfig()) {
  const base = parseJSONC(readFileSync(join(SERVER, 'wrangler.jsonc'), 'utf8'));
  const out = deployWranglerConfig(base, config);
  writeFileSync(DEPLOY_CONFIG, `${JSON.stringify(out, null, 2)}\n`);
  return out;
}

/**
 * Run wrangler against your real Worker/database (the settings above).
 * `input` is piped to stdin (for secrets); otherwise the terminal is shared.
 */
export function wrangler(args, { input, capture = false, config = readConfig() } = {}) {
  writeDeployConfig(config);
  return spawnSync('npx', ['wrangler', ...args, '--config', DEPLOY_CONFIG], {
    cwd: SERVER,
    input,
    stdio: [input != null ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...(config.accountId ? { CLOUDFLARE_ACCOUNT_ID: config.accountId } : {}) },
  });
}
