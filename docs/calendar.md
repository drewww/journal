# The week calendar (design notes)

Status: **first version built** (Dec 2026, desktop). Settled from the open
questions below:
- **⌘J** or a click on the week label opens it; Esc closes it.
- A plain drop-down panel, no animation. Tiles are small (15px per day) so
  about five months fit without scrolling, well over ±9 weeks.
- **Navigation only, no date picking.** Tiles further ahead than next week
  show their dates on hover but can't be opened.
- **Rolling range:** about 12 months back (further if there's older writing)
  and **3 months ahead**.
- Tile label: the Monday's day number. Weeks start on Monday only.

Code: `src/week/calendar.js` (layout), `src/ui/calendar.js` (panel),
`tests/calendar.test.js`, `e2e/calendar.spec.js`.

This grows out of ideas.md #5 ("a year grid, which is also the calendar")
and queue.md ("zooming out to see all the pages").

## The want

1. **Jump between weeks that aren't next to each other.** Today ‹ › moves
   one week at a time, so going back seven weeks takes seven clicks.
2. **Read dates in the future.** "What's the Wednesday three weeks from
   now?" should be one glance and one hover, with no counting.
3. **See where months start and end.**
4. *Later:* mark weeks (vacation, break, travel).
5. **Days aren't shown by default.** The unit is the week, and the days
   appear on hover.

What it is **not**: a calendar of events, a planner, or a backlog. It's a
map of the week pages, and it can also read off dates.

## Proposal: months as rows, weeks as tiles

A panel drops down from the week label. Each row is a month. Each tile is a
week, with tiles in date order left to right. Tiles all have the same width,
so a given weekday sits at the same horizontal spot in every tile (Monday at
the left edge, Sunday at the right).

```
          ┌────────────────────────────────────────────────────┐
          │  2026                                               │
   Sep    │ [ 31 ][  7 ][ 14 ][ 21 ]                            │
   Oct    │ [ 28|][  5 ][ 12 ][ 19 ][ 26 ]                      │
   Nov    │ [  2 ][  9 ][ 16 ][ 23 ]                            │
   Dec    │ [ 30|▣][  7 ][ 14 ][ 21 ][ 28 ]   ▣ this week       │
          │  2027                                               │
   Jan    │ [  4 ][ 11 ][ 18 ][ 25 ]                            │
   Feb    │ [  1 ][  8 ][ 15 ][ 22 ]                            │
          │                                                     │
          │  Wed, Dec 23 · 3 weeks from now                     │ ← hover readout
          └────────────────────────────────────────────────────┘
```

- **Label on each tile:** the Monday's day number. It's small and quiet, and
  enough to orient by.
- **Which row a week goes in:** the month that holds its **Thursday**, so
  the row has most of the week's days. This is the ISO rule `weekIdOf`
  already uses, so the year boundary works the same way. The week of
  Nov 30 – Dec 6 goes in Dec; Dec 28 – Jan 3 goes in Dec 2026, which is
  ISO week 2026-W53.
- **Weeks that span two months** get a thin vertical rule inside the tile
  where the 1st falls, and the part of the tile from the other month is
  shaded like that month's row (rows alternate between two faint tones).
  Because weekdays sit in fixed positions, a rule a third of the way across
  means "the 1st is a Wednesday", so month starts are visible without any
  day numbers.
- **Rows are ragged** (4 or 5 tiles). That's honest: some months are five
  weeks long.

### Tile states

| State | Look |
|---|---|
| This week | outlined in the accent colour, with a small dot at today's weekday position |
| The week on screen | filled |
| Past week with writing | ink-darkened (v1: has content or not; later: shaded by how much) |
| Past week, empty | plain |
| Next week | normal; it can be opened (the future is one week deep, future.md) |
| Further future | lighter; readable, but can't be opened (see open question 3) |
| Before the first saved week | very faint |
| *Later:* marked week | hatched or tinted, with a short label on hover ("Vacation") |

### Hover: the days appear

Hovering a tile **expands it in place** (it scales up as an overlay, so
nothing reflows) and shows its seven day numbers, with the month rule and
the month's short name at the 1st:

```
   [ 30 │ Dec 1   2   3   4   5   6 ]
     M      T     W   T   F   S   S
```

The day under the pointer is highlighted, and the **readout line** at the
bottom of the panel spells it out: *"Wed, Dec 23 · 3 weeks from now"* (or
"next week", "this week", "5 weeks ago"). Sliding the pointer across a row
of tiles scrubs through dates, and the relative part ("3 weeks from now")
answers want 2 directly.

### Opening and moving

- **Open:** click the week label (as in ideas.md), or a shortcut (open
  question 1).
- **Pick a week:** click a tile to go to that week. The panel closes.
  Browser back returns you to the week you came from, since navigation
  already uses the URL hash.
- **Keyboard:** ←/→ move one week, ↑/↓ move to the tile in the row above or
  below (nearest by position), Enter opens, Esc closes, and **T** jumps the
  selection back to this week. With the keyboard, the readout describes the
  selected week ("Week of Jan 11 · 6 weeks from now").
- **Range:** the panel scrolls vertically. It opens with the week on screen
  roughly centred, and shows about 12 months back (or back to the first
  saved week, if that's older) and 3 months forward.

### Data

v1 needs only "which weeks have content", and `GET /api/weeks` already
returns `{ id, version, updatedAt }` for every saved week. One request when
the panel opens, then cached and updated as you save. No server change.

Shading by *how much* you wrote (ideas.md) needs a small summary from the
server (bullet count per week, maybe tasks done). That's a later step, a
separate endpoint, so the panel never loads week documents one by one.

### Code shape

- `src/week/calendar.js`: pure layout. Given a range and today, return the
  rows: month, the tiles, and each tile's id, Monday, and month split
  position. It's built on `dates.js` and is easy to unit test (W53, the year
  boundary, months starting on a Monday, February with exactly 4 weeks).
- `src/ui/calendar.js`: the panel. DOM, hover, keyboard, opening and
  closing.
- The phone version later reuses the layout module with a different view.

## Marking weeks (later, but leave room)

Something like "Vacation", "Break" or "Travel", one mark per week, shown on
the tile and maybe as a quiet line under the week header.

Where it's stored:
1. **In the week document** (a `mark` field). It syncs and exports for free,
   but marking a future week creates its document early, and the stored
   format changes.
2. **One small "marks" document** (`{ "2027-W03": "Vacation", … }`) next to
   the weeks. No change to week docs, one fetch for the panel. *Leaning
   this way.*

Set it from the tile (right-click, or a key on the selected tile).

## Phone: the week strip

A totally different view from the desktop grid, like a Kindle's multi-page
view: the page you're reading shrinks into one of a row of pages.

- **Tap the dates at the top.** The week page shrinks into a card in the
  middle of a horizontal strip of week cards, one per week.
- **Cards are schematic.** No text inside; each one is a miniature of that
  week's page: a bar per day header (all alike: the point is the shape), and a bar per bullet,
  indented like the bullet. Long bullets get more lines, and tasks have a
  little box (filled when done). You see the shape of a week (busy, empty,
  a long note) without reading it. Only the Monday's date appears as text,
  above the card.
- **Swipe left/right with momentum** (the browser's own scrolling, snapping
  to a card when it stops), so a hard flick crosses many weeks.
- **Cards fill the screen's height** below the heading, which sits at the
  top, so a busy week has room to show its length.
- **Month band** above the cards: each month's name spans its weeks, and the
  name stays in view while you're inside that month.
- **The readout** above the strip names the centred week: "Dec 21 – 27 ·
  3 weeks from now".
- **Tap a card** to open that week (it grows back into the page). Weeks
  further ahead than next week are dimmed and do nothing. ✕ or Back closes
  the strip.
- **Same horizon as the desktop:** about a year back, three months ahead.
- **Data:** the cards draw from the week documents, loaded as they come into
  view (only weeks that were saved; the open week uses what's on screen).
  Fine at this scale (dozens of small requests over a long swipe). If that
  ever feels slow, add a summary endpoint (a list of bullet sizes per week)
  and draw from that.

Later: shrink cards further while flicking fast (the earlier idea), and
pinch to change how many cards fit.

## Open questions

1. **Shortcut to open it.** ⌘K is saved for search (ideas.md #8). Options:
   **⌘J** ("jump"; in Safari it's "jump to selection", which barely matters
   in this app), ⌘⇧C, or **Esc** when nothing is selected. Try ⌘J in each
   browser, as with ⌘⇧L in future.md.
   > J is good.

2. **Panel or zoom-out?** queue.md imagined a big zoom-out animation where
   the page shrinks into its tile. *Recommend:* a plain drop-down panel
   first, and the animation as a later polish step, once the layout feels
   right.
   > start simple. I still want to see +/- maybe 9 weeks withotu scrolling, so the weeks will need to get smaller. But fine to not animate of make it really fancy.

3. **Opening far-future weeks.** Today the future is one week deep. The
   calendar shows the future so you can *read dates*; should clicking
   "Jan 25" open an empty page? Options: (a) future tiles beyond next week
   are read-only (*recommended for v1*); (b) any future week opens, which
   brings back "push to a chosen week" (future.md, "a date picker") and the
   backlog worry; (c) clicking copies the date or inserts it into the
   bullet. That's a different feature, but maybe what "date picking" means
   here?
   > Not far future. Just show the next say 3 months.

4. **What "date picking" is for.** Is want 2 only about *reading* a date
   (answering "which Wednesday?"), or should a picked day *do* something:
   insert "Wed Dec 23" at the cursor, or push the bullet to that day?
   > No picking, just navigating.

5. **Tile label.** Monday's day number (proposed) vs the ISO week number
   (W51) vs nothing until hover. Week numbers are compact but most people
   don't think in them.
   >

6. **Range.** Rolling (about 12 months back, 6 forward, scrolling) vs whole
   calendar years with a year switcher. Rolling keeps "now" in the middle,
   which matters for the future-dates use.
   > Rolling.

7. **Sunday-start display?** No: weeks are Monday-start everywhere
   (design.md Q4). Listed only to close it.
 > No only monday
