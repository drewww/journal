// Loading people for real: a sheet → the people tool → a fresh local D1
// (wrangler), then read back. Matching itself is tested in
// tests/people-load.test.js.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'server');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };

describe('npm run people', () => {
  it('loads a sheet, then loads it again with a new column without doubling anyone', () => {
    const persist = mkdtempSync(join(tmpdir(), 'journal-people-test-'));
    const sheet = join(persist, 'people.csv');
    const load = () => execFileSync('node', ['tools/people.mjs', sheet, '--local', `--persist-to=${persist}`, '--yes'],
      { cwd: serverDir, env, stdio: 'pipe' }).toString();
    const d1 = (sql) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'journal', '--local', '--persist-to', persist, '--json',
      '--command', sql], { cwd: serverDir, env }).toString())[0].results;
    try {
      execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'journal', '--local', '--persist-to', persist], { cwd: serverDir, env, stdio: 'ignore' });
      d1("INSERT INTO people (id, name, created_at, updated_at) VALUES ('p_priya00001', 'Priya', 'T', 'T')"); // made in the app

      writeFileSync(sheet, "Name\tTitle\nElla Martinez\tStaff Engineer\nSam O'Neil\tPM\nPriya Shah\tDesigner\n");
      let out = load();
      expect(out).toContain('3 people in the sheet: 2 new, 1 updated, 0 unchanged.');
      expect(out).toContain('Ignored columns (no such column in the table): Title'); // names only, to start with
      expect(d1('SELECT name FROM people ORDER BY name').map((r) => r.name)).toEqual(['Ella Martinez', 'Priya Shah', "Sam O'Neil"]);
      expect(d1("SELECT id FROM people WHERE name = 'Priya Shah'")).toEqual([{ id: 'p_priya00001' }]);

      // A later migration adds a column; the same sheet fills it in.
      d1('ALTER TABLE people ADD COLUMN title TEXT');
      out = load();
      expect(out).toContain('3 people in the sheet: 0 new, 3 updated, 0 unchanged.');
      expect(d1('SELECT name, title FROM people ORDER BY name')).toEqual([
        { name: 'Ella Martinez', title: 'Staff Engineer' }, { name: 'Priya Shah', title: 'Designer' }, { name: "Sam O'Neil", title: 'PM' },
      ]);
      expect(load()).toContain('Nothing to change.');
    } finally {
      rmSync(persist, { recursive: true, force: true });
    }
  }, 120_000);
});
