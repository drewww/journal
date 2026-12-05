// A tiny in-memory GitHub, just the REST calls server/src/backup.js makes.
// Blob ids are real git blob SHAs (so "unchanged" detection is tested for
// real); trees and commits get made-up ids. Use as a fetch function, or
// serve it over HTTP for the local Worker (tests-server).

import { blobSha } from '../server/src/backup.js';

export function createFakeGitHub({ repo = 'me/journal-backup', token = 'test-token', empty = false } = {}) {
  let n = 0;
  const id = (kind) => `${kind}${String(++n).padStart(6, '0')}`;
  const blobs = new Map(); // sha → content
  const trees = new Map(); // sha → Map(path → blob sha)
  const commits = new Map(); // sha → { tree, parents, message }
  const refs = new Map(); // branch → commit sha
  const calls = [];

  async function commitFiles(files, message) {
    const parent = refs.get('main');
    const tree = new Map(parent ? trees.get(commits.get(parent).tree) : []);
    for (const [path, content] of Object.entries(files)) {
      const sha = await blobSha(content);
      blobs.set(sha, content);
      tree.set(path, sha);
    }
    const treeSha = id('tree');
    trees.set(treeSha, tree);
    const sha = id('commit');
    commits.set(sha, { tree: treeSha, parents: parent ? [parent] : [], message });
    refs.set('main', sha);
    return sha;
  }
  const ready = empty ? Promise.resolve() : commitFiles({ 'README.md': 'made by GitHub\n' }, 'Initial commit');

  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  async function handle(method, path, body, auth) {
    await ready;
    calls.push(`${method} ${path}`);
    if (auth !== `Bearer ${token}`) return reply(401, { message: 'Bad credentials' });
    if (method === 'GET' && path === '/user') return reply(200, { login: repo.split('/')[0] });
    const prefix = `/repos/${repo}`;
    if (!path.startsWith(prefix)) return reply(404, { message: 'Not Found' });
    const p = path.slice(prefix.length);
    let m;
    if (method === 'GET' && p === '') return reply(200, { default_branch: 'main', full_name: repo, private: true });
    if (method === 'GET' && (m = p.match(/^\/git\/ref\/heads\/(.+)$/))) {
      if (!refs.size) return reply(409, { message: 'Git Repository is empty.' });
      return refs.has(m[1]) ? reply(200, { object: { sha: refs.get(m[1]) } }) : reply(404, { message: 'Not Found' });
    }
    if (method === 'PUT' && (m = p.match(/^\/contents\/(.+)$/))) {
      const content = new TextDecoder().decode(Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)));
      return reply(201, { commit: { sha: await commitFiles({ [m[1]]: content }, body.message) } });
    }
    if (method === 'GET' && (m = p.match(/^\/git\/commits\/(\w+)$/))) {
      const c = commits.get(m[1]);
      return c ? reply(200, { sha: m[1], tree: { sha: c.tree } }) : reply(404, { message: 'Not Found' });
    }
    if (method === 'GET' && (m = p.match(/^\/git\/trees\/(\w+)\?recursive=1$/))) {
      const t = trees.get(m[1]);
      const entries = [...t].map(([path, sha]) => ({ path, sha, type: 'blob', mode: '100644' }));
      const dirs = new Set([...t.keys()].filter((k) => k.includes('/')).map((k) => k.split('/')[0]));
      return reply(200, { sha: m[1], tree: [...[...dirs].map((d) => ({ path: d, type: 'tree', sha: 'x' })), ...entries], truncated: false });
    }
    if (method === 'POST' && p === '/git/trees') {
      const tree = new Map(trees.get(body.base_tree));
      for (const e of body.tree) {
        const sha = await blobSha(e.content);
        blobs.set(sha, e.content);
        tree.set(e.path, sha);
      }
      const sha = id('tree');
      trees.set(sha, tree);
      return reply(201, { sha });
    }
    if (method === 'POST' && p === '/git/commits') {
      const sha = id('commit');
      commits.set(sha, { tree: body.tree, parents: body.parents, message: body.message });
      return reply(201, { sha });
    }
    if (method === 'PATCH' && (m = p.match(/^\/git\/refs\/heads\/(.+)$/))) {
      const c = commits.get(body.sha);
      if (!c || c.parents[0] !== refs.get(m[1])) return reply(422, { message: 'Update is not a fast forward' });
      refs.set(m[1], body.sha);
      return reply(200, { object: { sha: body.sha } });
    }
    return reply(404, { message: `fake GitHub has no ${method} ${p}` });
  }

  return {
    calls,
    /** fetch-compatible */
    async fetch(url, init = {}) {
      const u = new URL(url);
      const body = init.body ? JSON.parse(init.body) : undefined;
      return handle(init.method ?? 'GET', u.pathname + u.search, body, init.headers?.authorization);
    },
    /** The files on the branch: { path: content } */
    async files() {
      await ready;
      const head = refs.get('main');
      if (!head) return {};
      return Object.fromEntries([...trees.get(commits.get(head).tree)].map(([path, sha]) => [path, blobs.get(sha)]));
    },
    /** Commit messages, newest first. */
    async log() {
      await ready;
      const out = [];
      for (let sha = refs.get('main'); sha; sha = commits.get(sha).parents[0]) out.push(commits.get(sha).message);
      return out;
    },
    /** Someone else pushes (to test a branch that moved). */
    commitFiles,
  };
}
