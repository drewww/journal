// Set up your own copy of the journal on Cloudflare (docs/self-host.md):
//
//   npm run setup
//
// Signs you in to Cloudflare if needed, asks a few questions, creates the
// database, and writes journal.config.json (your settings; not in git).
// Safe to run again: it reuses the database if it already exists.

import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { CONFIG_PATH, SERVER, isTimeZone, validateConfig } from '../server/tools/config.mjs';

// Typed answers at a prompt, or (for scripts) one answer per line piped in.
const piped = !process.stdin.isTTY;
const lines = piped ? (await new Promise((resolve) => {
  let text = '';
  process.stdin.on('data', (d) => { text += d; }).on('end', () => resolve(text.split('\n')));
})) : null;
const rl = piped ? null : createInterface({ input: process.stdin, output: process.stdout });
async function ask(q, def) {
  const prompt = def ? `${q} [${def}]: ` : `${q}: `;
  let answer;
  if (piped) {
    answer = lines.shift() ?? '';
    console.log(`${prompt}${answer}`);
  } else {
    answer = await rl.question(prompt);
  }
  return answer.trim() || def || '';
}
const previous = existsSync(CONFIG_PATH) ? JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) : {};
let accountId = previous.accountId ?? process.env.CLOUDFLARE_ACCOUNT_ID ?? null;

function wranglerRaw(args, { capture = true } = {}) {
  return spawnSync('npx', ['wrangler', ...args], {
    cwd: SERVER,
    encoding: 'utf8',
    // Only an interactive step (login) gets the terminal's input.
    stdio: [capture ? 'ignore' : 'inherit', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...(accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {}) },
  });
}

console.log('Journal setup. Writes your settings to journal.config.json.\n');

// 1. Cloudflare sign-in.
if (wranglerRaw(['whoami']).stdout?.includes('You are not authenticated')) {
  console.log('Signing in to Cloudflare (a browser window opens)…');
  if (wranglerRaw(['login'], { capture: false }).status !== 0) process.exit(1);
}

// 2. Questions.
const workerName = (await ask('Name for the app in Cloudflare', previous.workerName ?? 'journal')).toLowerCase();
const domainAnswer = await ask(
  'Your own domain for it, e.g. journal.example.com (leave empty to use a free workers.dev address)',
  previous.domain ?? '',
);
const domain = domainAnswer ? domainAnswer.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '') : null;
let timeZone;
for (;;) {
  timeZone = await ask('Time zone (decides when "today" starts)', previous.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (isTimeZone(timeZone)) break;
  console.log('  Not a time zone name. Examples: America/New_York, Europe/London, Asia/Tokyo.');
}

// 3. The database: reuse one with this name, or create it.
const databaseName = previous.databaseName ?? workerName;
function findDatabase() {
  const res = wranglerRaw(['d1', 'list', '--json']);
  const text = `${res.stdout}${res.stderr}`;
  if (/more than one account/i.test(text)) return { needsAccount: true };
  if (res.status !== 0) throw new Error(`wrangler d1 list failed:\n${text}`);
  const list = JSON.parse(res.stdout.slice(res.stdout.indexOf('[')));
  return { db: list.find((d) => d.name === databaseName) };
}
let found = findDatabase();
if (found.needsAccount) {
  console.log('\nYour Cloudflare login has several accounts. The account ID is in the dashboard URL:');
  console.log('dash.cloudflare.com/<account id>/…');
  accountId = await ask('Account ID');
  found = findDatabase();
}
let databaseId = found.db?.uuid;
if (databaseId) {
  console.log(`\nUsing the existing database "${databaseName}".`);
} else {
  console.log(`\nCreating the database "${databaseName}"…`);
  const res = wranglerRaw(['d1', 'create', databaseName]);
  if (res.status !== 0) {
    console.error(res.stdout, res.stderr);
    process.exit(1);
  }
  databaseId = findDatabase().db?.uuid;
}
rl?.close();

const config = { workerName, databaseName, databaseId, domain, timeZone, ...(accountId ? { accountId } : {}) };
const problems = validateConfig(config);
if (problems.length) {
  console.error(`\nSomething's not right:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
console.log(`\nWrote ${CONFIG_PATH}. Next:\n`);
if (domain) console.log(`  (the domain ${domain} is on must already be on Cloudflare: see docs/self-host.md)`);
console.log('  npm run deploy');
console.log('  npm --prefix server run set-password');
