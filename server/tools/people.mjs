// Load people from a spreadsheet into the people table (docs/thinking/people.md).
// Run it yourself:
//
//   npm --prefix server run people -- ~/people.csv --remote   the live database
//   npm --prefix server run people -- ~/people.csv --local    the one for `npm run dev:server`
//   (--yes skips the question; --persist-to=DIR for tests)
//
// The sheet: CSV, or TSV as copied from a spreadsheet, with a header row.
// "Name" is required; any other header that matches a column of the table
// ("Nickname", "Title", …) fills it. Add columns with a migration first.
// It shows what would change and asks before writing. Running it again is
// safe: it matches people already there (people-load.mjs) and never deletes.
//
// Keep the sheet out of the repo: it's on GitHub.

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { planLoad, loadSQL, describePlan } from './people-load.mjs';
import { wrangler } from './config.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const where = args.includes('--remote') ? '--remote' : args.includes('--local') ? '--local' : null;
const persist = args.find((a) => a.startsWith('--persist-to='))?.split('=')[1];
if (!file || !where) {
  console.error('Usage: npm --prefix server run people -- <people.csv> --remote|--local [--yes]');
  process.exit(2);
}

/** wrangler d1 execute against the live database (your settings) or the local one. */
function d1(extra, { capture = false } = {}) {
  if (where === '--remote') return wrangler(['d1', 'execute', 'DB', '--remote', ...extra], { capture });
  return spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', ...extra, ...(persist ? ['--persist-to', persist] : [])], {
    cwd: join(dirname(fileURLToPath(import.meta.url)), '..'),
    stdio: ['inherit', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
}

function query(sql) {
  const res = d1(['--json', '--command', sql], { capture: true });
  if (res.status !== 0) {
    console.error(res.stderr || res.stdout);
    process.exit(1);
  }
  return JSON.parse(res.stdout)[0].results;
}

const columns = query('PRAGMA table_info(people)').map((c) => c.name);
if (!columns.length) {
  console.error('No people table: deploy first (npm run deploy), or for --local run the migrations.');
  process.exit(1);
}
const existing = query('SELECT * FROM people');

let plan;
try {
  plan = planLoad({ text: readFileSync(file, 'utf8'), columns, existing });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
console.log(describePlan(plan));
const sql = loadSQL(plan);
if (!sql) {
  console.log('\nNothing to change.');
  process.exit(0);
}

if (!args.includes('--yes')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nWrite these changes to the ${where === '--remote' ? 'live' : 'local'} database? [y/N] `);
  rl.close();
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log('Nothing written.');
    process.exit(0);
  }
}

const dir = mkdtempSync(join(tmpdir(), 'journal-people-'));
const sqlFile = join(dir, 'people.sql');
writeFileSync(sqlFile, sql);
const res = d1(['--file', sqlFile]);
rmSync(dir, { recursive: true, force: true });
if (res.status === 0) console.log(`Done: ${plan.added.length} added, ${plan.updated.length} updated.`);
process.exit(res.status ?? 1);
