M1 SPIKE: HOSTING & LOGIN
-------------------------

Throwaway test app for roadmap M1. **Question:** if you open an installed (home-screen) app on the iPhone every day, does it keep you signed in? And when it doesn't, does signing in work from inside the app? We test two ways of hosting the data:

| Variant | Hosting | Data | Login |
|---|---|---|---|
| **CF** | Cloudflare Pages (`notepad-spike-cf.pages.dev`) | Cloudflare D1 (SQLite) via a small API | Cloudflare Access: email one-time code |
| **DBX** | Cloudflare Pages (`notepad-spike-dbx.pages.dev`), static only | A file in a Dropbox app folder | Dropbox OAuth (PKCE) |

Both are the same page: a text box with Save / Reload / "Save with stale version" (conflict test), plus a **launch diary**. Each time the app opens, the diary records:
- whether it ran as the installed app or in a browser tab,
- whether you had to sign in again,
- how long loading took.

Icons: blue **CF** and green **DBX**, so you can tell them apart on the home screen.

```
web/        shared page, service worker (index.html, app.js, sw.js, icons)
cf/         Pages project: functions/api/{blob,whoami}.js, wrangler.jsonc
dbx/        Pages project: static only (+ app-key.txt once you have one)
tools/      build.mjs (web → cf/public, dbx/public), icons.mjs
```

Local: `npm install`, then `npm run dev:cf` (http://localhost:8788, local D1, no Access) or `npm run dev:dbx` (http://localhost:8789).


## Setup steps

### 1. Cloudflare login (you, once)
```sh
cd spikes/m1-hosting && npx wrangler login
```
This opens a browser to authorize wrangler (Cloudflare's command-line tool) on this machine.

### 2. Create and deploy (Claude)
- `wrangler d1 create notepad-spike` → put the id in `cf/wrangler.jsonc`
- `wrangler pages project create notepad-spike-cf` and `notepad-spike-dbx`
- Build and deploy both.

If the project name is taken, Cloudflare adds a suffix; the real URLs get recorded below.

### 3. Put Cloudflare Access in front of the CF variant (you, in the dashboard)
1. dash.cloudflare.com → **Zero Trust**. The first time, pick a team name (anything) and the **Free** plan. It may ask for a payment method even on the free plan.
2. **Access → Applications → Add an application → Self-hosted.**
   - **Application domain:** the CF variant's `*.pages.dev` hostname (subdomain + domain fields).
   - **Session duration:** **1 month**. The default is 24 hours, which would make the test meaningless.
3. **Policy:** Action *Allow*, Include → *Emails* → your email.
4. **Login method:** *One-time PIN* (on by default).
5. Visit the URL in a private window: you should get Cloudflare's login page, then a code by email.

Leave the DBX variant public: Dropbox's own login protects its data, and without it the page has nothing.

### 4. Register a Dropbox app (you)
1. https://www.dropbox.com/developers/apps → **Create app** → *Scoped access* → **App folder** → any unique name.
2. **Permissions** tab: tick `files.content.read` and `files.content.write` → *Submit*.
3. **Settings** tab:
   - **OAuth 2 → Redirect URIs:** add `https://<dbx host>.pages.dev/` and `http://localhost:8789/`.
   - **Allow public clients (Implicit Grant & PKCE):** *Allow*.
4. Copy the **App key** (not the secret) and send it to me. The key is public by design; the app has no secret in it.


## Test protocol (~5 days)

On the iPhone, for **each** variant:
1. Open the URL in Safari, sign in, save some text.
2. Share → **Add to Home Screen**. Open it from the icon and sign in again if asked: the installed app has its own cookies/storage, separate from Safari.
3. **Once or twice a day, open both from the home screen.** Glance at the status line and save a word. Don't sign out.
4. At least once, try each of these:
   - Open it after a phone restart.
   - Save on the phone → open on a laptop → Reload (and the reverse).
   - Edit on two devices without reloading, then save both: the second should say **Conflict**.
   - Open the CF variant on the **work laptop**.
5. At the end, tap **Copy diary** in each app and paste it to me.

**What we're looking for:**
- **Login?** column: `no` on most launches is a pass. Frequent `YES` is a fail.
- **Signing in from inside the installed app:**
  - Does Cloudflare's code page / Dropbox's consent page show inside the app, or bounce out to Safari?
  - After signing in, do you land back in the app, signed in?
  - DBX: a note like *"PKCE verifier is missing"* means the login finished in a different browser context than the one it started in.
- **Load time:** both should feel instant. CF is likely faster (same-origin, one hop).


## Findings

| | CF (Access + D1) | DBX (Dropbox) |
|---|---|---|
| URL | | |
| Sign-in inside the installed app | | |
| Re-logins over ~5 days | | |
| Survives phone restart | | |
| Cross-device save/reload | | |
| Conflict detected | ✓ local (409 on stale version) | |
| Work laptop | | n/a |
| Typical load time | | |
| Notes | | |

**Spike notes so far:**
- `wrangler pages dev` (4.170) ignored the config file's D1 binding locally (`configFileType: none`), while `wrangler d1` commands read it fine. Local dev passes `--d1 DB=notepad-spike` instead, and the API creates its table on first use. Still to check: whether `pages deploy` picks up the binding, or it has to be added in the dashboard.
- Wrangler telemetry is turned off in our scripts (`WRANGLER_SEND_METRICS=false`).
- npm 10.9 crashed (`edgesOut`) adding wrangler to the root package next to vitest, so the spike has its own `package.json`. Revisit for M3.
