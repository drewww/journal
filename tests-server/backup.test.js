// The nightly backup, end to end: the local Worker (real D1) pushing to a
// fake GitHub over HTTP. Both ways in: the cron trigger and "Back up now".
import { describe, it, expect, inject } from 'vitest';
import { sampleWeek } from '../tests/storage-contract.js';
import { signedInFetch } from './server.js';

const url = inject('serverUrl');
const github = inject('githubUrl');
const files = async () => (await fetch(`${github}/_files`)).json();
const log = async () => (await fetch(`${github}/_log`)).json();

describe('backup to GitHub', () => {
  it('is for signed-in users only', async () => {
    expect((await fetch(`${url}/api/backup`)).status).toBe(401);
    expect((await fetch(`${url}/api/backup`, { method: 'POST' })).status).toBe(401);
  });

  it('backs up on the nightly trigger and on demand, records the outcome, commits only changes', async () => {
    const f = await signedInFetch(url);
    await f(`${url}/api/test/reset`, { method: 'POST' });
    expect(await (await f(`${url}/api/backup`)).json()).toMatchObject({ configured: true, at: null });

    const doc = sampleWeek();
    const put = await f(`${url}/api/weeks/${doc.week}`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ doc, baseVersion: 0 }),
    });
    expect(put.status).toBe(200);

    // The cron trigger (wrangler dev --test-scheduled).
    expect((await fetch(`${url}/__scheduled?cron=0+10+*+*+*`)).status).toBe(200);
    let status;
    for (let i = 0; i < 50 && !(status = await (await f(`${url}/api/backup`)).json()).at; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(status).toMatchObject({ ok: true, detail: '3 files updated' });
    expect(status.lastSuccess).toBe(status.at);
    const pushed = await files();
    expect(JSON.parse(pushed['journal-export.json']).weeks[0].doc).toEqual(doc);
    expect(pushed[`weeks/${doc.week}.md`]).toContain(`# ${doc.week}`);
    const commits = (await log()).length;

    // Back up now, nothing changed: no commit.
    const again = await (await f(`${url}/api/backup`, { method: 'POST' })).json();
    expect(again).toMatchObject({ ok: true, detail: 'No changes' });
    expect((await log()).length).toBe(commits);
  });
});
