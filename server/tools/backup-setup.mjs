// Set up (or redo) the GitHub backup settings. Run it yourself, in your own
// terminal:   npm --prefix server run backup:setup
//
// Shows what you type (so typos and wrong pastes are visible), checks the
// token and repo with GitHub, and only then stores them as the Worker
// secrets GITHUB_TOKEN and BACKUP_REPO. Cloudflare secrets can't be read
// back, so this is also the way to fix them: just run it again.

import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeRepo, checkGitHubAccess } from '../src/backup.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rl = createInterface({ input: process.stdin, output: process.stdout });

const repoInput = await rl.question('Backup repo (owner/name, or paste its GitHub URL): ');
const repo = normalizeRepo(repoInput);
if (!repo) {
  console.error(`\n"${repoInput.trim()}" doesn't look like owner/name (e.g. octocat/journal-backup).`);
  process.exit(1);
}
const token = (await rl.question('GitHub token (starts with github_pat_): ')).trim();
console.log(`\n  repo:  ${repo}\n  token: ${token.slice(0, 15)}…${token.slice(-4)} (${token.length} characters)`);
if (!token.startsWith('github_pat_')) console.log('  Note: fine-grained tokens start with "github_pat_"; this one doesn\'t.');

console.log('\nChecking with GitHub…');
const check = await checkGitHubAccess({ repo, token });
if (!check.ok) {
  console.error(`\n✗ ${check.problem}\n\nNothing was saved.`);
  process.exit(1);
}
console.log(`✓ Token works (account ${check.login}) and can see ${check.repo}${check.private ? ' (private)' : ' — note: this repo is PUBLIC'}.`);
console.log('  (Writing needs Contents: Read and write; "Back up now" in the app will confirm it.)');

if ((await rl.question('\nSave these to the Worker? [y/N] ')).trim().toLowerCase() !== 'y') {
  console.log('Nothing was saved.');
  process.exit(0);
}
rl.close();
for (const [name, value] of [['BACKUP_REPO', check.repo], ['GITHUB_TOKEN', token]]) {
  const res = spawnSync('npx', ['wrangler', 'secret', 'put', name], {
    cwd: root, input: value, stdio: ['pipe', 'inherit', 'inherit'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
}
console.log('\nSaved. Now in the app: ☰ → Back up to GitHub now.');
