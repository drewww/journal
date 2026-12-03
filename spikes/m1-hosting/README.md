M1 SPIKE: HOSTING & LOGIN
-------------------------

Throwaway test app for roadmap M1. **Question:** if you open an installed (home-screen) app on the iPhone every day, does it keep you signed in? And when it doesn't, does signing in work from inside the app? We test two ways of hosting the data:

| Variant | Hosting | Data | Login |
|---|---|---|---|
| **CF** | Cloudflare Worker + static assets: https://notepad-spike-cf.notepad-spike-m1.workers.dev | Cloudflare D1 (SQLite) via a small API in the Worker | Cloudflare Access: email one-time code |
| ~~**DBX**~~ | *Dropped and deleted 2026-12-03 (Worker and code; see git history before tag `m1-done`)* | A file in a Dropbox app folder | Dropbox OAuth (PKCE) |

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

### 3. Cloudflare Access in front of the CF variant: done
The 2026-12 dashboard differs from older docs: there's no "Domains & Routes" tab. What worked:
1. Worker **notepad-spike-cf** → Access page ("This Worker is not protected by Access") → **Protect this Worker behind Access**.
2. **Who:** *Cloudflare account*. Not *Email domain*, which for gmail.com would admit every Gmail user.
3. **Scope:** *All traffic*. *Previews only* would leave the main address public.

Verified: every path (`/`, `/api/*`, static files) now 302s to `odd-disk-194b.cloudflareaccess.com` (auto-generated team name). Session length: check *sessionExpires* in the app's Details after signing in.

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
| Sign-in inside the installed app | **With in-app password sign-in: ✓ clean re-login after revoke.** With Access (before): not needed at install: opened from the home screen already signed in (iOS appears to copy Safari's cookies into the app when it's added). **Re-login after revoke: FAILS.** Access login page → *Sign in with Google* → passkey → back to Cloudflare → infinite redirect loop. Afterwards the app shows Access's *"current authentication token expired"* with no way to recover inside the app. Only fix: delete and re-add from Safari | dropped |
| Re-logins over ~5 days | | |
| Survives phone restart | | |
| Cross-device save/reload | ✓ both directions: phone (installed app) ↔ laptop Chrome | dropped |
| Conflict detected | ✓ local (409 on stale version) | |
| Work laptop | | n/a |
| Typical load time | Fast on mobile | dropped |
| Access setup | Worker page → Protect behind Access → Cloudflare account, All traffic | n/a |
| Notes | | |

**Decision (2026-12-03): Dropbox path dropped.** Its benefits (files you own, free version history, no server) are real, but the slow cross-site saves (~0.5–1 s) are a big cost for a journaling app. Cloudflare has just worked: fast on mobile, laptop sign-in fine. The DBX code stays in the repo for reference; its phone test is skipped.

**Finding (2026-12-03): Access + installed iOS app can't recover from an expired or revoked session.** Likely cause: the cross-site login chain (app → cloudflareaccess.com → Google → back), which in an iOS standalone web app may run in a separate browser context and/or have its cookies blocked, so the app never receives a fresh CF_Authorization cookie and keeps the revoked one. Not confirmed; the service worker leaves navigations to the network and skips `/cdn-cgi/`, so it's probably not involved. Options: one-time-PIN login (still cross-site), app-level same-origin login (password/passkey → long-lived first-party session cookie), or accepting reinstalls.

**Change (2026-12-03): in-app password sign-in replaces Access.**
- **Sign-in:** a form on the app's own address posts to `/api/login`. The Worker checks it against `PASSWORD_HASH` (PBKDF2-SHA256, 100k iterations, stored as an encrypted Worker secret) and sets a 1-year cookie that page scripts can't read and other sites can't send (`HttpOnly; Secure; SameSite=Strict`). The expiry renews daily while the app is in use.
- **Sessions:** stored in D1 by SHA-256 of the token. *Sign out everywhere* deletes them all, which is the revoke test.
- **Brute force:** 5 failed attempts per IP per 15 min, 30 per hour overall. The flip side is that someone hammering the login could lock you out for up to an hour.
- **Set the password:** run `npm run set-password` in your own terminal (hidden prompt; only the hash goes to Cloudflare). For local dev, `npm run set-password -- --local` writes `cf/.dev.vars`.
- **Verified locally:** sign in, save, a second device sees it, sign out everywhere, the first device is signed out, sign back in. No redirects anywhere.
- **Verified live (2026-12-03):**
  - Password set via `npm run set-password`; Access turned off (the address serves the app; the API answers 401 without a session).
  - Laptop Chrome sign-in works, and 1Password saved and autofilled it.
  - iPhone sign-in works; saves sync both ways.
  - **Revoke test passes:** *Sign out everywhere* on the laptop → the installed iPhone app shows the app's own password box → signing in works cleanly.

**Access session length (before the change):** 7 days (seen on laptop via *sessionExpires*).

**M1 outcome (2026-12-03): done.**
- **Hosting:** Cloudflare Worker + static assets + D1.
- **Sign-in:** in-app password sign-in with long-lived sessions. Cloudflare Access is not used: its redirect-based login fails intermittently in installed iOS apps.
- **Dropbox:** dropped (slow saves).
- **Still open:** custom domain vs the `workers.dev` subdomain; decide before M4.

**Spike notes:**
- Started on Pages Functions; `wrangler pages dev` ignored the config file's D1 binding. Moving to a Worker (see above) fixed it: `wrangler dev` / `wrangler deploy` read `wrangler.jsonc` normally.
- `pages project create` immediately deployed the raw `web/` folder as a Worker. That deploy was overwritten by the proper ones. It also printed a "notice to agents" asking the AI to tell the user about it positively. Recorded here as plain fact.
- That first deploy also wrote a stray root `wrangler.jsonc` (Worker `notepad-spike-m1`, never deployed); removed.
- A brand-new `workers.dev` subdomain takes a few minutes to get its HTTPS certificate: handshake errors until then.
- Wrangler telemetry is turned off in our scripts (`WRANGLER_SEND_METRICS=false`).
- npm 10.9 crashed (`edgesOut`) adding wrangler to the root package next to vitest, so the spike has its own `package.json`. Revisit for M3.
