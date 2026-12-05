// Build the app and deploy it to your Cloudflare account, using your
// settings (journal.config.json; npm run setup makes it):
//
//   npm run deploy
//
// 1. builds the app (with your time zone)
// 2. brings the database up to date (server/migrations)
// 3. deploys the Worker and the app

import { spawnSync } from 'node:child_process';
import { readConfig, wrangler, ROOT } from '../server/tools/config.mjs';

let config;
try {
  config = readConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const step = (title) => console.log(`\n— ${title}`);
const check = (res) => { if (res.status !== 0) process.exit(res.status ?? 1); };

step('Building the app');
check(spawnSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'inherit' }));

step('Updating the database');
check(wrangler(['d1', 'migrations', 'apply', config.databaseName, '--remote']));

step('Deploying');
check(wrangler(['deploy']));

console.log(config.domain
  ? `\nDone: https://${config.domain}`
  : '\nDone: the address is the workers.dev URL printed above.');
