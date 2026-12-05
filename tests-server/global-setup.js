import { startServer } from './server.js';
import { startFakeGitHub } from './fake-github-server.js';

let server;
let github;
export async function setup({ provide }) {
  github = await startFakeGitHub();
  server = await startServer({
    port: 8790,
    vars: { GITHUB_API: github.url, GITHUB_TOKEN: 'test-token', BACKUP_REPO: 'me/journal-backup' },
  });
  provide('serverUrl', server.url);
  provide('githubUrl', github.url);
}
export async function teardown() {
  server?.stop();
  github?.stop();
}
