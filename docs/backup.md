# Backups

Two layers:

1. **D1 Time Travel (automatic, on Cloudflare).** Rewinds the whole database
   to any minute in the last 7 days (30 on a paid plan). Use it for "I deleted
   something" or "a bug mangled a week". It's always on; there's nothing to set up.
2. **A nightly copy in a private GitHub repo (off Cloudflare).** Every night
   at 10:00 UTC, the Worker commits the whole journal
   to the repo, but only if something changed:
   - `journal-export.json`: everything (weeks and people), in the Export format. This is what you restore from.
   - `weeks/2026-W49.md` etc.: each week as Markdown, readable on GitHub.

   Files are only ever added or updated, never deleted, and git keeps every
   earlier version. The app's ☰ menu shows when the last backup ran, flags a
   failure in red, and has **Back up to GitHub now**.

Code: `server/src/backup.js` (cron trigger in `server/wrangler.jsonc`).

## Setting up the GitHub backup (once, about 5 minutes)

**1. Deploy** (if you haven't since backups were added; it adds the nightly trigger and a small table):

    npm run deploy

**2. Make the repo.** Go to <https://github.com/new>.
   - Repository name: `journal-backup` (any name works)
   - **Private**
   - Ticking "Add a README" is optional; the backup copes with an empty repo.
   - Create repository.

**3. Make a token that can only write to that repo.** Go to
<https://github.com/settings/personal-access-tokens/new> (Settings → Developer
settings → Personal access tokens → Fine-grained tokens → Generate new token).
   - Token name: `journal backup`
   - Expiration: the longest offered. GitHub emails you before it expires,
     and the menu will show "Backup failed … token wrong or expired" if it does.
   - Repository access: **Only select repositories** → `journal-backup`
   - Permissions → Repository permissions → **Contents: Read and write**
     (Metadata: Read-only gets added automatically). Nothing else.
   - Generate token, and copy it.

**4. Give both settings to the Worker**, in your own Terminal:

    npm --prefix server run backup:setup     # from the project folder

It asks for the repo (`owner/name`, or just paste the repo's URL) and the
token, shows you what you entered, checks both with GitHub, and only then
stores them as encrypted Worker secrets. Cloudflare secrets can't be read
back; if something's wrong, just run it again.

**5. Check it.** In the app: ☰ → **Back up to GitHub now**. It should say
"Backed up (N files updated)", and the repo should have the files. From then
on it runs nightly.

**Renewing the token:** make a new one the same way, then run `backup:setup` again.

## Restoring

**A recent mistake (last 7 days):** use Time Travel. In Terminal:

    npm --prefix server run cf -- d1 time-travel info DB --timestamp=2026-12-05T09:00:00-08:00     # check the point
    npm --prefix server run cf -- d1 time-travel restore DB --timestamp=2026-12-05T09:00:00-08:00

This rewinds everything, including edits made after that time.

**From the GitHub backup:** download `journal-export.json` from the repo (or
any earlier version of it from the file's History), then:

    npm --prefix server run restore -- ~/Downloads/journal-export.json --remote

This adds only the weeks (and people) the database doesn't have. To
overwrite those that are there too:

    npm --prefix server run restore -- ~/Downloads/journal-export.json --remote --replace

Weeks and people not in the file are left alone. Reload the app on each device afterwards.
