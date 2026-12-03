// Set the app password. Run this yourself, in your own terminal:
//
//   npm run set-password            → stores the hash as the Worker secret PASSWORD_HASH
//   npm run set-password -- --local → writes cf/.dev.vars for `npm run dev:cf`
//
// The password is read with a hidden prompt and never written anywhere.
// Only a salted PBKDF2 hash leaves this process (via stdin to wrangler).

import { createInterface } from 'node:readline';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './password.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const local = process.argv.includes('--local');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => { if (!muted) process.stdout.write(s); };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

if (!process.stdin.isTTY) {
  console.error('Run this in an interactive terminal (it prompts for the password).');
  process.exit(1);
}

const pw = await askHidden('New password: ');
if (pw.length < 12) {
  console.error('Use at least 12 characters (a password-manager-generated one is ideal).');
  process.exit(1);
}
if ((await askHidden('Again: ')) !== pw) {
  console.error("Passwords don't match.");
  process.exit(1);
}

const hash = await hashPassword(pw);

if (local) {
  writeFileSync(join(root, 'cf/.dev.vars'), `PASSWORD_HASH=${hash}\n`);
  console.log('Wrote cf/.dev.vars (git-ignored) for local dev.');
} else {
  const res = spawnSync('npx', ['wrangler', 'secret', 'put', 'PASSWORD_HASH'], {
    cwd: join(root, 'cf'),
    input: hash,
    stdio: ['pipe', 'inherit', 'inherit'],
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
  console.log('Stored PASSWORD_HASH as a Worker secret. Existing sessions stay signed in.');
}
