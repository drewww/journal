# People

Status: **built** on the `people` branch: the table and the load tool
(step 1), mentions (step 2), the person page and people in ⌘K (step 3).

People become a second noun next to weeks. You keep writing only in the
journal; mentioning someone with `@` links the bullet to them, and each
person has a page that gathers every bullet that mentions them. The page is
a **view on the journal**, not a separate document: editing a bullet there
edits it in its week, and the other way round.

People themselves live in a **`people` table** in the database. It starts
with just names. Other details (nickname, title, level, team…) are added
over time as columns, each with a migration, and filled in with a script
from a spreadsheet. There's no screen for managing people: the app only
reads them, and adds one when you mention someone new.

## In short

- **Mention:** type `@` and a few letters; pick from the list. The name goes
  in as a mention, shown like a quiet link. Clicking or tapping it opens
  their page.
- **New people inline:** if nobody matches, the last row is "New person:
  Priya". One tap, no form, works on the phone.
- **Person page:** every bullet that mentions them, with its children,
  grouped by month, newest first. Editable in place.
- **Getting there:** ⌘K, or clicking a mention.
- **Bulk data:** a command-line tool loads a CSV of people into the table,
  and can be run again to update it. The CSV stays on your laptop, never in
  the repo.

## The data model

### The `people` table

The first migration (`server/migrations/0003_people.sql`):

```sql
-- People mentioned in the journal (docs/thinking/people.md). Starts with
-- names only; later migrations add columns (nickname, title, team, …).
CREATE TABLE people (
  id TEXT PRIMARY KEY,           -- 'p_x7k2q9': random, made by whoever creates the person
  name TEXT NOT NULL,            -- 'Ella Martinez'
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  merged_into TEXT               -- set when two rows turn out to be one person
);
CREATE INDEX people_name ON people (lower(name));
```

- **The id is what a mention stores**, never the name. Renaming someone, or
  two people called Ella, can't break a mention.
- **Ids are made by the client** (random, like bullet ids). Mentioning a new
  person works straight away, even offline, and the row is sent to the
  server when it can be. Sending the same row twice is harmless.
- **`merged_into`:** if "Priya" (made on the phone) and "Priya Shah" (from
  the spreadsheet) are the same person, the duplicate row points at the
  real one. Old mentions still resolve; no week is rewritten.

### Growing it: decorations are migrations

Each new detail is one migration adding a nullable column, for example:

```sql
-- 0004_people_details.sql
ALTER TABLE people ADD COLUMN nickname TEXT;  -- what a mention inserts
ALTER TABLE people ADD COLUMN title TEXT;
ALTER TABLE people ADD COLUMN level TEXT;
ALTER TABLE people ADD COLUMN team TEXT;
ALTER TABLE people ADD COLUMN email TEXT;     -- matching on reload; later, calendar events
```

The server sends every column it has (`SELECT *`), and the app uses the
ones it knows about when they're there:
- `nickname`: the text a mention inserts (otherwise the first word of
  `name`);
- `title` and `team`: shown under the name, in the autocomplete and on the
  person page.

Columns the app doesn't know about yet are simply carried along, so a new
column can be added and filled before any app change uses it.

### Two kinds of migration, two places

- **Schema** (create the table, add a column): `server/migrations/`,
  committed to the repo, applied by `npm run deploy` like the existing
  ones. These contain no names.
- **Data** (the org roster, peers, titles): a CSV on your laptop, loaded
  with a tool. **Never committed**: the repo is on GitHub, and a roster in a
  migration file would publish everyone's names.

### Loading people: `npm --prefix server run people`

Like the restore tool (server/tools/restore.mjs):

```
npm --prefix server run people -- ~/people.csv --remote   # the real database
npm --prefix server run people -- ~/people.csv --local    # the database for npm run dev:server
```

- **Input:** a CSV (or TSV, as copied from a spreadsheet) with a header
  row. `Name` is required. Any other column whose header matches a column
  in the table (case and spaces ignored: "Nickname", "Title", "Team") is
  loaded into it; the rest are ignored and listed, so a typo is obvious
  ("Ignored columns: Tittle").
- **Matching, so running it again never doubles anyone:** by `email` when
  both sides have one; otherwise by name, ignoring case; otherwise, a row
  made inline with only a first name ("Priya") that is the first word of
  exactly one CSV row ("Priya Shah") is that person and gets the full
  name. Anyone else is new.
- **It never deletes.** People who left stay, with their mentions.
- **Dry run first:** it prints "214 rows: 198 new, 12 updated, 4
  unchanged; 3 skipped (no name)" and the first few of each, then asks
  before writing. If it stops partway, running it again finishes the job:
  it matches whoever is already there.

Renames, merges and deletions are also by hand for now: a line of SQL with
`wrangler d1 execute`, or later small options on the same tool.

### Server and storage

- **API:** `GET /api/people` returns every row (a few hundred people is
  small); `PUT /api/people/:id` creates a person (`{ id, name }`), and does
  nothing if that id exists. Both need sign-in like the weeks.
- **In the app:** the storage interface gains `listPeople()` and
  `addPerson({ id, name })`, in the memory store (dev and tests) and the
  server store, with contract tests like the weeks'. The app loads the
  list on start and again when the app comes back into view, and keeps it
  in memory.
- **Backups and export:** the nightly GitHub backup and "Export
  everything" include the people in `journal-export.json` (a `people` list,
  every row, every column); the restore tool loads them back.

### Mentions in the text

- **Stored** in a week's bullet text as `<span data-person="p_x7k2q9">Ella</span>`.
  An older copy of the app drops the tag and shows "Ella".
- **In the editor's tree:** `mentions: [{ from, to, person }]` beside
  `links` and `marks`, split and joined the same way by Enter and
  Backspace.
- **Markdown export:** `@Ella`.
- **Who's mentioned where** is worked out in the browser from the search
  index, which already holds every bullet of every week. Nothing extra is
  stored; the people table knows nothing about bullets.

## Mentions

**Typing.** `@` opens the autocomplete when it comes after a space or at
the start of a bullet (so `me@example.com` doesn't). It shows up to 6
people, matched on the start of any word of their name or nickname: "el"
finds Ella Martinez and Elliot Wu; "mart" finds Ella too. When the table
has a title or team, the row shows it, so two Ellas are easy to tell apart.

**Ranking.** People you've mentioned come first, most recently mentioned
first; then everyone else alphabetically. With a few hundred people loaded,
the ones you actually write about stay on top.

**Choosing.** ↑/↓ and Enter or Tab, or a click or tap. Escape closes the
list and leaves a plain `@`.

**What goes in the text:** the nickname if there is one, otherwise the
first word of the name ("Ella"), so the journal reads naturally. Hovering a
mention shows the full name.

**New person:** with no match, the last row is "New person: Priya" (the
text typed after `@`). Choosing it makes the row (name "Priya") and
inserts the mention. If the spreadsheet later has Priya Shah, loading it
fills her in (see matching above).

**Editing around a mention.** It acts like one word: Backspace at its end
removes it whole; typing next to it is plain text. Arrow keys reach its
text, as with links.

**On the phone:** the same list, just above the keyboard, rows big enough
to tap.

**A merged or missing person:** a mention of a merged row shows and links
the person it was merged into; a mention whose id isn't in the table shows
as plain text.

## The person page

```
 Ella Martinez
 Staff Engineer · Platform           (only if those columns are filled)

 December 2026
   Wed, Dec 2
     - Meet with @Ella
       - Wants more ownership of the API work
       - Been on migrations for months
   Tue, Dec 1
     - [ ] Send @Ella the hiring-loop notes

 November 2026
   Tue, Nov 24
     - [x] Share the offsite agenda with @Ella and @Sam
   ...
```

- **Header:** the name, and title · team when the table has them. Nothing
  else.
- **Body:** month headings, newest first; the bullets newest first (in
  their order within a day). No grouping by day: each bullet's date is in
  the left margin on hover (a click goes to it in its week), or on a phone,
  in grey at the end of its first line.
- **What's included:** each bullet that mentions the person, **with all its
  children** (the notes under "Meet with @Ella" are the point, and they
  won't mention her). If a mentioned bullet sits under one that doesn't
  mention them, its parents show above it as a small grey breadcrumb, as
  in search results. A bullet inside another one already shown isn't shown
  twice.
- **Where it sits:** it takes the week page's place, like search's results
  view. Escape or "Back to week" returns. The URL is `#@ella-martinez`, so
  Back works too.

### Editing on the page

The bullets on a person page are the journal's bullets. Typing, checking a
box, Enter, Tab, Backspace, bold / italic, links and mentions all work, and
each change is saved to the bullet's week the way the week page saves:
after a pause, on leaving, with the same warning if another device changed
that week.

- **One small editor per bullet shown**, holding that bullet and its
  children (the same day editor the week page uses).
- **One save loop per week** with bullets on the page (sync/saver.js, as
  the week page uses). Saving puts each edited bullet back into its week by
  id. New bullets made with Enter at the top level of a card are saved
  right after it, on the same day.
- **Who's on the page is decided when it opens.** A bullet you add there,
  or one whose mention you delete, stays on screen until you leave rather
  than vanishing mid-edit.
- **Between the page and the week:** opening a person page first saves the
  open week (if it can't be saved, as when offline, the page doesn't open,
  like changing weeks). Going back reloads the week, so edits made on the
  person page are there.
- **Stays on the week page:** moving bullets between days or weeks (⌘⇧↑/↓
  at a card's edge, ⌘⇧← / ⌘⇧→, the hold-and-drag gestures) and selecting
  across cards. A click on a card's date goes to that bullet in its week.

## Finding people

- **⌘K:** people whose name matches are listed first, above matching
  bullets ("Ella Martinez · person"). Enter opens their page. A query
  starting with `@` lists only people.
- **Clicking or tapping a mention** opens that person's page.

## Build order

1. **The table and the tool (M).** Migration 0003, `GET` / `PUT
   /api/people`, `listPeople` / `addPerson` in both stores with contract
   tests, the load tool with matching and a dry run, and people in
   backups, export and restore.
2. **Mentions (M–L).** The mention in the schema, tree and stored format;
   the `@` autocomplete on desktop and phone, with ranking and "New
   person"; Markdown export. Tests for typing, Backspace, splitting and
   joining bullets with mentions, and round-trips.
3. **The person page (L).** Read view first (months, children,
   breadcrumbs, ⌘K and mention clicks), then editing in place with a save
   loop per week. Tests for edits showing in both places, saving several
   weeks at once, and conflicts.

## Not in the first version

- Screens for editing people (renaming, merging, adding details): SQL or
  the tool for now.
- Pinned notes about a person that aren't on any day.
- Finding bullets that name someone without an `@`.
- Other nouns (meetings, projects), though the same pattern (a table, a
  mention, a view) would fit them.
