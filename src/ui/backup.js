// The backup line in the menu, and "Back up now" (server/src/backup.js does
// the work; docs/backup.md explains the setup).

const ago = (iso, now) => {
  const min = Math.round((now - new Date(iso)) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return `${Math.round(h / 24)} days ago`;
};

/** One line for the menu, from GET /api/backup. `warn` = something needs attention. */
export function describeBackup(s, now = new Date()) {
  if (!s) return { text: 'Backup status unavailable', warn: false };
  if (!s.configured) return { text: 'Backups to GitHub aren’t set up', warn: true };
  if (!s.at) return { text: 'Not backed up yet', warn: false };
  if (s.ok) return { text: `Backed up ${ago(s.lastSuccess, now)}`, warn: false };
  const last = s.lastSuccess ? ` Last good backup ${ago(s.lastSuccess, now)}.` : '';
  return { text: `Backup failed ${ago(s.at, now)}: ${s.detail}.${last}`, warn: true };
}

/** What "Back up now" says, from POST /api/backup. */
export function describeRun(r) {
  if (!r.configured) return 'Backups to GitHub aren’t set up';
  if (!r.ok) return `Backup failed: ${r.detail}`;
  return r.commit ? `Backed up (${r.detail})` : 'Backed up (no changes)';
}

/**
 * @param button  "Back up now" in the menu
 * @param line    where the status line goes
 * @param menu    the menu popover (the line refreshes each time it opens)
 * @param notify  (message, ms) the app's short notice
 */
export function setUpBackupMenu({ button, line, menu, notify, fetch = globalThis.fetch.bind(globalThis) }) {
  async function refresh() {
    let status = null;
    try {
      const res = await fetch('/api/backup', { credentials: 'same-origin' });
      if (res.ok) status = await res.json();
    } catch { /* offline */ }
    const { text, warn } = describeBackup(status);
    line.textContent = text;
    line.classList.toggle('warn', warn);
  }
  menu.addEventListener('toggle', (e) => {
    if (e.newState === 'open') refresh();
  });
  button.addEventListener('click', async () => {
    notify('Backing up…', 30_000);
    try {
      const res = await fetch('/api/backup', { method: 'POST', credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const r = await res.json();
      notify(describeRun(r), r.ok ? 3000 : 8000);
    } catch {
      notify('Backup failed: couldn’t reach the server', 5000);
    }
  });
  return { refresh };
}
