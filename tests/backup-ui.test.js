import { describe, it, expect } from 'vitest';
import { describeBackup, describeRun } from '../src/ui/backup.js';

const now = new Date('2026-12-05T18:00:00Z');
const hoursAgo = (h) => new Date(now - h * 3_600_000).toISOString();

describe('backup status line', () => {
  it('says when it last worked', () => {
    expect(describeBackup({ configured: true, at: hoursAgo(8), ok: true, lastSuccess: hoursAgo(8) }, now))
      .toEqual({ text: 'Backed up 8 hours ago', warn: false });
    expect(describeBackup({ configured: true, at: hoursAgo(0.2), ok: true, lastSuccess: hoursAgo(0.2) }, now).text)
      .toBe('Backed up 12 min ago');
    expect(describeBackup({ configured: true, at: hoursAgo(1), ok: true, lastSuccess: hoursAgo(1) }, now).text)
      .toBe('Backed up 1 hour ago');
  });

  it('flags a failure, with the reason and the last good backup', () => {
    const s = { configured: true, at: hoursAgo(8), ok: false, detail: 'GitHub 401: Bad credentials', lastSuccess: hoursAgo(80) };
    expect(describeBackup(s, now)).toEqual({
      text: 'Backup failed 8 hours ago: GitHub 401: Bad credentials. Last good backup 3 days ago.', warn: true,
    });
    expect(describeBackup({ ...s, lastSuccess: null }, now).text).toBe('Backup failed 8 hours ago: GitHub 401: Bad credentials.');
  });

  it('not set up, never run, or unknown', () => {
    expect(describeBackup({ configured: false, at: null }, now)).toEqual({ text: 'Backups to GitHub aren’t set up', warn: true });
    expect(describeBackup({ configured: true, at: null }, now)).toEqual({ text: 'Not backed up yet', warn: false });
    expect(describeBackup(null, now).warn).toBe(false);
  });

  it('"Back up now" results', () => {
    expect(describeRun({ configured: true, ok: true, commit: 'abc', detail: '2 files updated' })).toBe('Backed up (2 files updated)');
    expect(describeRun({ configured: true, ok: true, commit: null, detail: 'No changes' })).toBe('Backed up (no changes)');
    expect(describeRun({ configured: true, ok: false, detail: 'GitHub 404: Not Found' })).toBe('Backup failed: GitHub 404: Not Found');
    expect(describeRun({ configured: false, ok: false })).toBe('Backups to GitHub aren’t set up');
  });
});
