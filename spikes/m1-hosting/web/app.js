// M1 spike: installable page, Cloudflare Worker + D1, in-app password sign-in.
// (A Dropbox variant was tried and dropped; see git history and README.)
// Each launch is recorded in a "diary" so a few days of real use answer:
//   - does the installed iPhone app keep you signed in?
//   - when it doesn't, does signing in work from inside the app?
//   - do conditional writes detect conflicts?

const cfg = window.SPIKE_CONFIG; // { backend: 'cf', label, short }
const $ = (id) => document.getElementById(id);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ---------------------------------------------------------------------------
// Diary (localStorage — note an installed iOS app has its own storage,
// separate from Safari's, which is itself one of the things we're testing)

const DIARY = `spike.diary.${cfg.backend}`;
const diary = JSON.parse(localStorage.getItem(DIARY) ?? '[]');
const entry = { t: new Date().toISOString(), mode: standalone ? 'app' : 'browser', login: '?', ms: null, note: '' };
diary.push(entry);
const saveDiary = () => {
  localStorage.setItem(DIARY, JSON.stringify(diary.slice(-200)));
  renderDiary();
};

function renderDiary() {
  $('diary').replaceChildren(...diary.slice().reverse().map((d) => {
    const tr = document.createElement('tr');
    const when = new Date(d.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    for (const v of [when, d.mode, d.login, d.ms == null ? '' : `${d.ms} ms`, d.note]) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.append(td);
    }
    return tr;
  }));
}

$('copy-diary').onclick = () => navigator.clipboard.writeText(JSON.stringify(diary, null, 1));
$('clear-diary').onclick = () => {
  if (!confirm('Clear the diary?')) return;
  diary.length = 0;
  saveDiary();
};

// ---------------------------------------------------------------------------
// UI helpers

let version = null; // server version of what we loaded
const details = {};

function status(msg, kind = '') {
  $('status').textContent = msg;
  $('status').className = `status ${kind}`;
}
function showDetails(extra) {
  Object.assign(details, extra);
  $('details').textContent = JSON.stringify({
    backend: cfg.backend, mode: entry.mode, origin: location.origin, version, ...details,
    ua: navigator.userAgent,
  }, null, 2);
}

// ---------------------------------------------------------------------------
// Backend: Cloudflare (Worker + D1), same-origin password sign-in
//
// No redirects or other sites: the sign-in form posts to /api/login on this
// origin, which sets a long-lived HttpOnly session cookie. That's the case an
// installed iOS app handles reliably (Cloudflare Access's redirect chain wasn't).

const cf = {
  async api(path, init = {}) {
    const res = await fetch(path, { ...init, credentials: 'same-origin' });
    if (res.status === 401) throw Object.assign(new Error('signed out'), { signedOut: true });
    return res;
  },
  async start() {
    const params = new URLSearchParams(location.search);
    if (params.has('signedin')) {
      entry.login = 'YES (signed in)';
      history.replaceState(null, '', '/');
    }
    let s;
    try {
      s = await (await this.api('/api/session')).json();
    } catch (err) {
      if (err.signedOut && entry.login === '?') entry.login = 'YES (no session)';
      throw err;
    }
    if (entry.login === '?') entry.login = 'no';
    showDetails({ sessionCreated: s.created, sessionLastSeen: s.lastSeen });
    return `session from ${new Date(s.created).toLocaleString()}`;
  },
  async load() {
    const { text, version: v } = await (await this.api('/api/blob')).json();
    return { text, version: v };
  },
  async save(text, baseVersion) {
    const res = await this.api('/api/blob', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, baseVersion }),
    });
    const body = await res.json();
    if (res.status === 409) return { conflict: true, current: body };
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return { version: body.version };
  },
  async signIn(password) {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
      credentials: 'same-origin',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    location.replace('/?signedin=1');
  },
};

// ---------------------------------------------------------------------------

const backend = cf;
$('title').textContent = cfg.label;
$('sub').textContent = `${standalone ? 'Installed app' : 'Browser tab'} · ${location.host}`;
{
  $('login-form').onsubmit = (e) => {
    e.preventDefault();
    status('Signing in…');
    backend.signIn($('password').value).catch((err) => status(err.message, 'bad'));
  };
  const post = (path) => fetch(path, { method: 'POST', credentials: 'same-origin' }).then((r) => r.json());
  $('logout').onclick = () => post('/api/logout').then(() => location.reload());
  $('logout-all').onclick = () => {
    if (!confirm('Sign out every device (including this one)?')) return;
    post('/api/logout-all').then((r) => { alert(`Ended ${r.ended ?? 0} session(s).`); location.reload(); });
  };
}

async function save(baseVersion) {
  status('Saving…');
  const t0 = performance.now();
  const res = await backend.save($('text').value, baseVersion);
  const ms = Math.round(performance.now() - t0);
  if (res.conflict) {
    status(`Conflict: changed elsewhere (server has version ${res.current.version}). Reload to see it. (${ms} ms)`, 'bad');
    return;
  }
  version = res.version;
  status(`Saved, version ${version} (${ms} ms)`, 'good');
  showDetails({ lastSaveMs: ms });
}

async function reload() {
  const t0 = performance.now();
  const { text, version: v } = await backend.load();
  version = v;
  $('text').value = text;
  return Math.round(performance.now() - t0);
}

$('save').onclick = () => save(version).catch(fail);
$('reload').onclick = () => reload().then((ms) => status(`Reloaded, version ${version} (${ms} ms)`)).catch(fail);
$('stale').onclick = () => save(Math.max(0, (version ?? 1) - 1)).catch(fail);

function fail(err) {
  if (err.signedOut) {
    $('editor').hidden = true;
    $('login').hidden = false;
    status('Signed out. Enter the password to sign in.', 'bad');
  } else {
    status(`Error: ${err.message}`, 'bad');
  }
  entry.note ||= err.message;
  saveDiary();
  showDetails({ lastError: err.message });
}

(async () => {
  renderDiary();
  const t0 = performance.now();
  try {
    const who = await backend.start();
    await reload();
    entry.ms = Math.round(performance.now() - t0);
    showDetails({ loadMs: entry.ms });
    $('editor').hidden = false;
    status(`Signed in (${who}). Loaded version ${version ?? '(none)'} in ${entry.ms} ms.`, 'good');
    saveDiary();
  } catch (err) {
    fail(err);
  }
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
