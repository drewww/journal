# Roadmap

What's left to build, as of v0.1 (Dec 2026). Everything here is open; done
items get deleted rather than ticked. plan.md is the original brief.

Effort: **S** = under an hour, **M** = an afternoon, **L** = a day or more.

## Looking back

- **A Monday look-back (S–M).** On the first open of a new week, a small
  panel lists last week's unfinished tasks. Bring along the ones that still
  matter (⌘⇧← or the hold-and-drag gesture); the rest fall off. "Tasks don't
  follow you", made deliberate rather than forgetful.
- **"A year ago this week" (S).** A small link in the menu.
- **Calendar weeks shaded by how much you wrote (M).** Today a tile is just
  written-in or not. Shading by amount (and maybe tasks finished) needs a
  small server summary (bullet counts per week) so the calendar doesn't load
  every week.
- **Marking weeks (M).** "Vacation", "Break", "Travel": one mark per week,
  shown on its calendar tile and maybe quietly under the week header. Leaning
  towards one small "marks" document (`{ "2027-W03": "Vacation" }`) next to
  the weeks, so week documents and the stored format don't change. Set it
  from the tile (right-click, or a key on the selected tile).
- **Seeing what's waiting next week (S).** A hint like "3 waiting for next
  week" on this week. Only if it turns out you forget what you've pushed.
- **"From Dec 3" on pushed bullets (S).** `created` already records the
  original date, so no format change. Only if it's missed.

## Editing

- **Search on the phone (M).** ⌘K search is desktop-only.
- **Links (S–M).** Turn URLs that are *typed* into links (pasting already
  does), and a way to edit or remove a link other than retyping its text.
- **Undo on the phone (S).** There's no undo button, and iOS's
  shake-to-undo may not reach the editor (untested). Options: a two-finger
  tap, or a long-press on the status dot.
- **Bold / italic on the phone (S).** Untested: iOS's text menu (Format →
  B / I) should work, since the editor reads back `<b>` / `<i>`. Check on a
  real iPhone, then add a test that sends the same commands.
- **Delete on an empty bullet, on the phone (S).** Seen once: the first
  press indented it, the second deleted it. Not reproduced yet.

## Calendar and week strip polish

- **Dark mode by sunset (S).** Switch at sunset rather than at fixed hours.
- **Week strip: faster flicks (S–M).** Shrink the cards while flicking fast,
  and pinch to change how many fit.

## Bigger features

- **Calendar events under each day (M–L).** Google gives every calendar a
  private iCal address. The server reads it and shows each day's events
  quietly under the day heading, read-only: context without a Google
  sign-in. The cost: that address is stored on the server as a secret.
- **Offline editing (M–L).** Today unsaved edits are kept on the device and
  saved once back online, but a week that isn't loaded can't be opened
  offline, and moving bullets between weeks refuses. Next step: keep recent
  weeks on the device (IndexedDB) and queue saves; conflicts are already
  handled.
- **Passkeys (M).** Face ID / Touch ID sign-in instead of the password.

## Reliability

- **Monitoring (S–M).** Three cheap layers, one per way it can quietly break:
  1. a failed nightly backup opens an issue in the backup repo, so GitHub
     emails you (the token needs the Issues permission);
  2. errors on your devices are sent to the server and show in Cloudflare's
     logs (today they're invisible);
  3. an uptime check (e.g. UptimeRobot) on a small health-check address.
- **Merging edits per bullet (L).** Only if the "changed on two devices"
  warning turns up often in practice.
- **Running on a Raspberry Pi (M).** A file-based storage backend and a Node
  entry point for the server, reached over Tailscale. The storage interface
  (src/storage/interface.js) already keeps this open.

## Decided against

So they don't come back by accident:
- **Pushing further than next week, or a date picker.** The future stays
  one week deep; the calendar shows later dates but doesn't open them.
- **A "Later" list or backlog** outside the weeks.
- **Markup in the text** such as `@next` tags.
- **Wiki-style `[[page links]]`** and importing Logseq history.


## Speculative futures

 - Other "nouns" in the system than week.
  - "Person" is an obvious one; a note per person. Maybe organized by month.
    - Could do it purely as a virtual page, with markup on the items. @[name] to include it in the person page.
  - "Meeting" is another. Pre-populate a day with the meetings as tasks.
    - Nice to get to tick them off as you do meetings. Natural container for stuff happening in the meeting.
    - Meetings generate tasks.
- Exposing this data set for agents? Writing to tasks from an MCP or reading from them. Could be an interesting exploration of how that all works. 
- There are the handful of cases I used the pages like a 360 review for someone, or an especially meaty project. The game dev projects sometimes used more complexity.
  - This may just make more sense in text files, keeping journal tight.
- Visualization and metadata over time.
- Reminders? Alerts?