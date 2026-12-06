DESIGN QUESTIONS
----------------

Clarifying questions on plan.md. Answer inline under each `>` line.

The questions that most shape the big decisions (access, storage, sync) are 2, 3, 12, and 14.


## Usage & scale

1. **Volume.** Roughly how many bullets/day, and how many years of history do you expect? (Decides whether "load the whole week/archive into memory" is fine — almost certainly yes, but worth confirming.)

> Maybe 5-10 bullets a day. Sometimes there will be more like 50. If you want to be clever, you could look up the logseq history in Dropbox and analyze my usage patterns. The day-based journals there are similar to what I'm doing, but I want way more light weight.

2. **Offline.** Do you need to write on your phone with no signal (subway, plane) and have it sync later? Or is "requires a connection to save" acceptable? This is the single biggest driver of sync complexity.

> Connection to save is fine for now. Nice if we could bolt on offline cached webapp capabilities later; I've seen google apps do this. But it's a nice-to-have, and I can probably live fully without.

3. **Concurrent devices.** "Single user" often still means a laptop tab left open while you edit on your phone. If both touch the same week, is last-write-wins (possibly losing one side's edits) acceptable, or do we need at least conflict detection + a warning?

> Warning is nice. But last-write-wins should be fine as long as the writing frequency is like within 30s or when the window gets blurred or whatever triggers.


## Journal model

4. **Week boundaries.** Does a week start Monday or Sunday? What time zone defines "today" when you travel?

> Week starts Monday. I travel rarely, for now just keep everything in PT.

5. **Empty days.** Do days with no notes still render as empty headers you can click into, or does only today appear automatically and past days only show if they have content?

> Accumulate them as empty headers for now. Easy to change later.

6. **Editing the past.** Can you freely edit past days/weeks, or should they be read-only/discouraged?

> Freely edit past days. But if it matters for storage, we could define a window beyond which they're paged out of memory or become read-only. Like beyond 3 months, I think it's very very rare to change.

7. **Unfinished tasks.** At a new week (or day), should open tasks carry forward automatically, carry forward on request, or just stay where they are like a paper journal?

> Stay where they are! Key design point. It is not accumulating. They naturally fall off and require getting re-added to reassert continued relevance.

8. **Moving bullets.** Do you need drag/move of bullets between days? Indent/outdent with tab/shift-tab assumed — correct?

> Indent/outdent, yes. tab/shift-tab. Drag and drop bullets not necessary. But would want normal text editing C&P behavior to reorder. Maybe add a shortcut to move up and down (cmd-shift-up-arrow maybe?)

9. **Search.** Do you need search across all weeks? Day one, or later?

> Search ... not required in v1. But eventually will want to search across all weeks. 

10. **Bullet types.** Will "task vs non-task" ever expand (e.g. cancelled, migrated, scheduled — bullet-journal style)? Affects whether task state is a boolean or a status enum.

> Well, there are at least 3 states. It's task/non, and then if task, completed/not. That could be two booleans or more states. Not sure.


## Content & formatting

11. **Formatting input.** For bold/italic/links, do you want to type markdown that renders (`**bold**`, `[text](url)`), or a rich editor with cmd-B/cmd-I where you never see markup?

> cmd-b/cmd-i, don't see markup.

12. **Raw-text access.** When you say "close to raw text" — do you actually want to open/grep/edit the data files outside the app (text editor, Obsidian, git), or is it more that you want it simple and exportable? These lead to quite different designs.

> Yeah, this is a big choice and I'm not sure. I don't expect to actually open them outside the app and move around them ever. But yeah, the more it's simple and exportable I feel like it opens up options like version control, putting different front-ends on top, etc. Maybe it doesn't matter. We can brainstorm the option space here in more depth.


## Access & ops

13. **Privacy.** How sensitive is the content? Is "obscure URL + password" enough, or do you want real auth, or even encryption so the host can't read it?

> Not sensitive, but would want some basic control. I don't know how obscure we could really make things these days. 

14. **Existing infrastructure.** Do you already pay for or use a host (Vercel, Fly, Cloudflare, a home server/NAS, a VPS)? Or a storage service you'd happily piggyback on (iCloud Drive, Dropbox, a GitHub repo)?

> I pay for iCloud, yes. Don't pay for any of the other hosted ones, but have used Dropbox for syncing Logseq well in the past. (But it never worked cleanly on phone, and I'm always on the edge of the permissable number of dropbox devices WITHOUT paying. So my phone is generally not included. I have home laptop, home pc, phone, work laptop.)

> I have a raspberry pi that I could setup as a mini home server. Also contemplated a tailscale option, and just assume access is controlled at that layer. 

15. **Phone experience.** Is a mobile web page enough, or do you want it installable as a home-screen PWA? (Note: cmd-enter doesn't exist on phone keyboards — we'll need touch equivalents either way.)

> Ideally home-screen PWA if that's not too hard. Obv, yeah, this would imply touch controls also.

16. **Stack & maintenance.** Any language/framework preferences or aversions? How much ongoing maintenance are you willing to do (zero / occasional / happy to tinker)?

> Happy with Javascript-heavy; confident in that language. Not at all familiar with React, though. Doesn't mean we can't use it, just means it will be mostly unintelligble to me. For back-end, whatever. I've written Python, don't love it. Written ruby, but don't want to do rails here. Open to back-end suggestions. 

17. **Backups & history.** Do you want automatic version history (e.g. git commits, daily snapshots) so a bad sync can't destroy a week?

> Yes, some sort of periodic backup. Either via the storage layer (dropbox, etc.) but if not that, then we'd want to snapshot the contents and back up on some frequency. Daily fine. Probably very minimal total space.


---

SYNTHESIS: DECISIONS, OPTIONS, TRADEOFFS
----------------------------------------

## What your Logseq history says

I analyzed `~/Dropbox/logseq/journals` (1,357 files, 2020-01 → 2026-11):

- **Volume:** ~1,330 journal days over ~7 years, **5.7 MB total**. Last 200 days: mean 16 bullets/day, median 12, p90 39, max 113. → Data size is a non-issue for any option. The entire history fits in browser memory; client-side search over everything is viable.
- **Nesting is deep.** Bullet counts by depth: 4.8k / 8.7k / 8.7k / 4.7k / 1.7k / 350 / 90 / 20 (max depth 8). → Arbitrary-depth trees are a hard requirement; depth 3–4 is routine.
- **Tasks:** 1,810 DONE, 1,052 LATER, 558 TODO, ~0 NOW/CANCELED. Many tasks live at depth 1–2, not just root. → Real usage is two-state (open/done); the "default root = task" rule is right but sub-bullet tasks are common, so the toggle matters.
- **Formatting:** 98 URLs, 92 bold markers, 1,148 `[[wiki links]]`. → Links matter more than bold/italic. Wiki-links are explicitly *out of scope* here (see open question below).
- **22 Dropbox "conflicted copy" files.** This is exactly the failure mode of naive flat-file sync, and an argument against putting a file-sync service (Dropbox/iCloud) in the write path.


## Constraints distilled from your answers

- Online-only for v1; offline is a later nice-to-have (shouldn't be designed out).
- Last-write-wins acceptable; warning on conflict preferred. Saves on debounce/blur.
- Monday weeks, in one fixed time zone (Pacific here; configurable per installation). Empty days render as headers. Tasks never carry forward on their own; you bring one along with ⌘⇧← (top of today, from any day or week) or push it to next week with ⌘⇧→ (added Dec 2026).
- Past is freely editable (≥3 months back is "practically frozen").
- Rich editing (cmd-B/I, no visible markup), links. Tab/shift-tab indent, cmd-shift-↑/↓ move (on into the next day at a day's edge), normal copy/paste of multiple bullets to reorder.
- Installable PWA with touch controls.
- JS-heavy is good; avoid React-heavy code you can't read; no Rails; Python meh.
- Basic access control; content not sensitive.
- Devices: home laptop, home PC, phone, work laptop. Have iCloud, a Raspberry Pi, interest in Tailscale. Don't want to pay for Dropbox.
- Daily backups.


## Decision A — Hosting & access (your Q1)

Ruled out early: **iCloud as a backend.** There's no browser-accessible iCloud Drive API; CloudKit JS exists but requires a $99/yr Apple developer account and is clunky. **Dropbox** is ruled out by the device-limit issue.

**A1. Cloudflare (Pages + Workers + D1/KV), auth via Cloudflare Access**
- Static PWA on Pages, small JS API on a Worker, data in D1 (SQLite) or KV.
- Auth: Cloudflare Access (free tier) puts an email-one-time-code login in front of the whole site with zero auth code on our side. Session lasts weeks. *(Superseded by M1: Access fails in installed iOS apps; using in-app password sign-in instead. See resolution below.)*
- ➕ $0, always up, HTTPS automatic (required for PWA), works on every device including the work laptop with nothing installed. Cron triggers for backups built in.
- ➖ Vendor-specific runtime (mitigated — see Decision E). Data isn't literally files you can `ls`.

**A2. Raspberry Pi at home, access via Tailscale**
- Node server on the Pi; data as files on disk; `tailscale serve` provides a real HTTPS cert (needed for the PWA service worker).
- Auth: none in-app — being on your tailnet *is* the auth.
- ➕ Truly flat files you own; $0; maximum tinkerability; git-commit backups trivially.
- ➖ Every device needs Tailscale running — **is that allowed on your work laptop?** Phone must have the VPN toggled on. Availability depends on home power/internet and SD card health. You're the sysadmin.
- Variant: Tailscale Funnel exposes it publicly, but then you need in-app auth again.

**A3. No server: static PWA + private GitHub repo as the database**
- App on GitHub Pages (or Cloudflare Pages); reads/writes week files via the GitHub REST API using a personal access token stored on each device.
- ➕ No backend at all. Version history and backups are free (it's git). Files are literally markdown/JSON in a repo. Conflict detection is built in (writes require the file's current SHA).
- ➖ ~0.5–1s latency per save; a commit per save is noisy (fine, but ugly history). Token lives in browser storage on each device and must be entered once per device. Not as fast feeling.

**A4. Generic PaaS (Fly.io, Render, Railway)** — works, but no free tier worth relying on now and no advantage over A1. Not recommended.

**Recommendation: A1 (Cloudflare)**, because it's the only option that's zero-maintenance *and* works on the work laptop and phone without installing anything. If you'd rather own the files and Tailscale-on-work-laptop is fine, A2 is a great second choice — and Decision E keeps the door open to move between them.

> Tentatively A1, with potentially the Dropbox-based A3.

> **Resolved (2026-12-03, M1):** A1, Cloudflare, built as a Worker + static assets (not classic Pages) + D1. Storage medium for B3 is therefore D1. Dropbox dropped for now: slow saves.
>
> **Auth changed from the plan:** Cloudflare Access is *not* used. Its sign-in is a chain of cross-site redirects that fails intermittently inside an installed iOS app once a session ends: redirect loops, and a stale token with no way to recover. Instead, the app signs in on its own origin:
> - a password form, checked against a PBKDF2 hash stored as a Worker secret;
> - a 1-year session cookie that page scripts can't read and other sites can't send, renewed while in use;
> - sessions in D1, stored by token hash; "sign out everywhere" ends them all;
> - rate-limited logins.
>
> Verified on laptop and iPhone, including re-login after a revoke. Passkeys could replace the password later. See `spikes/m1-hosting/README.md` at tag `m1-done` (the spike itself was removed afterwards).


## Decision B — Data model & storage format (your Q2, Q12)

**Unit of storage: the week.** One document per ISO week (`2026-W49`). It matches the UI ("page"), is the natural unit for last-write-wins, and at ~100–300 bullets is tiny. Weeks older than ~3 months are naturally never loaded unless you navigate there.

**Node shape (proposed):**
```json
{ "id": "n_8f3k", "kind": "open", "text": "Call <a href=\"https://…\">dentist</a> about <b>Tuesday</b>",
  "created": "2026-12-01T09:12:00-08:00", "updated": "…", "children": [ … ] }
```
Week doc: `{ "week": "2026-W49", "version": 17, "days": { "2026-12-01": [nodes…], … } }`

**B1. Task state representation**
- (a) Two booleans: `task: bool`, `done: bool` — allows the meaningless `task:false, done:true`.
- (b) **Single enum `kind: "note" | "open" | "done"`** — no invalid states; extending later (`"cancelled"`, `"deferred"`) is additive. Your Logseq data shows you only really used two task states.
- Recommendation: **(b)**.

**B2. Inline rich text representation**
- (a) **Sanitized HTML subset** — only `<b> <i> <a href>` allowed (maybe `<code>`, `<s>`). Matches what a `contenteditable` editor produces natively; trivial to render; easy to export.
- (b) Inline markdown (`**b**`, `[t](u)`) stored, rendered as rich in the editor — more "raw text" but requires a two-way converter in the editor.
- (c) Plain text + mark ranges (ProseMirror/Quill-style JSON) — most robust programmatically, least human-readable.
- Recommendation: **(a)**, with a strict sanitizer on save. Markdown is produced by export when wanted.

**B3. On-disk / in-DB format**
- (a) **JSON document per week** (a D1/KV row, a file on the Pi, or a file in git). Simple, lossless, holds arbitrary metadata.
- (b) Markdown per week, metadata smuggled in (Logseq-style `id:: …` properties, `- [ ]`/`- [x]`). Human-editable, but parsing/round-tripping is fragile and is exactly where Logseq got hairy.
- (c) Normalized SQL (`nodes` table with parent_id/order) — best for search and per-node merges later, overkill now.
- Recommendation: **(a) JSON as the source of truth + automatic markdown export** (in the daily backup). This gives you the "raw text / alternate front-ends / version control" benefits without making markdown a format the app must parse. Since you don't expect to edit files outside the app, nothing needs to round-trip.

> Agree on all recommendations, with the hanging question on B3 about what the storage medium is for the documents.


## Decision C — Sync & concurrency (your Q3)

**C1. Whole-week last-write-wins.** Save the full week doc on debounce. Simplest; silently loses edits if two devices edit the same week.

**C2. Whole-week save with optimistic versioning (recommended).** Each week has a `version`. Client sends `baseVersion` with its save; server rejects with 409 if stale. Client then shows a warning ("This week changed on another device — reload / overwrite"). Plus: re-fetch the current week on window focus/visibility change, so a stale laptop tab refreshes itself before you type. Costs ~20 lines over C1 and covers your "warning is nice" ask.
- Save triggers: ~1.5s debounce after typing stops, on blur, on `visibilitychange`→hidden (important on phones — the app can be killed when backgrounded), and on navigating weeks.

**C3. Per-node merge** — on conflict, merge by node id + `updated` timestamp. Handles "added bullets on phone and laptop" gracefully. Worth it only if C2 warnings actually happen often. Good upgrade path because nodes already have ids.

**C4. CRDT (Yjs/Automerge).** Real offline + real merging. Heavy and opaque storage. Only if offline becomes a must-have.

**Offline later:** C2 + a service worker + a local queue (IndexedDB) of unsaved weeks gets you "works offline, syncs when back, warns on conflict" without a CRDT. Nothing in C2 prevents this.

> C2.


## Decision D — Editor architecture (not in your original questions, but it's the hardest part)

The tension: you want rich text with no markup, a bullet tree, keyboard tree operations, *and* "normal copy/paste across bullets to reorder."

**D1. One `contenteditable` per bullet, hand-written in vanilla JS.** (How Workflowy/Logseq work.)
- ➕ Simple mental model; each bullet is a DOM row you understand; tree ops (indent, move, toggle) are easy.
- ➖ Native text selection can't span bullets. Multi-bullet copy/paste needs a custom "block selection" mode (e.g. shift-↑/↓ or Esc to select whole bullets, then cmd-C/X/V). Doable but it's custom work, and mobile selection is fiddly.

**D2. ProseMirror (or Tiptap, its friendlier wrapper) — one editor per day, nested-list schema.**
- ➕ Cross-bullet selection, copy/paste, undo/redo, IME/mobile input, and bold/italic/link marks all work correctly out of the box. Framework-agnostic plain JS — no React needed. Tiptap ships task-list and list-keymap extensions close to what you want.
- ➖ Steeper learning curve; the document model is ProseMirror's, so we map it to/from our week JSON. Customizing behavior (root-default-task, cmd-enter toggle) means writing plugins/keymaps.

**D3. Single `contenteditable` for the whole page, hand-rolled.** Not recommended — this is how editors become bug farms.

**Recommendation: D2 (ProseMirror/Tiptap, vanilla JS)**, given that you explicitly called out normal copy/paste reordering and want undo to just work. D1 is the choice if you'd rather fully understand every line and can live with a custom block-selection mode.

> Let's explore this more. I don't know anything about ProseMirror. Next round conversation to explore what constraints can be dropped to make it simpler.

### Resolution: D2 — raw ProseMirror (decided)

**Why:** the costs of D1 weren't in the features we listed; they were in the things nobody lists but everyone notices: ↑/↓ across wrapped lines and between bullets keeping the column, Enter/Backspace split and merge, structural undo, and mobile/Android input quirks. ProseMirror handles all of these. **Smooth cursor movement is the top priority**, and that's the main reason to pick it.

**Shape of it:**
- **Raw ProseMirror, not Tiptap.** Tiptap's task list is its own list type and can't mix tasks and notes as siblings, so we'd replace its main extensions anyway.
- **One editor per day.** Day headers sit outside the editors. No selection across days. Arrow keys cross day boundaries via a small custom handler.
- **Schema:** `day → bulletList → bullet{id, kind: note|open|done, created, updated, completed} → (paragraph, bulletList?)`. No inline marks in v1.
- **Plugins we write:** id/timestamp stamping (removes duplicate ids after a split or paste; sets `updated`/`completed` by diffing), checkbox view, keymap, whole-bullet copy/paste, and moving the caret between day editors.
- **Copy/paste unit = whole bullets.** No partial cross-bullet text selection, and no selection between days (see P2 below).
- **Bold/italic/links are deferred**, maybe permanently. Text is plain in v1. Since `text` is stored as an HTML-subset string (B2), adding marks later needs no data migration.
- **Known limitation:** undo history is per day editor. Moving a bullet between days with cut/paste creates two separate undo entries.


### Prototype scope

Moved to **prototype.md** (behavior to build, test scripts, untested risks).


## Decision E — Stack

- **Frontend:** vanilla JS/TypeScript + the editor library from D, built with Vite. No React. (Optionally a tiny reactive helper like Lit or Preact-without-JSX for the week chrome, but probably unnecessary.) PWA via a manifest + small service worker.
- **Backend:** **Hono** (a tiny Express-like JS framework) — the same code runs on Cloudflare Workers, Node on a Pi, Bun, or Deno. Put storage behind a small interface (`getWeek`, `putWeek(week, doc, baseVersion)`, `listWeeks`) with a D1 adapter and a filesystem adapter. That makes Decision A reversible: Cloudflare now, Pi later (or vice versa), with no app rewrite.
- JS end to end; no Python, no Rails.

> Ok, Great.


## Decision F — Backups

- **If A1 (Cloudflare):** nightly cron Worker exports all weeks as JSON + rendered markdown and commits them to a **private GitHub repo** (or writes to R2). The git repo doubles as your "raw text, version-controlled, grep-able" archive.
- **If A2 (Pi):** data directory is a git repo; nightly commit + push to a private GitHub remote (off-site copy, protects against SD card death).
- **If A3 (GitHub):** inherent; nothing to do.
- Optional belt-and-suspenders: an "Export everything" button in the app that downloads a zip.

> Yep, any fine. And snapshots can come over time. not a v1 thing.


## Smaller decisions (proposed defaults — override inline if you disagree)

- **Touch controls:** a small toolbar above the keyboard on mobile: indent, outdent, task toggle, move up/down. Tap the checkbox to complete.
- **Day/week boundaries:** computed in the installation's time zone (`timeZone` in journal.config.json; Pacific by default). ISO week IDs (`2026-W49`).
- **Empty days:** the current week renders headers for Monday → today only (no future days). Past weeks render all 7.
- **New bullet defaults:** Enter at root → new `open` task; Enter in a child → new `note`; cmd-Enter toggles `note` ↔ `open`; a "complete" shortcut (cmd-shift-Enter?) toggles `open` ↔ `done`.
- **Week navigation:** buttons + shortcuts (e.g. cmd-[ / cmd-] or alt-←/→), plus "jump to this week."
- **Search (later):** fetch all weeks client-side (~6 MB at your Logseq volume, less as JSON without Logseq properties) and search in memory; upgrade to SQLite FTS on the server if needed.
- **Import from Logseq:** out of scope for v1? (Doable later — journals are per-day markdown with TODO/DONE/LATER.) <No, don't do this. Don't care about logseq history.>

> 


## Open questions raised by this synthesis

1. Can you install and run Tailscale on your work laptop? (Determines whether A2 is viable at all.)

> Not sure yet. I thiiiink so but maybe.

2. A1 vs A2 vs A3 — which appeals, given the tradeoffs above?

> Answered in line I think. 

3. D1 vs D2 — is "normal" cross-bullet text selection important enough to take on ProseMirror, or is a block-selection mode acceptable?

> Future discussion.

> **Resolved:** D2 (ProseMirror). Copy/paste unit is whole bullets; no partial cross-bullet or cross-day selection. See Decision D → Resolution.

4. Your Logseq usage has 1,148 `[[wiki links]]`. Confirm that page links/backlinks are intentionally out of scope (just plain URLs)?

> I write them out of habit, but very rarely re-explore them. So I want to try living without entirely.

5. Do you want a custom domain (~$10/yr), or is a `*.workers.dev` / `*.pages.dev` / `*.ts.net` URL fine?

> Does it change the design? Happy to come back to this later. 

6. Should completed tasks also record a `completed` timestamp? (Cheap to add now, useful for later review.)

> Sure.
