import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupFiles, pushToGitHub, blobSha, runBackup, GitHubError, normalizeRepo, checkGitHubAccess } from '../server/src/backup.js';
import { createFakeGitHub } from './fake-github.js';
import { EXPORT_FORMAT } from '../src/export/export.js';
import { restoreSQL } from '../server/tools/restore-sql.mjs';

const T = '2026-12-01T00:00:00.000Z';
const node = (id, text, kind = 'open', children = []) =>
  ({ id, kind, text, created: T, updated: T, completed: kind === 'done' ? T : null, children });
const week = (id, days) => ({ schemaVersion: 1, week: id, days });
const row = (doc, version = 1, updated_at = T) => ({ id: doc.week, doc: JSON.stringify(doc), version, updated_at });

const W48 = week('2026-W48', { '2026-11-25': [node('a', 'last week', 'done')] });
const W49 = week('2026-W49', { '2026-12-02': [node('b', 'café &amp; &lt;tea&gt;', 'open', [node('c', 'a note', 'note')])] });

describe('backup files', () => {
  it('a README, the export file, and one Markdown file per week', () => {
    const files = backupFiles([row(W48), row(W49, 3, '2026-12-02T09:00:00.000Z')]);
    expect(files.map((f) => f.path)).toEqual(['README.md', 'journal-export.json', 'weeks/2026-W49.md', 'weeks/2026-W48.md']);
    const md = files.find((f) => f.path === 'weeks/2026-W49.md').content;
    expect(md).toContain('- [ ] café & <tea>\n  - a note');
    const json = JSON.parse(files[1].content);
    expect(json).toMatchObject({ format: EXPORT_FORMAT, exportVersion: 1, exportedAt: '2026-12-02T09:00:00.000Z' });
    expect(json.weeks.map((w) => [w.id, w.version])).toEqual([['2026-W49', 3], ['2026-W48', 1]]);
    expect(json.weeks[0].doc).toEqual(W49);
  });

  it('the same data always gives the same files (so a quiet night makes no commit)', () => {
    expect(backupFiles([row(W49), row(W48)])).toEqual(backupFiles([row(W48), row(W49)]));
  });

  it('the export file is what the restore tool takes', () => {
    const json = backupFiles([row(W48), row(W49)])[1].content;
    expect(restoreSQL(json).weeks).toEqual(['2026-W49', '2026-W48']);
  });

  it('people go in the export file, by name, every column; and the restore tool takes them', () => {
    const people = [
      { id: 'p_sam0000001', name: 'Sam Lee', created_at: T, updated_at: '2026-12-03T00:00:00.000Z', merged_into: null, title: 'PM' },
      { id: 'p_ada0000001', name: "Ada O'Neil", created_at: T, updated_at: T, merged_into: null, title: null },
    ];
    const json = backupFiles([row(W49)], people)[1].content;
    const data = JSON.parse(json);
    expect(data.people).toEqual([
      { id: 'p_ada0000001', name: "Ada O'Neil", createdAt: T, updatedAt: T, mergedInto: null, title: null },
      { id: 'p_sam0000001', name: 'Sam Lee', createdAt: T, updatedAt: '2026-12-03T00:00:00.000Z', mergedInto: null, title: 'PM' },
    ]);
    expect(data.exportedAt).toBe('2026-12-03T00:00:00.000Z'); // the newest change, people included
    const { sql, people: n } = restoreSQL(json);
    expect(n).toBe(2);
    expect(sql).toContain("INSERT INTO people (id, name, created_at, updated_at, merged_into, title) VALUES ('p_ada0000001', 'Ada O''Neil', ");
    expect(sql).toContain('ON CONFLICT (id) DO NOTHING;');
    expect(restoreSQL(json, { replace: true }).sql).toContain('ON CONFLICT (id) DO UPDATE SET name = excluded.name, created_at = excluded.created_at');
  });

  it('restore refuses bad people, and takes exports from before people', () => {
    const data = JSON.parse(backupFiles([row(W49)])[1].content);
    delete data.people;
    expect(restoreSQL(JSON.stringify(data)).people).toBe(0);
    data.people = [{ id: 'nope', name: 'x' }];
    expect(() => restoreSQL(JSON.stringify(data))).toThrow(/Invalid people/);
    data.people = [{ id: 'p_ada0000001', name: 'Ada', 'evil; DROP TABLE weeks': 1 }];
    expect(() => restoreSQL(JSON.stringify(data))).toThrow(/Odd column name/);
  });

  it('blob ids match git’s own', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'blob-'));
    const content = 'café & <tea>\n';
    writeFileSync(join(dir, 'f'), content);
    expect(await blobSha(content)).toBe(execFileSync('git', ['hash-object', join(dir, 'f')]).toString().trim());
  });
});

describe('pushing to GitHub', () => {
  const push = (gh, files, extra = {}) =>
    pushToGitHub({ files, repo: 'me/journal-backup', token: 'test-token', message: 'Backup', fetch: gh.fetch, ...extra });

  it('commits everything once, then nothing until something changes, then only what changed', async () => {
    const gh = createFakeGitHub();
    const first = await push(gh, backupFiles([row(W48), row(W49)]));
    expect(first.changed).toEqual(['README.md', 'journal-export.json', 'weeks/2026-W49.md', 'weeks/2026-W48.md']);
    expect((await gh.files())['weeks/2026-W49.md']).toContain('café & <tea>');

    expect(await push(gh, backupFiles([row(W48), row(W49)]))).toEqual({ commit: null, changed: [] });
    expect((await gh.log())).toHaveLength(2); // GitHub's initial commit + ours

    const edited = structuredClone(W49);
    edited.days['2026-12-02'][0].text = 'tea';
    const third = await push(gh, backupFiles([row(W48), row(edited, 2, '2026-12-03T00:00:00.000Z')]));
    expect(third.changed).toEqual(['journal-export.json', 'weeks/2026-W49.md']);
    expect((await gh.log())).toHaveLength(3);
  });

  it('never deletes: a week missing from the database stays in the backup', async () => {
    const gh = createFakeGitHub();
    await push(gh, backupFiles([row(W48), row(W49)]));
    await push(gh, backupFiles([row(W49)]));
    expect((await gh.files())['weeks/2026-W48.md']).toContain('last week');
  });

  it('starts an empty repo', async () => {
    const gh = createFakeGitHub({ empty: true });
    const res = await push(gh, backupFiles([row(W49)]));
    expect(res.commit).toBeTruthy();
    expect(Object.keys((await gh.files())).sort()).toEqual(['README.md', 'journal-export.json', 'weeks/2026-W49.md']);
  });

  it('reports GitHub errors with a hint', async () => {
    const gh = createFakeGitHub();
    await expect(push(gh, [], { token: 'wrong' })).rejects.toThrow(/GitHub 401: Bad credentials \(token wrong or expired\)/);
    await expect(push(gh, [], { repo: 'me/other' })).rejects.toThrow(/GitHub 404.*check BACKUP_REPO/);
    await expect(push(gh, [], { repo: 'me/other' })).rejects.toBeInstanceOf(GitHubError);
  });

  it('never overwrites a branch that moved meanwhile', async () => {
    const gh = createFakeGitHub();
    const racing = { ...gh, fetch: async (url, init = {}) => {
      if (init.method === 'PATCH') await gh.commitFiles({ 'other.txt': 'x' }, 'someone else');
      return gh.fetch(url, init);
    } };
    await expect(push(racing, backupFiles([row(W49)]))).rejects.toThrow(/422/);
    expect((await gh.files())['other.txt']).toBe('x');
  });
});

/** Just enough D1 for runBackup: the weeks query and the status upsert. */
function fakeDB(rows) {
  const db = { status: null };
  db.prepare = (sql) => ({
    bind: (...args) => ({ run: async () => { db.status = { sql, args }; } }),
    all: async () => ({ results: rows }),
  });
  return db;
}

describe('runBackup', () => {
  const env = (gh, extra = {}) => ({ DB: fakeDB([row(W49)]), GITHUB_TOKEN: 'test-token', BACKUP_REPO: 'me/journal-backup', ...extra });
  const now = () => new Date('2026-12-05T10:00:00Z');

  it('backs up and records success', async () => {
    const gh = createFakeGitHub();
    const e = env(gh);
    const res = await runBackup(e, { fetch: gh.fetch, now });
    expect(res).toMatchObject({ ok: true, configured: true, detail: '3 files updated', at: '2026-12-05T10:00:00.000Z' });
    expect((await gh.log())[0]).toBe('Backup 2026-12-05: 1 weeks');
    expect(e.DB.status.args).toEqual(['2026-12-05T10:00:00.000Z', 1, '3 files updated']);
    expect((await runBackup(e, { fetch: gh.fetch, now })).detail).toBe('No changes');
  });

  it('records a failure instead of throwing', async () => {
    const gh = createFakeGitHub();
    const e = env(gh, { GITHUB_TOKEN: 'expired' });
    const res = await runBackup(e, { fetch: gh.fetch, now });
    expect(res).toMatchObject({ ok: false, configured: true });
    expect(e.DB.status.args[1]).toBe(0);
    expect(e.DB.status.args[2]).toMatch(/Bad credentials/);
  });

  it('does nothing but say so when not set up', async () => {
    const gh = createFakeGitHub();
    const res = await runBackup(env(gh, { GITHUB_TOKEN: undefined }), { fetch: gh.fetch, now });
    expect(res).toMatchObject({ ok: false, configured: false });
    expect(gh.calls).toEqual([]);
  });
});

describe('setting up', () => {
  it('takes the repo however it was pasted', () => {
    for (const input of [
      'me/journal-backup', '  me/journal-backup\n', 'https://github.com/me/journal-backup',
      'https://github.com/me/journal-backup/', 'github.com/me/journal-backup.git', 'git@github.com:me/journal-backup.git',
    ]) expect(normalizeRepo(input), input).toBe('me/journal-backup');
    for (const input of ['', 'journal-backup', 'https://github.com/me', 'me/journal backup', undefined]) {
      expect(normalizeRepo(input), String(input)).toBeNull();
    }
  });

  it('checks the token and the repo, and says which is wrong', async () => {
    const gh = createFakeGitHub();
    const check = (repo, token) => checkGitHubAccess({ repo, token, fetch: gh.fetch });
    expect(await check('me/journal-backup', 'test-token')).toEqual({ ok: true, login: 'me', repo: 'me/journal-backup', private: true });
    expect((await check('me/journal-backup', 'typo')).problem).toMatch(/doesn’t accept this token/);
    const wrong = await check('me/journal-backups', 'test-token');
    expect(wrong.ok).toBe(false);
    expect(wrong.problem).toMatch(/belonging to me\) can’t see me\/journal-backups.*Only select repositories/);
  });

  it('a pasted URL or stray whitespace in the stored settings still works', async () => {
    const gh = createFakeGitHub();
    const res = await runBackup({
      DB: fakeDB([row(W49)]), GITHUB_TOKEN: ' test-token\n', BACKUP_REPO: 'https://github.com/me/journal-backup.git',
    }, { fetch: gh.fetch });
    expect(res).toMatchObject({ ok: true });
    const bad = await runBackup({ DB: fakeDB([]), GITHUB_TOKEN: 't', BACKUP_REPO: 'journal-backup' }, { fetch: gh.fetch });
    expect(bad.detail).toBe('BACKUP_REPO should look like owner/name, not "journal-backup"');
  });
});
