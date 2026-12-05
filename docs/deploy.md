# Deploying to journal.eatthepath.com

The app runs as a Cloudflare Worker named `journal`, with a D1 database named
`journal`. It is served only at **https://journal.eatthepath.com**. The
`workers.dev` address is turned off.

## Why DNS has to move

A Worker can only answer on a custom domain if Cloudflare runs DNS for that
domain. Today `eatthepath.com` is registered at Hover (registrar Tucows) and
Hover runs its DNS.

The plan:

- **Registration stays at Hover.** Nothing is transferred and the renewal is unchanged.
- **DNS moves to Cloudflare's free plan.** Every record the domain has today is
  copied over first, so the website and email keep working.

Public records seen on 2026-12-03:

| Record | Value | Notes |
|---|---|---|
| `eatthepath.com` A | 67.207.138.235 | existing website |
| `*.eatthepath.com` A | 67.207.138.235 | wildcard: every subdomain, including `journal` and `www`, points at that site today |
| MX | `10 mx.hover.com.cust.hostedemail.com` | Hover email |
| TXT | none | |
| DNSSEC (DS) | none | |

Other records can't be listed from outside, for example private subdomains or
DKIM keys. Hover's DNS page is the full list.

## Steps (you)

### 1. Write down what Hover has

Hover → eatthepath.com → **DNS**. Take a screenshot of every record.

### 2. Add the domain to Cloudflare

1. In the Cloudflare dashboard: **Add a domain** → enter `eatthepath.com` →
   **Free** plan.
2. Let it scan for existing DNS records.
3. Compare the scan with your Hover screenshot and add anything missing.
   - Cloudflare's scan often misses the **wildcard** `*` record. Add it by hand:
     type A, name `*`, IPv4 `67.207.138.235`.
   - Check that the **MX** record is there.
4. Set the proxy status of the existing A records (`@`, `*`, `www`) to
   **DNS only** (grey cloud). The existing site then behaves exactly as it does
   today. MX records are always DNS only.
5. Don't create a `journal` record. Deploying creates it (step 5).

### 3. Point Hover at Cloudflare's nameservers

1. Cloudflare will show two nameservers, like `xxx.ns.cloudflare.com` and
   `yyy.ns.cloudflare.com`.
2. In Hover: eatthepath.com → **Overview** → **Nameservers** → **Edit**.
3. Replace `ns1.hover.com` and `ns2.hover.com` with Cloudflare's two.

Hover will then stop serving DNS for the domain, but your Hover email mailbox
keeps working because the MX record now lives at Cloudflare.

### 4. Wait for "Active"

Cloudflare emails you, and the domain shows **Active** in the dashboard. This
usually takes minutes to a few hours. Then check that the website and email
still work.

### 5. Deploy (Claude)

Tell Claude the domain is active. Claude will:

1. Run `wrangler d1 create journal` and put the database id in
   `server/wrangler.jsonc`.
2. Run `npm run deploy`. This builds the app, applies database migrations, and
   deploys the Worker. Because of the `routes` entry with `custom_domain: true`,
   the deploy also creates the `journal` DNS record and its HTTPS certificate.
   That specific record takes precedence over the wildcard.
3. Check that https://journal.eatthepath.com shows the sign-in screen and that
   `/api/weeks` returns 401.

### 6. Set the password (you, in your own Terminal)

This is a new Worker, so it needs its own password secret. It can be the same
password as the test app.

```sh
cd ~/Documents/journal
npm --prefix server run set-password
```

The password is typed at a hidden prompt. Only its hash is sent to Cloudflare.

### 7. Sign in on each device

1. Sign in on the laptop. Save the password to 1Password under
   `journal.eatthepath.com`.
2. On the iPhone: open the address in Safari → sign in → Share → **Add to Home
   Screen**.

## Later deploys

From the repository root:

```sh
npm run deploy
```

This applies any new migrations, then deploys. Sessions and data are kept.

## If something goes wrong

- **Website or email broke after the nameserver switch:** a record is missing
  in Cloudflare DNS. Add it there. Changes take effect within minutes.
- **Undo everything:** set Hover's nameservers back to `ns1.hover.com` and
  `ns2.hover.com`.

## Backups

See [backup.md](backup.md): a nightly copy in a private GitHub repo (one-time setup), plus how to restore.
