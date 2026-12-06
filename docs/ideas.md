# Ideas

Possible refinements, not yet prioritised. Effort: **S** = under an hour,
**M** = an afternoon, **L** = a day or more.

1. ~~**Clickable links (S–M).**~~ Done: paste a URL over selected text to
   link it (or with no selection, to insert it as a link). Stored as
   `<a href>` in `text`; a click or tap opens it (so a link's text can only
   be reached with the arrow keys). Still open: turning URLs that are *typed* into links, and a way to
   edit or remove a link other than retyping its text.

2. **Bold and italics with ⌘B / ⌘I (M).** The stored format already allows
   simple HTML for this. The work is in:
   - the editor;
   - copy and paste;
   - the Markdown export.

3. **Monitoring (S–M).** Three cheap layers, one for each way it can quietly break:
   1. **Backup failures email you.** A failed nightly backup opens an issue
      in the backup repo, and GitHub emails you. The token needs one more
      permission (Issues).
   2. **Errors on your devices are recorded.** The app sends any error to
      the server, where it appears in Cloudflare's logs. Today they're
      invisible.
   3. **An uptime check.** A free checker (e.g. UptimeRobot) pings a small
      health-check address and emails you if the site is down (Cloudflare,
      DNS, the certificate).

4. **A more distinctive font (S).** For example:
   - a serif for the text (Newsreader, Literata) with sans-serif headings;
   - or a humanist sans (IBM Plex Sans, iA Writer Quattro).

   The font files are stored with the app, so it still opens offline. Pick
   from side-by-side screenshots, like the icon.

5. **A year grid, which is also the calendar (M).** Clicking the week label
   opens a grid:
   - a row per week, a cell per day, shaded by how much you wrote (and
     perhaps how many tasks you finished);
   - tap a week to open it.

   It covers both "a calendar one click away" and "a zoomed-out view of
   past weeks". It needs a small server summary so it doesn't load 52
   weeks one by one.

6. **Calendar events under each day (M–L).** Google gives every calendar a
   private iCal address. The server reads it and shows each day's events
   quietly under the day heading, read-only. This gives context without a
   full Google sign-in integration. The cost: that private address is
   stored on the server as a secret.

7. **Animate pushing to next week (S).** The bullet slides off to the right,
   matching ⌘⇧→ and ↦, and bringing to today could slide in from the left.
   It sits alongside the check-off animation.

8. **Search across all weeks, ⌘K (M).** The biggest long-term gap. All the
   data fits in memory, so search can be instant and needs no server work.

9. **A Monday look-back (S–M).** On the first open of a new week, a small
   panel lists last week's unfinished tasks. You bring along the ones that
   still matter with ⌘⇧←, and the rest fall off. "Tasks don't follow you",
   made deliberate rather than forgetful.

10. **Dark mode (S).** Done: follows the clock (src/ui/theme.js): light
    from 7:00, a dark "dusk" from 18:00, a dimmer "night" from 21:00.
    The menu's Colors row picks Auto or one scheme (kept on the device);
    `?theme=day|dusk|night` pins one for a visit. Maybe later: sunset times
    instead of fixed hours.

11. **Phone gestures (M).** Swipe a bullet right to push it to next week,
    and left to bring it to today, since the toolbar is out of room.

12. **Undo on the phone (S).** The ↶ button is gone, and iOS's
    shake-to-undo may not reach the editor (untested). Options: a
    two-finger tap, or a long-press on the status dot.

13. **Collapse and expand nested bullets (M).** Done: the arrow beside a
    bullet with children, or ⌘;. Stored as `collapsed: true` on the bullet.

14. **"A year ago this week" (S).** A small link in the menu, for looking back.

15. **Passkeys (M).** Face ID / Touch ID sign-in instead of the password.
