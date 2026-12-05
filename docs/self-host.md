# Running your own copy

The journal runs on Cloudflare's free plan. A single Worker serves the app
and its API, and a D1 (SQLite) database holds the weeks. Each copy is for
one person, behind one password. Setting it up takes about 15 minutes.

## You need

- A **Cloudflare account**. The free plan is enough. Sign up at <https://dash.cloudflare.com/sign-up>.
- **Node.js 20 or newer**, and **git**.
- Optionally, **your own domain**, if you want an address like
  `journal.example.com` rather than `journal.<you>.workers.dev`. The domain's
  DNS has to be on Cloudflare (see [Using your own domain](#using-your-own-domain)).

## 1. Get the code

    git clone <this repository's URL> journal
    cd journal
    npm install
    npm --prefix server install

## 2. Set up

    npm run setup

This step:
1. Signs you in to Cloudflare. A browser window opens the first time.
2. Asks three things:
   - **A name** for the app in Cloudflare. `journal` is fine.
   - **Your own domain**, or nothing, to use the free `workers.dev` address.
   - **Your time zone**, which decides when "today" starts. It suggests your
     computer's. The journal keeps this time zone even when you travel, so
     days don't shift around.
3. Creates the database, or reuses it if you run setup again.
4. Writes your answers to `journal.config.json` in the project folder.

That file holds your settings. It's deliberately not committed to git.
Back it up if you like, but if it's lost, running `npm run setup` again
recreates it.

**Using the `workers.dev` address and never used Workers before?** Open
**Workers & Pages** in the Cloudflare dashboard once and choose your
`workers.dev` subdomain first.

## 3. Deploy

    npm run deploy

This builds the app, sets up the database tables and deploys. At the end it
prints the app's address. Run the same command for every later update.

## 4. Set the password

    npm --prefix server run set-password

It asks for the password twice and doesn't show it as you type. Use at least
12 characters; a password manager's generated one is ideal. Only a hash of
the password is stored, as a Cloudflare secret. Run the command again any
time to change it; devices that are already signed in stay signed in.

## 5. Sign in on each device

Open the address and sign in. A device stays signed in for a year, or until
you choose ☰ → **Sign out everywhere**.

- **iPhone or iPad:** Safari → Share → **Add to Home Screen**.
- **Android:** Chrome → ⋮ → **Install app** (or **Add to Home screen**).
- **Desktop Chrome or Edge:** the install icon in the address bar.

## 6. Backups (recommended)

Cloudflare can already rewind the database to any minute in the last 7
days. For a copy off Cloudflare, set up the nightly backup to a private
GitHub repo: see [backup.md](backup.md). It takes about 5 minutes.

## Updating

    git pull
    npm install && npm --prefix server install
    npm run deploy

Devices pick up the new version on their next start, and show an **Update**
button if they're already open.

## Using your own domain

The domain's DNS must be managed by Cloudflare. The domain can stay
registered where it is; only its nameservers move.

1. In the Cloudflare dashboard: **Add a domain**, enter it, and choose the free plan.
2. Cloudflare scans your current DNS records. Compare them with your current
   DNS provider's list and add anything missing, especially email (MX, and
   the TXT records for SPF and DKIM). Otherwise mail can stop working.
3. At your registrar, replace the nameservers with the two Cloudflare shows you.
4. Wait for Cloudflare to mark the domain **Active**. This is usually under
   an hour, and can take up to a day.

Then, in `npm run setup`, give a subdomain such as `journal.example.com`.
`npm run deploy` creates the DNS record and the HTTPS certificate for it.

**If a wildcard record (`*`) points elsewhere**, the subdomain may keep going
there until the first deploy replaces it.

## Changing a setting later

Run `npm run setup` again, or edit `journal.config.json` directly. Then run
`npm run deploy`. You can change the name, domain and time zone this way.
Changing the time zone affects only which day counts as "today" from then
on; existing entries stay on the dates they were written.

## Development

- `npm run dev`: the app with sample data, held in memory. No Cloudflare needed.
- `npm run dev:server`: the app against a local Worker and database.
- Tests: `npm test`, `npm run test:server`, `npm run test:browser`.

Local development and the tests use the generic `server/wrangler.jsonc` and
the default time zone, never your settings. Only `deploy`, `set-password`,
`backup:setup` and `restore --remote` touch your real Cloudflare account.

## If something goes wrong

- **Deploy says "No journal.config.json":** run `npm run setup` first.
- **"More than one account" errors:** run `npm run setup` again. It asks for
  the account ID, which is the long ID in the dashboard's URL.
- **The domain doesn't load right after the first deploy:** DNS and the
  certificate can take a few minutes. (With your own domain, the app is
  served only there, not at a `workers.dev` address.)
- **Locked out after wrong passwords:** sign-in pauses for 15 minutes after
  5 wrong tries from one place. Wait, or set a new password (step 4).
