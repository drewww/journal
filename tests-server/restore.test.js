// Restoring from a backup, for real: backup files → restore tool → a fresh
// local D1 (wrangler), then read back.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupFiles } from '../server/src/backup.js';
import { restoreSQL } from '../server/tools/restore-sql.mjs';

const serverDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'server');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
const T = '2026-12-01T00:00:00.000Z';
const week = (id, date, text) => ({
  schemaVersion: 1, week: id,
  days: { [date]: [{ id: `${id}-1`, kind: 'open', text, created: T, updated: T, completed: null, children: [] }] },
});
const exportOf = (docs, people = []) => backupFiles(docs.map((doc) => ({ id: doc.week, doc, version: 4, updated_at: T })), people)[1].content;
const person = (id, name) => ({ id, name, created_at: T, updated_at: T, merged_into: null });

describe('restore', () => {
  it('rejects anything that is not a valid export', () => {
    expect(() => restoreSQL('{"format":"other"}')).toThrow('Not a journal export file.');
    const bad = JSON.parse(exportOf([week('2026-W49', '2026-12-02', 'x')]));
    bad.weeks[0].doc.days['2026-12-02'][0].kind = 'bogus';
    expect(() => restoreSQL(JSON.stringify(bad))).toThrow(/2026-W49: .*bad kind/);
  });

  it('loads a backup into an empty database; adds only missing weeks and people unless --replace', () => {
    const persist = mkdtempSync(join(tmpdir(), 'journal-restore-test-'));
    const file = join(persist, 'journal-export.json');
    const restore = (...flags) => execFileSync('node', ['tools/restore.mjs', file, '--local', `--persist-to=${persist}`, ...flags], { cwd: serverDir, env, stdio: 'pipe' });
    const query = (sql) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'journal', '--local', '--persist-to', persist, '--json',
      '--command', sql], { cwd: serverDir, env }).toString())[0].results;
    const rows = () => query('SELECT id, doc, version FROM weeks ORDER BY id');
    const people = () => query('SELECT id, name FROM people ORDER BY id');
    try {
      execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'journal', '--local', '--persist-to', persist], { cwd: serverDir, env, stdio: 'ignore' });
      const w48 = week('2026-W48', '2026-11-25', 'Sam&#39;s "quoted" &amp; it\'s fine');
      const w49 = week('2026-W49', '2026-12-02', 'this week');
      writeFileSync(file, exportOf([w48, w49], [person('p_ada0000001', "Ada O'Neil")]));
      restore();
      expect(people()).toEqual([{ id: 'p_ada0000001', name: "Ada O'Neil" }]);
      let got = rows();
      expect(got.map((r) => [r.id, r.version])).toEqual([['2026-W48', 1], ['2026-W49', 1]]);
      expect(JSON.parse(got[0].doc)).toEqual(w48);

      const changed = week('2026-W49', '2026-12-02', 'changed');
      writeFileSync(file, exportOf([changed], [person('p_ada0000001', 'Ada Renamed'), person('p_sam0000001', 'Sam')]));
      restore();
      expect(JSON.parse(rows()[1].doc)).toEqual(w49); // kept: it already existed
      expect(people()).toEqual([{ id: 'p_ada0000001', name: "Ada O'Neil" }, { id: 'p_sam0000001', name: 'Sam' }]);
      restore('--replace');
      expect(people()[0].name).toBe('Ada Renamed');
      got = rows();
      expect(JSON.parse(got[1].doc)).toEqual(changed);
      expect(got[1].version).toBe(2); // open devices see a newer version
    } finally {
      rmSync(persist, { recursive: true, force: true });
    }
  }, 60_000);
});
