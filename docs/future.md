# Sending a bullet into the future (design notes)

Status: **built** (Dec 2026), as "push to next week":
- **⌘⇧→** pushes to next week, and **⌘⇧←** brings to today (replacing ⌘⇧.);
  in the editor they replace "select to the start/end of the line";
- **›** opens next week, and nothing further;
- on a phone: swipe → or ← and keep holding (week/gestures.js); the
  toolbar briefly had ↤ and ↦ buttons, since replaced by the gestures.

The notes below are the design as proposed; the keystroke section was
settled as above.

## The want

"I can't do this now, push it into next week." One keystroke. The bullet
leaves this week, so it stops nagging, but it isn't forgotten: it's waiting
when next week starts.

This fits the journal's rule that **tasks don't follow you**. Nothing moves
on its own. Pushing is a deliberate, one-week hop, chosen each time, just
like ⌘⇧. ("bring to today") in the other direction.

## Proposal: "Push to next week"

- **A keystroke** on the bullet with the caret (or the selected bullets)
  moves it, with its children, to the **top of next Monday**.
- **"Next week" means the week after today**, whichever week you're
  looking at. Pushing something from three weeks ago still lands on the
  coming Monday.
- **The caret stays where it was** and a notice says "Moved to Mon, Dec 7".
  This works like ⌘⇧., so you can work down a list pushing things.
- **On a phone:** a toolbar action (see open questions; the toolbar is full).
- **When next week arrives**, the bullets are simply there at the top of
  Monday. Monday is the bottom of the page until the week moves on, but on
  Monday itself it's "today", at the top.

### No change to the stored format

A week document can already hold any of its own dates, and the server
accepts any week. The pushed bullet is stored in next week's document,
under that Monday. It keeps its id, `created` and `updated`, exactly like
⌘⇧. does across weeks.

The mechanism exists too. "Bring to today" from an older week already:
1. writes the target week on the server first, retrying on top of another
   device's save;
2. removes the bullet from the open week only once that write succeeds.

So a failure leaves a copy rather than a loss, and it refuses when offline.
Pushing is the same operation with a different target (`src/week/move.js`,
`bringToToday` in `src/app.js`).

## Seeing what's been pushed

Today you can't navigate past this week (the › button is disabled, and
future URLs open this week). Once things can be pushed, that's a problem:
- you can't check what's waiting;
- you can't fix a mistaken push (there's no undo across weeks);
- you can't pull something back.

Options:

1. **Allow viewing next week, and only next week.** › is enabled when next
   week has content, and it's a normal editable page. From there, ⌘⇧.
   pulls a bullet back to today. *Recommended.* It's the smallest change,
   reuses everything, and keeps "the future" one week deep.
2. **A hint on this week.** "3 waiting for next week" near the week
   header, expanding to a read-only list. Visible, but it's a new UI
   element and still needs a way to pull things back.
3. **Both:** the hint links to option 1.

Start with 1; add the hint if it turns out you forget what's there.

## Keystroke

The pair should feel related: ⌘⇧. brings a bullet *here*; this sends it
*on*. Constraints:
- browsers reserve some combinations outright: ⌘⇧[ / ⌘⇧] (tabs), ⌘⇧N
  (incognito), ⌘⇧T (reopen tab);
- ⌘⇧← / ⌘⇧→ already select to the start or end of the line;
- ⌥⌘↑ / ⌥⌘↓ move between days.

Candidates, best first:
- **⌘⇧L ("later").** Easy to remember. Safari uses it to show the sidebar,
  so it needs checking in the browsers you actually use. In an installed
  app (no browser menus) it's free.
- **⌘⇧, (comma).** Sits right next to ⌘⇧., but the link between "comma"
  and "next week" is weak.
- **⌘⇧. pressed twice** ("send it further"). Clever but hard to discover,
  and slow.

Decide by trying ⌘⇧L in each browser and device; fall back to ⌘⇧,.

## Variants considered

- **A date picker defaulting to next Monday.** A generalisation: same
  storage, any future date. It adds UI (a popover, keyboard handling,
  phone layout) and invites a planning system, which the journal isn't.
  Worth it only if "next Monday" turns out to be wrong often. If it comes,
  make the picker optional: the keystroke pushes to Monday, and holding ⌥
  (or a second key) opens the picker.
- **Typing `@future` or `@next` in the text.** Rejected: it's markup in a
  no-markup editor, it can fire by accident, and it needs a parser and
  rules for editing the tag later. A keystroke is clearer.
- **A "Later" list outside the weeks.** Rejected: that's a backlog, which
  the design avoids on purpose ("not a queue with a backlog").

## Edge cases

- **Pushing on a Sunday:** next Monday is tomorrow. That's fine.
- **Skipping a week entirely:** pushed bullets stay on that Monday, now in
  the past, and fall off naturally like any other day's tasks. They don't
  roll forward again. That's consistent with the philosophy; push again if
  it still matters.
- **Pushing again from next week:** it hops another week. No limit, but
  each hop is a decision.
- **Done items and notes:** allowed. They move with their parent anyway.
  Pushing a lone note is unusual but harmless.
- **Where on Monday:** at the top, above anything already written there,
  so the waiting items are the first thing you see. Their order is kept.
- **Undo:** like ⌘⇧. across weeks, not with ⌘Z. With option 1 above, you
  go to next week and pull it back with ⌘⇧.
- **Where it came from:** not shown. `created` already records the
  original date, so a later version could show a quiet "from Dec 3" without
  changing the stored format. Leave it out until it's missed.
- **Backups and export:** next week becomes a normal week document, so it's
  included automatically.

## Rough size

Small to medium:
- the keystroke, a toolbar action and the notice;
- generalising `bringToToday` to take a target date and week;
- allowing › into next week (navigation, the URL clamp, which days are
  shown for a future week);
- tests.

There's no server or format change. The main design decision left open is
the keystroke.
