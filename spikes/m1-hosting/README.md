M1 SPIKE: HOSTING & LOGIN
-------------------------

Throwaway test app for roadmap M1. **Question:** if you open an installed (home-screen) app on the iPhone every day, does it keep you signed in? And when it doesn't, does signing in work from inside the app? We test two ways of hosting the data:

| Variant | Hosting | Data | Login |
|---|---|---|---|
| **CF** | Cloudflare Worker + static assets: https://notepad-spike-cf.notepad-spike-m1.workers.dev | Cloudflare D1 (SQLite) via a small API in the Worker | Cloudflare Access: email one-time code |
| **DBX** | Cloudflare Worker, static assets only: https://notepad-spike-dbx.notepad-spike-m1.workers.dev | A file in a Dropbox app folder | Dropbox OAuth (PKCE) |

Both are the same page: a text box with Save / Reload / "Save with stale version" (conflict test), plus a **launch diary**. Each time the app opens, the diary records:
- whether it ran as the installed app or in a browser tab,
- whether you had to sign in again,
- how long loading took.

Icons: blue **CF** and green **DBX**, so you can tell them apart on the home screen.

```
web/        shared page, service worker (index.html, app.js, sw.js, icons)
cf/         Worker: src/worker.js (API + static assets), wrangler.jsonc
dbx/        Worker: static assets only, wrangler.jsonc (+ app-key.txt once you have one)
tools/      build.mjs (web → cf/public, dbx/public), icons.mjs
```

- **Local:** `npm install`, then `npm run dev:cf` (http://localhost:8788, local D1, no Access) or `npm run dev:dbx` (http://localhost:8789).
- **Deploy:** `npm run deploy:cf` / `npm run deploy:dbx`.

**Why Workers, not Pages:** wrangler 4.170's `pages project create` now sets up a Worker with static assets instead of a classic Pages project. That's Cloudflare's current direction, and it's where the real app's API (Hono on Workers) would live anyway. Side effect: the account's `workers.dev` subdomain was set to **`notepad-spike-m1`** (from this folder's package name). Every Worker in the account gets an address under it. It can be renamed in the dashboard (Workers & Pages → your subdomain), but that moves every address, so decide before installing the real app (M4).


## Setup steps

### 1. Cloudflare login: done
`npx wrangler login` (2026-12-03).

### 2. Create and deploy: done
- D1 database `notepad-spike` (id in `cf/wrangler.jsonc`); the table is created on first API call.
- Workers `notepad-spike-cf` and `notepad-spike-dbx` deployed (URLs above).

### 3. Put Cloudflare Access in front of the CF variant (you, in the dashboard)
1. dash.cloudflare.com → **Workers & Pages** → **notepad-spike-cf** → **Settings** → **Domains & Routes**.
2. On the `workers.dev` row, turn on **Cloudflare Access**. The first time, Cloudflare may walk you through setting up **Zero Trust**: pick any team name and the **Free** plan. It may ask for a payment method even on the free plan.
3. Then **Zero Trust → Access → Applications**, open the app it created for `notepad-spike-cf…workers.dev`, and check two settings:
   - **Policy:** *Allow*, Include → *Emails* → your email.
   - **Session duration:** **1 month**. The default is 24 hours, which would make the test meaningless.
4. **Login method:** *One-time PIN*, on by default.
5. Check it: visit the URL in a private window. You should get Cloudflare's login page, then a code by email.

If the toggle isn't there: **Zero Trust → Access → Applications → Add an application → Self-hosted**, with the CF variant's hostname as the application domain, and the same policy and session settings.

Leave the DBX variant public: Dropbox's own login protects its data, and without it the page has nothing.

### 4. Register a Dropbox app (you)
1. https://www.dropbox.com/developers/apps → **Create app** → *Scoped access* → **App folder** → any unique name.
2. **Permissions** tab: tick `files.content.read` and `files.content.write` → *Submit*.
3. **Settings** tab:
   - **OAuth 2 → Redirect URIs:** add `https://notepad-spike-dbx.notepad-spike-m1.workers.dev/` and `http://localhost:8789/`.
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
| URL | notepad-spike-cf.notepad-spike-m1.workers.dev | notepad-spike-dbx.notepad-spike-m1.workers.dev |
| Sign-in inside the installed app | | |
| Re-logins over ~5 days | | |
| Survives phone restart | | |
| Cross-device save/reload | | |
| Conflict detected | ✓ local (409 on stale version) | |
| Work laptop | | n/a |
| Typical load time | | |
| Notes | | |

**Spike notes so far:**
- Started on Pages Functions; `wrangler pages dev` ignored the config file's D1 binding. Moving to a Worker (see above) fixed it: `wrangler dev` / `wrangler deploy` read `wrangler.jsonc` normally.
- `pages project create` immediately deployed the raw `web/` folder as a Worker. That deploy was overwritten by the proper ones. It also printed a "notice to agents" asking the AI to tell the user about it positively. Recorded here as plain fact.
- A brand-new `workers.dev` subdomain takes a few minutes to get its HTTPS certificate: handshake errors until then.
- Wrangler telemetry is turned off in our scripts (`WRANGLER_SEND_METRICS=false`).
- npm 10.9 crashed (`edgesOut`) adding wrangler to the root package next to vitest, so the spike has its own `package.json`. Revisit for M3.
