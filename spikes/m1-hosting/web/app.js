// M1 spike: one page, two backends (Cloudflare D1 behind Access, or Dropbox).
// Each launch is recorded in a "diary" so a few days of real use answer:
//   - does the installed iPhone app keep you signed in?
//   - when it doesn't, does signing in work from inside the app?
//   - do conditional writes detect conflicts?

const cfg = window.SPIKE_CONFIG; // { backend: 'cf' | 'dropbox', label, dropboxAppKey }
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

let version = null; // server version (CF) or rev (Dropbox) of what we loaded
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
// Backend: Dropbox (OAuth PKCE in the browser; no server)

const DBX_TOKENS = 'spike.dbx.tokens';
const DBX_VERIFIER = 'spike.dbx.verifier';
const PATH = '/blob.json';
const redirectUri = () => `${location.origin}/`;

function b64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const dbx = {
  tokens: JSON.parse(localStorage.getItem(DBX_TOKENS) ?? 'null'),

  async start() {
    const params = new URLSearchParams(location.search);
    if (params.get('code')) {
      // Returning from Dropbox's consent page.
      entry.login = 'YES (completed)';
      await this.exchange(params.get('code'));
      history.replaceState(null, '', '/');
    } else if (params.get('error')) {
      entry.note = `oauth error: ${params.get('error_description') ?? params.get('error')}`;
      history.replaceState(null, '', '/');
    }
    if (!this.tokens?.refresh_token) {
      if (entry.login === '?') entry.login = 'YES (no token)';
      throw Object.assign(new Error('not connected'), { signedOut: true });
    }
    if (entry.login === '?') entry.login = 'no';
    await this.ensureFresh();
    const acct = await this.rpc('users/get_current_account');
    showDetails({ dropboxAccount: acct.email, tokenExpires: new Date(this.tokens.expires_at).toISOString() });
    return acct.email;
  },

  async signIn() {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    // localStorage, not sessionStorage: on iOS the redirect may come back in
    // a different browsing context. If it lands somewhere with different
    // storage, the exchange fails — and the diary will show it.
    localStorage.setItem(DBX_VERIFIER, verifier);
    const q = new URLSearchParams({
      client_id: cfg.dropboxAppKey,
      response_type: 'code',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      token_access_type: 'offline', // → refresh token
      redirect_uri: redirectUri(),
    });
    location.href = `https://www.dropbox.com/oauth2/authorize?${q}`;
  },

  async exchange(code) {
    const verifier = localStorage.getItem(DBX_VERIFIER);
    if (!verifier) {
      entry.note = 'returned from Dropbox but the PKCE verifier is missing (different storage context?)';
      throw new Error(entry.note);
    }
    const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        code, grant_type: 'authorization_code', client_id: cfg.dropboxAppKey,
        code_verifier: verifier, redirect_uri: redirectUri(),
      }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`token exchange failed: ${body.error_description ?? body.error}`);
    localStorage.removeItem(DBX_VERIFIER);
    this.store(body);
  },

  store(body) {
    this.tokens = {
      ...this.tokens,
      access_token: body.access_token,
      refresh_token: body.refresh_token ?? this.tokens?.refresh_token,
      expires_at: Date.now() + (body.expires_in - 60) * 1000,
    };
    localStorage.setItem(DBX_TOKENS, JSON.stringify(this.tokens));
  },

  async ensureFresh() {
    if (this.tokens.expires_at > Date.now()) return;
    const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token', refresh_token: this.tokens.refresh_token, client_id: cfg.dropboxAppKey,
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      localStorage.removeItem(DBX_TOKENS);
      this.tokens = null;
      entry.login = 'YES (refresh failed)';
      throw Object.assign(new Error(`refresh failed: ${body.error_description ?? body.error}`), { signedOut: true });
    }
    this.store(body);
    entry.note ||= 'refreshed access token';
  },

  async rpc(endpoint, arg) {
    await this.ensureFresh();
    const res = await fetch(`https://api.dropboxapi.com/2/${endpoint}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.tokens.access_token}`,
        ...(arg ? { 'content-type': 'application/json' } : {}),
      },
      body: arg ? JSON.stringify(arg) : null,
    });
    if (!res.ok) throw new Error(`${endpoint}: ${await res.text()}`);
    return res.json();
  },

  async load() {
    await this.ensureFresh();
    const res = await fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.tokens.access_token}`, 'dropbox-api-arg': JSON.stringify({ path: PATH }) },
    });
    if (res.status === 409) {
      const err = await res.json();
      if (err.error_summary?.startsWith('path/not_found')) return { text: '', version: null };
      throw new Error(err.error_summary);
    }
    if (!res.ok) throw new Error(`download: ${res.status}`);
    const meta = JSON.parse(res.headers.get('dropbox-api-result'));
    const { text } = JSON.parse(await res.text());
    return { text, version: meta.rev };
  },

  async save(text, baseRev) {
    await this.ensureFresh();
    const mode = baseRev ? { '.tag': 'update', update: baseRev } : { '.tag': 'add' };
    const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.tokens.access_token}`,
        'content-type': 'application/octet-stream',
        'dropbox-api-arg': JSON.stringify({ path: PATH, mode, autorename: false, mute: true, strict_conflict: true }),
      },
      body: JSON.stringify({ text }),
    });
    if (res.status === 409) return { conflict: true, current: await this.load() };
    if (!res.ok) throw new Error(`upload: ${res.status} ${await res.text()}`);
    return { version: (await res.json()).rev };
  },
};

// ---------------------------------------------------------------------------

const backend = cfg.backend === 'cf' ? cf : dbx;
$('title').textContent = cfg.label;
$('sub').textContent = `${standalone ? 'Installed app' : 'Browser tab'} · ${location.host}`;
if (cfg.backend === 'cf') {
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
} else {
  // Dropbox variant (dropped, kept for reference): OAuth button instead of a password.
  $('password').hidden = true;
  $('login-btn').textContent = 'Connect Dropbox';
  $('login-form').onsubmit = (e) => { e.preventDefault(); backend.signIn(); };
  $('logout').hidden = true;
  $('logout-all').hidden = true;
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
$('stale').onclick = () => save(cfg.backend === 'cf' ? Math.max(0, (version ?? 1) - 1) : '015f00000000000000000001').catch(fail);

function fail(err) {
  if (err.signedOut) {
    $('editor').hidden = true;
    $('login').hidden = false;
    status(cfg.backend === 'cf' ? 'Signed out. Enter the password to sign in.' : 'Not connected to Dropbox.', 'bad');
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
