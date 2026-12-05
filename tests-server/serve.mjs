// Serve the built app + Worker locally for the browser tests against the
// real server (Playwright starts this). Stops on SIGTERM.
import { startServer } from './server.js';
import { startFakeGitHub } from './fake-github-server.js';

const port = Number(process.argv[2] ?? 8791);
const github = await startFakeGitHub(); // backups go here, not to the real GitHub
const server = await startServer({
  port, build: true,
  vars: { GITHUB_API: github.url, GITHUB_TOKEN: 'test-token', BACKUP_REPO: 'me/journal-backup' },
});
console.log(`journal test server on ${server.url}`);
const stop = () => { server.stop(); github.stop(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
setInterval(() => {}, 1 << 30);
