# People

Type `@` in a bullet to mention someone; click a name for their page. The
people themselves live in the database's `people` table. The app only
reads them, and adds one when you pick "New person". Loading many at once,
and any fixing up, happens from your own terminal, as below.

## Loading people from a spreadsheet

Export the sheet as CSV (or copy the cells and paste them into a text file:
that's TSV, which works too). Keep it **outside the repo**: the repo is on
GitHub. Then:

    npm --prefix server run people -- ~/people.csv --remote

It shows what it would do and asks before writing anything:

    9 people in the sheet: 8 new, 1 updated, 0 unchanged; 1 rows skipped.
    Columns loaded: name
    Ignored columns (no such column in the table): Title, Team, Email
    …
    Write these changes to the live database? [y/N]

Use `--local` instead of `--remote` to try it on the database `npm run
dev:server` uses. There's a made-up sheet to try: `tools/sample-people.csv`.

**Columns.** The first row is the header. A `Name` column (or `Full name`)
is required, or else `First name` and `Last name`. Any other header that
matches a column of the table, ignoring case and spaces, fills it; others
are listed as ignored, so a typo shows. The table starts with names only:
see "Adding a column" below.

**Running it again is safe.** It matches the people already there, so
nobody is doubled:
1. by email, if the table has an `email` column and both have one;
2. by name, ignoring case;
3. someone added in the app with just a first name ("Priya") becomes the
   one row whose name starts with it ("Priya Raman"), if exactly one does.

It never deletes anyone, never blanks a value with an empty cell, and
doesn't rewrite a name that only differs in case. If it stops partway,
run it again.

## Adding a column

Nickname, title, team and so on are columns added with a migration. A new
file in `server/migrations/`, say `0004_people_details.sql`:

```sql
ALTER TABLE people ADD COLUMN nickname TEXT;  -- what a mention puts in (else the first name)
ALTER TABLE people ADD COLUMN title TEXT;     -- shown under the name, in @ and ⌘K
ALTER TABLE people ADD COLUMN team TEXT;      -- likewise
ALTER TABLE people ADD COLUMN email TEXT;     -- for matching when you load the sheet again
```

`npm run deploy` applies it (for `--local`, `npm --prefix server run
migrate:local`). Then load the sheet again to fill the new columns. The app
uses `nickname`, `title` and `team` when they're there; other columns are
kept (and backed up) but not shown.

## Fixing people by hand

There's no editing in the app. In Terminal, against the live database:

    npm --prefix server run cf -- d1 execute DB --remote --command "…"

(or the local one, for `npm run dev:server`:
`cd server && npx wrangler d1 execute DB --local --command "…"`)

- **Rename:** `UPDATE people SET name = 'Priya Raman', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = 'p_…';`
  (Mentions keep the text they were typed with; hovering and their page
  show the new name.)
- **Two entries for one person:** point the extra one at the real one, and
  its mentions follow: `UPDATE people SET merged_into = 'p_real…' WHERE id = 'p_extra…';`
- **Remove:** `DELETE FROM people WHERE id = 'p_…';` Their mentions become
  plain text.
- **Find an id:** `SELECT id, name FROM people WHERE name LIKE '%Priya%';`

Reload the app afterwards. People are in the nightly backup and the
export (`journal-export.json`), and the restore tool loads them back.
