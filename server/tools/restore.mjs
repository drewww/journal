// Restore weeks and people from an export file (docs/backup.md). Run it yourself:
//
//   npm run restore -- path/to/journal-export.json --remote             add missing weeks
//   npm run restore -- path/to/journal-export.json --remote --replace   overwrite weeks too
//   (--local instead of --remote: the local database for `npm run dev`)
//
// For a recent mistake, D1 Time Travel is simpler: it rewinds the whole
// database to any minute in the last 7 days (see docs/backup.md).

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreSQL } from './restore-sql.mjs';
import { wrangler } from './config.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const where = args.includes('--remote') ? '--remote' : args.includes('--local') ? '--local' : null;
const persist = args.find((a) => a.startsWith('--persist-to='))?.split('=')[1]; // tests
if (!file || !where) {
  console.error('Usage: npm run restore -- <journal-export.json> --remote|--local [--replace]');
  process.exit(2);
}

const { sql, weeks, people } = restoreSQL(readFileSync(file, 'utf8'), { replace: args.includes('--replace') });
const dir = mkdtempSync(join(tmpdir(), 'journal-restore-'));
const sqlFile = join(dir, 'restore.sql');
writeFileSync(sqlFile, sql);
console.log(`Restoring ${weeks.length} weeks and ${people} people (${args.includes('--replace') ? 'overwriting' : 'only missing ones'}) ${where === '--remote' ? 'to the live database' : 'locally'}…`);
// The live database: your settings (journal.config.json). Local: the dev
// database from the generic wrangler.jsonc.
const res = where === '--remote'
  ? wrangler(['d1', 'execute', 'DB', '--remote', '--file', sqlFile])
  : spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--file', sqlFile, ...(persist ? ['--persist-to', persist] : [])], {
    cwd: join(dirname(fileURLToPath(import.meta.url)), '..'),
    stdio: 'inherit',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
rmSync(dir, { recursive: true, force: true });
process.exit(res.status ?? 1);
