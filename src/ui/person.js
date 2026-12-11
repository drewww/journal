// A person's page (docs/thinking/people.md): every bullet that mentions them,
// with its children, newest first, under month headings. Each bullet's date
// is beside it: in the left margin on hover (a click goes to it in its
// week), or on a phone, in grey at the end of its first line. It takes the
// week page's place, like search's results view; Escape or "Back to week"
// leaves.
//
// The bullets are the journal's own, editable here: each card is a small day
// editor, and each week with cards on the page has its own save loop
// (sync/saver.js) that puts the cards back into that week by id
// (people/mentioned.js putBack). Who's on the page is decided when it opens.
// Moving bullets between days or weeks stays on the week page.
//
//   view       the element it draws into (#person-view)
//   store      for saving weeks
//   index      search/search.js createSearchIndex: every saved week
//   people     people/directory.js
//   goTo       ({ week, id }) => the bullet in its week (after the page has closed)
//   onStatus   (status) the page's save status, as the week page's
//   onClosed   () after the page has gone by itself (Escape, "Back to week"):
//              the app opens the week again

import { createDayEditor, setSelection } from '../editor/editor.js';
import { TextSelection } from 'prosemirror-state';
import { dayFromJSON, dayToJSON } from '../week/serialize.js';
import { docToTree } from '../editor/convert.js';
import { getCtx } from '../editor/commands.js';
import { createSaver } from '../sync/saver.js';
import { mentionedBullets, monthLabel, placeOf, putBack } from '../people/mentioned.js';
import { formatDayHeader, formatShortDate, mondayOf, todayDate } from '../week/dates.js';
import { el, cleanupList } from './dom.js';

const WORST = ['conflict', 'error', 'saving', 'dirty', 'saved'];

export function createPersonView({ view, store, index, people, goTo, onStatus = () => {}, onClosed = () => {}, scrollInsets }) {
  const cleanups = cleanupList();
  const { listen } = cleanups;
  let open = null; // { person, weeks: Map(id → week), cards: [card] }
  let active = null; // the card editor last focused
  let scrollBefore = 0;

  // -------------------------------------------------------------------------
  // drawing

  async function show(personId) {
    const person = people.get(personId);
    if (!person) return false;
    if (open && !(await leaveCards())) return false;
    if (view.hidden) scrollBefore = window.scrollY;
    view.hidden = false;
    document.body.classList.add('person-open');
    window.scrollTo(0, 0);
    const back = el('button', 'person-back', 'Back to week');
    back.type = 'button';
    back.title = 'Back to week (Esc)';
    back.addEventListener('click', () => close());
    const head = el('header', 'person-head');
    const detail = [person.title, person.team].filter(Boolean).join(' · ');
    head.append(back, el('h1', 'person-name', person.name));
    if (detail) head.append(el('p', 'person-detail', detail));
    const body = el('div', 'person-body');
    body.append(el('p', 'person-note', 'Loading…'));
    view.replaceChildren(head, el('div', 'person-conflicts'), body);
    open = { person, weeks: new Map(), cards: [] };
    const mine = open;

    let failed = false;
    try {
      await index.load();
    } catch {
      failed = true;
    }
    if (open !== mine) return true; // another page opened meanwhile
    const found = mentionedBullets(index.weeks(), person.id, (id) => people.get(id));
    body.replaceChildren();
    if (failed) body.append(el('p', 'person-note', 'Couldn’t load every week, so some may be missing.'));
    if (!found.length) body.append(el('p', 'person-note', `Nothing mentions ${person.name} yet.`));

    let month = null;
    for (const m of found) {
      if (m.date.slice(0, 7) !== month) {
        month = m.date.slice(0, 7);
        body.append(el('h2', 'person-month', monthLabel(month)));
      }
      body.append(card(m));
    }
    for (const w of open.weeks.values()) w.saver = saverFor(w);
    active = open.cards[0]?.view ?? null;
    return true;
  }

  /** A card: the bullet's parents (if any), and an editor with the bullet and its children. */
  function card(m) {
    let w = open.weeks.get(m.week);
    if (!w) {
      const saved = index.weeks().find((x) => x.id === m.week);
      w = { id: m.week, doc: structuredClone(saved.doc), version: saved.version, cards: [], saver: null };
      open.weeks.set(m.week, w);
    }
    const box = el('div', 'person-card');
    if (m.path.length) box.append(el('div', 'person-path', m.path.map(short).join(' › ')));
    const row = el('div', 'person-row');
    const date = el('button', 'person-date', formatShortDate(m.date, todayDate()));
    date.type = 'button';
    date.title = `${formatDayHeader(m.date)}: go to it`;
    date.addEventListener('click', () => leaveFor({ week: m.week, id: c.place.ids[0] ?? m.node.id }));
    const place = el('div', 'person-editor');
    row.append(date, place);
    box.append(row);
    const c = { week: w, place: placeOf(w.doc, m.date, m.node.id), saved: [m.node], view: null };
    c.view = createDayEditor({
      place,
      tree: dayFromJSON([m.node], getCtx()),
      nav: cardNav,
      scrollInsets,
      onChange: (v, tr) => {
        if (tr.docChanged && !tr.getMeta('remote')) w.saver?.changed();
      },
      onFocus: (v) => {
        active = v;
      },
    });
    w.cards.push(c);
    open.cards.push(c);
    return box;
  }

  // Arrow keys at a card's edge go on to the next card; nothing moves bullets between them.
  const cardNav = {
    exit(v, dir) {
      const cards = open?.cards ?? [];
      const i = cards.findIndex((c) => c.view === v);
      const next = cards[i + (dir === 'up' || dir === 'left' ? -1 : 1)];
      if (!next) return false;
      next.view.focus();
      const doc = next.view.state.doc;
      setSelection(next.view, dir === 'up' || dir === 'left' ? TextSelection.atEnd(doc) : TextSelection.atStart(doc));
      return true;
    },
    keydown: () => false,
    pointer: () => {},
    move: () => true,
  };

  // -------------------------------------------------------------------------
  // saving

  /** The week with this page's edits in it (each card put back in its place). */
  function snapshotOf(w) {
    const now = new Date().toISOString();
    for (const c of w.cards) {
      const nodes = dayToJSON(docToTree(c.view.state.doc), c.saved, now);
      ({ doc: w.doc, place: c.place } = putBack(w.doc, c.place, nodes));
      c.saved = nodes;
    }
    return w.doc;
  }

  function saverFor(w) {
    return createSaver({
      store, weekId: w.id, version: w.version,
      snapshot: () => snapshotOf(w),
      onStatus: () => onStatus(status()),
      onConflict: (theirs) => showConflict(w, theirs),
    });
  }

  function status() {
    const all = [...(open?.weeks.values() ?? [])].map((w) => w.saver?.status ?? 'saved');
    return WORST.find((s) => all.includes(s)) ?? 'saved';
  }

  function showConflict(w, theirs) {
    const bar = el('div', 'person-conflict');
    bar.append(el('span', null, `The week of ${formatDayHeader(mondayOf(w.id))} was changed on another device.`));
    const button = (label, fn) => {
      const b = el('button', null, label);
      b.type = 'button';
      b.addEventListener('click', fn);
      return b;
    };
    bar.append(
      button('Load theirs', () => {
        w.saver.takeTheirs(theirs.version);
        index.load().finally(() => show(open.person.id)); // draw the page again from what's saved now
      }),
      button('Keep mine', () => {
        w.saver.keepMine(theirs.version);
        bar.remove();
      }),
    );
    view.querySelector('.person-conflicts')?.append(bar);
  }

  /** Save every week; true if all of them are saved (else the page stays). */
  async function leaveCards() {
    const results = await Promise.all([...open.weeks.values()].map((w) => w.saver?.flush() ?? 'saved'));
    if (results.some((r) => r !== 'saved')) return false;
    for (const w of open.weeks.values()) w.saver?.dispose();
    for (const c of open.cards) c.view.destroy();
    open = null;
    active = null;
    return true;
  }

  // -------------------------------------------------------------------------
  // leaving

  /** Save and leave. `quiet`: the app is moving on itself (no onClosed). False if it can't save. */
  async function close({ quiet = false } = {}) {
    if (!open) return true;
    if (!(await leaveCards())) return false;
    view.hidden = true;
    view.replaceChildren();
    document.body.classList.remove('person-open');
    window.scrollTo(0, scrollBefore);
    onStatus('saved');
    if (!quiet) onClosed();
    return true;
  }

  async function leaveFor(match) {
    if (await close({ quiet: true })) goTo(match);
  }

  // Escape leaves, wherever focus is, unless it's for something on top: the
  // @ list, a menu or a dialog. (Before the editors see it: ProseMirror's
  // own Escape would use it up.)
  listen(document, 'keydown', (e) => {
    if (!open || e.key !== 'Escape' || e.metaKey || e.ctrlKey) return;
    if (document.querySelector('.mention-list:not([hidden]), [popover]:popover-open, dialog[open]')) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }, true);

  return {
    show,
    close,
    get isOpen() { return !!open; },
    get unsaved() { return [...(open?.weeks.values() ?? [])].some((w) => w.saver?.unsaved); },
    activeView: () => active,
    /** Leaving the app: push the saves out. */
    flush(opts) {
      for (const w of open?.weeks.values() ?? []) w.saver?.flush(opts);
    },
    destroy() {
      for (const w of open?.weeks.values() ?? []) w.saver?.dispose();
      for (const c of open?.cards ?? []) c.view.destroy();
      open = null;
      cleanups.runAll();
    },
  };
}

const short = (s) => (s.length > 40 ? `${s.slice(0, 39)}…` : s);
