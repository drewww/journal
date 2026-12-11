// Nightly backup to a private GitHub repo (docs/backup.md).
//
// Every night (and on "Back up now" in the menu) the Worker writes the whole
// journal to the repo as one commit, and only if something changed:
//
//   journal-export.json   the Export file (weeks and people): import it to restore everything
//   weeks/<id>.md         each week as Markdown, readable on GitHub
//   README.md             what this repo is
//
// Files are only ever added or updated, never deleted, so a bad day in the
// database can't erase the backup (and git keeps every earlier version).
//
// Settings (Worker secrets, set from your own terminal):
//   GITHUB_TOKEN   fine-grained token: this one repo, Contents read & write
//   BACKUP_REPO    "owner/name"
// GITHUB_API overrides https://api.github.com (tests only).
//
// The outcome of the last run is kept in D1 (backup_status) and shown in the menu.

import { exportJSON, weeksToMarkdown } from '../../src/export/export.js';
import { rowToPerson, byName } from '../../src/people/people.js';

const README = `# Journal backup

Written automatically by the Journal app every night, when something changed.

- \`journal-export.json\`: everything, in the app's export format. To restore,
  import it into an empty journal.
- \`weeks/\`: each week as Markdown.

Git history has every earlier version.
`;

/**
 * The files for these D1 rows: weeks ({ id, doc, version, updated_at }) and
 * people (every column). Deterministic for unchanged data.
 */
export function backupFiles(rows, peopleRows = []) {
  const weeks = [...rows]
    .sort((a, b) => (a.id < b.id ? 1 : -1))
    .map((r) => ({ id: r.id, version: r.version, doc: typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc }));
  // Stamp the export with the newest save rather than the clock, so a night
  // with no edits produces identical files (and no commit).
  const newest = [...rows, ...peopleRows].reduce((max, r) => (r.updated_at > max ? r.updated_at : max), '');
  const people = peopleRows.map(rowToPerson).sort(byName);
  return [
    { path: 'README.md', content: README },
    { path: 'journal-export.json', content: `${exportJSON(weeks, newest || null, people)}\n` },
    ...weeks.map((w) => ({ path: `weeks/${w.id}.md`, content: weeksToMarkdown([w.doc]) })),
  ];
}

export class GitHubError extends Error {
  constructor(status, message) {
    const hint = status === 401 ? ' (token wrong or expired)'
      : status === 403 || status === 404 ? ' (check BACKUP_REPO, and that the token can write to that repo)'
        : '';
    super(`GitHub ${status}: ${message}${hint}`);
    this.status = status;
  }
}

/**
 * "owner/name" from what people actually paste: a full GitHub URL, a clone
 * URL, a trailing ".git" or slash, stray spaces. Null if it isn't one.
 */
export function normalizeRepo(input) {
  const s = String(input ?? '').trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com[/:]/i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  return /^[\w.-]+\/[\w.-]+$/.test(s) ? s : null;
}

/**
 * Check a token and repo before saving them (tools/backup-setup.mjs).
 * Returns { ok: true, login, repo, private } or { ok: false, problem }.
 */
export async function checkGitHubAccess({ repo, token, fetch = globalThis.fetch, api = 'https://api.github.com' }) {
  const get = (path) => fetch(`${api}${path}`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'journal-backup' },
  });
  const user = await get('/user');
  if (user.status === 401) return { ok: false, problem: 'GitHub doesn’t accept this token: it’s mistyped, expired, or was deleted.' };
  if (!user.ok) return { ok: false, problem: `GitHub said ${user.status} when checking the token.` };
  const { login } = await user.json();
  const res = await get(`/repos/${repo}`);
  if (res.status === 404) {
    return {
      ok: false,
      problem: `The token (belonging to ${login}) can’t see ${repo}. Either the repo name is wrong, or the token `
        + 'wasn’t given access to it: on the token’s page, Repository access → Only select repositories → '
        + `pick the repo. (The token’s Resource owner must also be the account that owns the repo.)`,
    };
  }
  if (!res.ok) return { ok: false, problem: `GitHub said ${res.status} when looking up ${repo}.` };
  const info = await res.json();
  return { ok: true, login, repo: info.full_name, private: info.private };
}

/** Git's id for a file's content: SHA-1 of "blob <size>\0<bytes>". */
export async function blobSha(content) {
  const bytes = new TextEncoder().encode(content);
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const hash = await crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const toBase64 = (s) => {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin);
};

/**
 * Commit `files` to the repo's default branch if any differ from what's
 * there. Returns { commit: sha | null, changed: [paths] }.
 */
export async function pushToGitHub({ files, repo, token, message, fetch = globalThis.fetch, api = 'https://api.github.com' }) {
  async function gh(method, path, body) {
    const res = await fetch(`${api}/repos/${repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'journal-backup',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new GitHubError(res.status, data.message ?? res.statusText);
    return data;
  }

  const { default_branch: branch } = await gh('GET', '');
  let head;
  try {
    head = (await gh('GET', `/git/ref/heads/${branch}`)).object.sha;
  } catch (err) {
    // A brand-new empty repo has no branch yet (409; 404 on some accounts).
    // The contents API can make the first commit; then carry on as usual.
    if (!(err instanceof GitHubError) || (err.status !== 409 && err.status !== 404)) throw err;
    await gh('PUT', '/contents/README.md', { message: 'Start the journal backup', content: toBase64(README) });
    head = (await gh('GET', `/git/ref/heads/${branch}`)).object.sha;
  }
  const base = await gh('GET', `/git/commits/${head}`);
  const tree = await gh('GET', `/git/trees/${base.tree.sha}?recursive=1`);
  const existing = new Map(tree.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha]));

  const changed = [];
  for (const f of files) {
    if (existing.get(f.path) !== (await blobSha(f.content))) changed.push(f);
  }
  if (!changed.length) return { commit: null, changed: [] };

  const newTree = await gh('POST', '/git/trees', {
    base_tree: base.tree.sha,
    tree: changed.map((f) => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })),
  });
  const commit = await gh('POST', '/git/commits', { message, tree: newTree.sha, parents: [head] });
  // Not forced: if the branch moved meanwhile this fails, and the next run retries.
  await gh('PATCH', `/git/refs/heads/${branch}`, { sha: commit.sha });
  return { commit: commit.sha, changed: changed.map((f) => f.path) };
}

/** Back up now and record the outcome. Never throws. */
export async function runBackup(env, { fetch = globalThis.fetch, now = () => new Date() } = {}) {
  const at = now().toISOString();
  let result;
  if (!env.GITHUB_TOKEN || !env.BACKUP_REPO) {
    result = { ok: false, configured: false, detail: 'Backups to GitHub are not set up' };
  } else {
    try {
      const { results } = await env.DB.prepare('SELECT id, doc, version, updated_at FROM weeks').all();
      const { results: people } = await env.DB.prepare('SELECT * FROM people').all();
      const repo = normalizeRepo(env.BACKUP_REPO);
      if (!repo) throw new Error(`BACKUP_REPO should look like owner/name, not "${env.BACKUP_REPO}"`);
      const { commit, changed } = await pushToGitHub({
        files: backupFiles(results, people),
        repo,
        token: env.GITHUB_TOKEN.trim(),
        message: `Backup ${at.slice(0, 10)}: ${results.length} weeks`,
        fetch,
        api: env.GITHUB_API || undefined,
      });
      const detail = commit ? `${changed.length} file${changed.length === 1 ? '' : 's'} updated` : 'No changes';
      result = { ok: true, configured: true, detail, commit };
    } catch (err) {
      console.error('backup failed', err);
      result = { ok: false, configured: true, detail: String(err.message ?? err).slice(0, 300) };
    }
  }
  await env.DB.prepare(`
    INSERT INTO backup_status (id, at, ok, detail, last_success) VALUES (1, ?1, ?2, ?3, CASE WHEN ?2 THEN ?1 END)
    ON CONFLICT (id) DO UPDATE SET at = ?1, ok = ?2, detail = ?3,
      last_success = CASE WHEN ?2 THEN ?1 ELSE backup_status.last_success END
  `).bind(at, result.ok ? 1 : 0, result.detail).run();
  return { ...result, at };
}

/** For the menu: { configured, at, ok, detail, lastSuccess } (at null = never run). */
export async function backupStatus(env) {
  const row = await env.DB.prepare('SELECT at, ok, detail, last_success FROM backup_status WHERE id = 1').first();
  return {
    configured: !!(env.GITHUB_TOKEN && env.BACKUP_REPO),
    at: row?.at ?? null,
    ok: row ? !!row.ok : null,
    detail: row?.detail ?? null,
    lastSuccess: row?.last_success ?? null,
  };
}
