PROTOTYPE: EDITOR FEEL
----------------------

Scope for the first build. Background and decisions are in design.md (Decision D).

**The question it answers:** can a ProseMirror-based, per-day bullet editor feel smooth enough to live in every day, on a laptop and on an iPhone, *before* we invest in storage, sync, hosting, or week navigation?

**Outcome:** go/no-go on ProseMirror, answers to three behavior conventions, and (if it's a go) an editor module that carries forward into the real app. The scaffolding around it (seed data, debug panel) is throwaway.


## 1. What we're testing (hypotheses)

| # | Hypothesis | How we'll know |
|---|---|---|
| H1 | ProseMirror gives smooth cursor movement through a nested bullet tree: wrapped lines, any depth, column preserved. | Test scripts T1–T3 pass on all target browsers |
| H2 | Separate per-day editors can feel like one continuous page. | Arrow keys cross day boundaries with no visible seam (T3) |
| H3 | Our structural editing (split, merge, indent, move, toggle) behaves predictably, and undo always restores what you expect. | T4–T8 |
| H4 | The "whole bullets" selection and copy/paste model is implementable and feels natural. | T9–T10 |
| H5 | Editor state maps cleanly to and from the week JSON, with stable ids and correct timestamps. | T11–T12 (automated) |
| H6 | It's fast enough for a busy week. | T13 |
| H7 | It works on iPhone: tapping, keyboard, toolbar, autocorrect. | T14 |
| H8 | You can read and modify the ProseMirror code. | T15 |
| H9 | It's pleasant in real use, beyond passing individual scripts. | T16 |


## 2. Setup

- **Stack:** Vite + plain JS (ES modules). Packages: `prosemirror-model`, `-state`, `-view`, `-transform`, `-keymap`, `-commands`, `-history`, `-schema-list`. No framework.
- **Page:** three day editors stacked in reverse-chronological order (e.g. Wed, Tue, Mon), each under a plain day header. No week navigation.
- **Seed data** (`fixtures/week.json`) deliberately includes:
  - a root bullet with a 3-line wrapped paragraph
  - a run of very short bullets
  - nesting down to depth 6
  - a mix of `note` / `open` / `done` at several depths
  - an empty day
  - a "busy" day of ~50 bullets
- **Debug panel** (toggleable sidebar): live serialized week JSON, the current selection type and position, and the undo depth of the focused editor.
- **Phone access:** `vite --host` over the home LAN. This is plain HTTP, which is fine because we aren't testing the PWA or service worker.
- **Automated tests:** Vitest for the pure model functions (serialize/parse, move, indent, id stamping). Cursor behavior can't be tested meaningfully in jsdom, so it's tested by hand using the scripts below.
- **Target browsers:** Chrome and Safari on macOS (primary), Safari on iPhone (primary), and Chrome or Edge on the home PC (secondary: checks that the Ctrl-vs-Cmd mapping works).


## 3. Behavior to build

### P0: Cursor movement & basic editing (the core of the test)
- ↑/↓ move by *visual* line, including through wrapped lines. They keep the horizontal "goal column" and cross into parent, child, or sibling bullets at any depth.
- ↓ from the last line of a day goes to the first bullet of the day below (= the previous calendar day); ↑ does the reverse. The column is preserved where possible.
- ←/→ at the start or end of a bullet move to the end or start of the adjacent bullet, including across days.
- Home/End and cmd-←/→ go to line start/end; alt-←/→ move by word; cmd-↑/↓ go to the top/bottom of the current day.
- Enter at the end of a bullet creates a new sibling (`open` task at root, `note` when nested). Enter mid-text splits the bullet; the new bullet gets the text after the caret.
- Enter at the end of a bullet that has children inserts the new bullet as its **first child**. *(Convention to confirm.)*
- Enter on an empty nested bullet outdents it.
- Backspace at the start of a bullet merges it into the end of the previous visible bullet; its children come along. Backspace on an empty bullet deletes it and puts the caret at the end of the previous bullet.
- Delete at the end of a bullet pulls up the next bullet's text.
- Clicking in text puts the caret there. Clicking a checkbox toggles it without moving focus or the caret.
- Undo/redo (cmd-Z / cmd-shift-Z) covers both text and structure, with typing grouped sensibly.

### P1: Structure & tasks
- Tab / shift-tab indent and outdent a bullet together with its subtree. Outdent semantics: following siblings become children of the outdented bullet. *(Convention to confirm. Build a debug toggle for the Logseq-style alternative, where siblings stay put.)*
- cmd-shift-↑/↓ moves a bullet and its subtree past siblings. At the first or last sibling it hops out to the parent's neighbor. It stops at day boundaries. *(Convention to confirm.)*
- cmd-Enter toggles `note` ↔ `open`. Clicking the checkbox or pressing cmd-shift-Enter toggles `open` ↔ `done`. A `done` bullet is struck through, sets `completed`, and clears it when un-completed.
- Shift-↑/↓/←/→ extend the selection. Within one bullet it's normal text selection. Once it crosses a bullet boundary it snaps to whole-bullet selection (highlighted rows). Selection never crosses days.

### P2: Whole-bullet copy/paste
- Copying or cutting a bullet selection carries the bullets with their subtrees and attributes.
- Paste inserts them as siblings after the current bullet, or replaces the current bullet if it's empty. Pasted bullets get new ids and keep their `created`.
- Copy/paste works between day editors.
- Plain text pasted from outside becomes one bullet per line, with leading tabs or 2/4 spaces turned into nesting. A single line pasted mid-bullet inserts inline.

### P3: Data mapping
- Each day editor converts to and from the week JSON losslessly.
- Every bullet has a unique id. `created`, `updated` and `completed` are stamped correctly through split, merge, paste, and undo.

### P4: Mobile
- A toolbar pinned above the on-screen keyboard: indent, outdent, toggle task, move up, move down, undo. Tapping a button must not steal focus or close the keyboard.
- The caret stays visible while typing near the bottom of the screen, and the page doesn't jump when the keyboard opens.

### Explicitly not built
Persistence, server, sync, week pages/navigation, PWA install, bold/italic/links, search, collapse/expand.


## 4. Test scripts

Run each script on every primary browser. Record pass/fail and notes in a table at the bottom of this file.

**Cursor (H1, H2)**
- **T1 Goal column.** Put the caret at column ~30 of the 3-line wrapped bullet. Press ↓ repeatedly through a short bullet (caret lands at its end) and then into a long bullet. The caret should return to ~column 30, not stay at the short bullet's end column. Repeat with ↑.
- **T2 Depth crossing.** From a depth-5 bullet, press ↓ into a root bullet and ↑ back. The caret tracks the text position visually and never lands "inside" the bullet marker or checkbox.
- **T3 Day seams.** Arrow ↓ off the last line of Wednesday into Tuesday, and ↑ back. Also →/← across the seam, and through the empty day. There should be no focus flicker, no scroll jump, and the column preserved.

**Structure & undo (H3)**
- **T4 Split/undo.** Press Enter mid-word, then undo. You should have a single bullet again, with the caret where it was. Redo, then undo twice.
- **T5 Merge.** Backspace at the start of a bullet that has children: the text joins the previous bullet and the children are re-parented sensibly. Then undo.
- **T6 Indent run.** Tab a bullet 3 times, shift-tab twice, then undo all the way. Check that the tree matches the original exactly (compare the debug JSON).
- **T7 Move.** cmd-shift-↑ a bullet with children past a sibling that has children, past the first sibling (hops to the parent's neighbor), and up to the day boundary (stops there).
- **T8 Tasks.** Toggle a note → task → done → open → note. `completed` is set on done and cleared after. Clicking the checkbox while typing in a different bullet doesn't move the caret.

**Selection & clipboard (H4)**
- **T9 Block cut/paste.** Shift-↓ from mid-text across 3 bullets: the selection snaps to whole rows. Cut, then paste into another day. The bullets arrive with their subtrees and kinds, with new ids and the original `created`. Undo in each editor restores each side.
- **T10 External paste.** Paste an indented plain-text list from Notes or a text editor: the nesting is correct. Paste a single line mid-bullet: it's inserted inline.

**Data (H5), automated**
- **T11 Round-trip.** For the fixture and for random generated trees, `serialize(parse(json))` equals `json`.
- **T12 Id fuzz.** Apply 500 random operations (split, merge, indent, outdent, move, paste, undo). After each one, all ids are unique and every bullet has `created` ≤ `updated`.

**Performance (H6)**
- **T13** Load the 50-bullet day plus a synthetic 300-bullet week. Typing latency should feel instant (target: no frame over 16 ms in the Performance panel during typing). All editors should be interactive in under 200 ms.

**Mobile (H7)**
- **T14 iPhone.**
  - Tap to place the caret in a wrapped line and in a deep bullet.
  - Type with autocorrect and predictive text on.
  - Dictate a sentence.
  - Use each toolbar button: the keyboard stays open.
  - Type into the last bullet when it's near the bottom: the caret stays visible.
  - Rotate the phone.
  - Press Enter/Backspace at bullet boundaries (iOS sends these differently from desktop).

**Code readability (H8)**
- **T15** You read the keymap and the move-bullet command, then make one small change yourself (e.g. rebind the complete shortcut, or change the default kind of a new child). If you can't follow it, that's a finding.

**Real use (H9)**
- **T16** Journal for real for 15 minutes on the laptop and on the phone. Note anything that surprises you: caret jumps, lost focus, bullets that disappear, undo that doesn't restore what you expected.


## 5. Conventions this will settle
1. Enter at the end of a parent → first child (vs. next sibling).
2. Outdent → following siblings become children (vs. staying put). There's a debug toggle to compare both.
3. Move up/down stops at the day boundary (vs. crossing into the adjacent day).
4. The "complete" shortcut key.


## 6. Risks this prototype does NOT test

Ordered by how much they worry me.

| Risk | Why it matters | When / how to retire it |
|---|---|---|
| **Applying remote updates under the cursor.** Refresh-on-focus (C2) replaces an editor's contents while it may hold the caret. | Directly threatens "smooth cursor": a background reload can jump the caret or wipe undo history. | Next milestone (persistence). Only replace a day editor's content if it actually changed; map the selection through; never reload the editor that has focus while the user is typing. |
| **Auth inside an installed iOS PWA.** Cloudflare Access and Dropbox OAuth both rely on redirects/cookies. A standalone iOS PWA has its own cookie jar and tends to bounce logins out to Safari. | Could make "open from home screen" fail or re-prompt for login often, which kills the journaling habit. | A small spike right after the prototype: a hello-world PWA behind Access (and/or Dropbox OAuth) installed on the phone, checked over several days. |
| **Data loss when the phone kills the app.** iOS can suspend or terminate a backgrounded PWA before a debounced save finishes. | The worst outcome for a journal. | Persistence milestone: save on `visibilitychange`/`pagehide`, plus a local draft in IndexedDB that's replayed on next open. |
| **iOS standalone-mode quirks.** Viewport and keyboard behavior, safe areas, and the service worker serving a stale app version. | The prototype runs in a Safari tab, and standalone mode behaves differently. | PWA milestone. Re-run T14 in installed mode. |
| **A full week page.** 7 editors, scroll position, "today at top", week navigation, and midnight rollover with the app open. | Layout and focus management across many editors; performance with long histories when navigating back. | Week-page milestone. T13 gives an early performance signal only. |
| **Undo across days and reloads.** Undo history is per editor and lost on reload. | "I cut it from Tuesday, where did it go" after a reload. | Accept for v1; revisit if it bites. |
| **Rich text later.** Adding bold/italic/links (especially link editing on mobile) isn't exercised. | Could be fiddlier than expected, but it's optional. | Only if/when you want it. The schema allows adding it without a data migration. |
| **Timezone and week math.** PT day boundaries, ISO weeks, DST transitions. | Classic off-by-one bugs: bullets land on the wrong day. | Unit tests in the week-page milestone. |
| **Conflict UX (409 warning).** | Rare, but must not lose data. | Persistence milestone. |
| **Collapse/expand of subtrees.** Not requested, but your Logseq trees reach depth 8. | You may miss it on busy days. | Notice during T16; add later if needed. Logseq-style collapse fits the schema easily. |
| **Long-term maintenance.** ProseMirror upgrades and browser changes. | Low; ProseMirror is stable and widely used. | Pin versions. |
| **Accessibility, Android, multiple tabs on one device.** | Out of scope for a single-user iPhone/Mac setup. | Not planned. |


## 7. Results

| Test | Mac Chrome | Mac Safari | iPhone | PC | Notes |
|---|---|---|---|---|---|
| T1 | | | | | |
| T2 | | | | | |
| T3 | | | | | |
| T4 | | | | | |
| T5 | | | | | |
| T6 | | | | | |
| T7 | | | | | |
| T8 | | | | | |
| T9 | | | | | |
| T10 | | | | | |
| T11 | auto | | | | |
| T12 | auto | | | | |
| T13 | | | | | |
| T14 | – | – | | – | |
| T15 | | | | | |
| T16 | | | | | |
