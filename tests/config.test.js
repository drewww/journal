import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateConfig, deployWranglerConfig, parseJSONC } from '../server/tools/config.mjs';

const base = parseJSONC(readFileSync(new URL('../server/wrangler.jsonc', import.meta.url), 'utf8'));
const good = {
  workerName: 'journal', databaseName: 'journal', databaseId: '11111111-2222-3333-4444-555555555555',
  domain: null, timeZone: 'Europe/London',
};

describe('installation settings', () => {
  it('accepts a complete config, with or without a domain or account', () => {
    expect(validateConfig(good)).toEqual([]);
    expect(validateConfig({ ...good, domain: 'journal.example.co.uk', accountId: 'a'.repeat(32) })).toEqual([]);
  });

  it('explains what is wrong', () => {
    const problems = validateConfig({
      workerName: 'My Journal', databaseName: 'journal', databaseId: 'filled in by npm run setup',
      domain: 'https://journal.example.com/', timeZone: 'Pacific', accountId: 'x',
    });
    expect(problems.map((p) => p.split(':')[0])).toEqual(['workerName', 'databaseId', 'domain', 'timeZone', 'accountId']);
    expect(validateConfig(null)).toEqual(['the file must contain a JSON object']);
  });

  it('the example config is the right shape (only the id is left to fill in)', () => {
    const example = JSON.parse(readFileSync(new URL('../journal.config.example.json', import.meta.url), 'utf8'));
    expect(validateConfig(example).map((p) => p.split(':')[0])).toEqual(['databaseId']);
  });

  it('the committed wrangler config is generic', () => {
    expect(base.routes).toBeUndefined();
    expect(base.account_id).toBeUndefined();
    expect(base.d1_databases[0].database_id).toBe('00000000-0000-0000-0000-000000000000');
  });

  it('deploys to workers.dev without a domain, and only to the domain with one', () => {
    const free = deployWranglerConfig(base, good);
    expect(free).toMatchObject({ name: 'journal', workers_dev: true });
    expect(free.routes).toBeUndefined();
    expect(free.d1_databases[0]).toMatchObject({ binding: 'DB', database_name: 'journal', database_id: good.databaseId, migrations_dir: 'migrations' });

    const own = deployWranglerConfig(base, { ...good, workerName: 'notes', domain: 'notes.example.com', accountId: 'b'.repeat(32) });
    expect(own).toMatchObject({
      name: 'notes', workers_dev: false, account_id: 'b'.repeat(32),
      routes: [{ pattern: 'notes.example.com', custom_domain: true }],
    });
    // Everything else comes from the base unchanged.
    expect(own.assets).toEqual(base.assets);
    expect(own.triggers).toEqual(base.triggers);
    expect(base.name).toBe('journal'); // not modified
  });

  it('reads JSON with comments, leaving "//" inside strings alone', () => {
    expect(parseJSONC('{\n  // a comment\n  "url": "https://x.example//y", // trailing\n  "n": 1\n}'))
      .toEqual({ url: 'https://x.example//y', n: 1 });
  });
});

describe('the time zone in a build', () => {
  it('comes from the settings for a real build, and is the default for test builds', async () => {
    const { execFileSync } = await import('node:child_process');
    const { mkdtempSync, writeFileSync, readdirSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'tz-build-'));
    const config = join(dir, 'journal.config.json');
    writeFileSync(config, JSON.stringify({ ...good, timeZone: 'Asia/Tokyo' }));
    const build = (extra) => {
      const out = join(dir, `out-${Object.keys(extra).length}`);
      const { VITEST, ...env } = process.env;
      execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], { env: { ...env, JOURNAL_CONFIG: config, ...extra }, stdio: 'ignore' });
      return readdirSync(join(out, 'assets')).map((f) => readFileSync(join(out, 'assets', f), 'utf8')).join('\n');
    };
    try {
      expect(build({})).toContain('Asia/Tokyo');
      expect(build({ JOURNAL_TEST: '1' })).not.toContain('Asia/Tokyo');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
