// Mentioning people (docs/thinking/people.md): type @ and a few letters, pick
// from the list, and the person's short name goes in as a mention (the
// `mention` mark in schema.js). With nobody matching, the last row makes a
// new person.
//
// The list opens when @ is typed at the start of a bullet or after a space
// (so an email address doesn't open it). ↑/↓ choose, Enter or Tab pick,
// Escape closes it and leaves the @. A click or tap picks too. It stays open
// across spaces (for "@Zed Ortiz", a new person) up to three words; with
// nobody matching, punctuation or a double space closes it, so a sentence
// typed after an @ doesn't turn into a person.
//
// Clicking or tapping a mention of someone known opens their page.
//
// Where the people come from is set once by the app (setPeopleSource):
//   { loaded, get(id), match(query), add(name), shortName(person), open(id) }
// Without it (as in most unit tests) @ is just a character.

import { Plugin, PluginKey, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { schema } from './schema.js';

let people = null;
/** The app's people (people/directory.js, with its ranking). */
export function setPeopleSource(source) {
  people = source;
}

export const mentionKey = new PluginKey('mentions');

// What's typed since an @ that starts a word: up to 40 characters, no
// second @. ($2 is the query.)
const TYPED = /(^|[\s(])@([^@]{0,40})$/;

/** The @ before the caret and what follows it: { from, to, query }, or null. */
function typedQuery(state) {
  const { empty, $head } = state.selection;
  if (!empty || $head.parent.type !== schema.nodes.paragraph) return null;
  const before = $head.parent.textBetween(0, $head.parentOffset, null, '￼');
  const m = before.match(TYPED);
  if (!m) return null;
  return { from: $head.pos - m[2].length - 1, to: $head.pos, query: m[2] };
}

const CLOSED = { active: false };

/**
 * Could this still be someone's name? Up to three words of letters (and
 * ' ’ . -), single spaces: "zed", "Zed Ortiz ", "mary-kate o'neil".
 */
const nameSoFar = (query) => /^[\p{L}'’.-]+( [\p{L}'’.-]+){0,2} ?$/u.test(query) && !/[.]\s?$/.test(query);

/** The rows for a query: matching people, then "New person" if nobody has exactly that name. */
export function listFor(query) {
  if (!people) return [];
  const q = query.trim();
  const found = people.match(q);
  const exact = found.some((p) => [p.name, people.shortName(p)].some((n) => n.toLowerCase() === q.toLowerCase()));
  return q && !exact ? [...found, { newName: q }] : found;
}

/** Put the chosen person (or a new one) in place of the @ and what was typed. */
function choose(view, item) {
  const st = mentionKey.getState(view.state);
  if (!st.active) return;
  const person = item.newName ? people.add(item.newName) : item;
  const text = people.shortName(person);
  const tr = view.state.tr.replaceWith(st.from, st.to, schema.text(text, [schema.marks.mention.create({ person: person.id })]));
  const end = st.from + text.length;
  tr.insertText(' ', end); // plain: the mention mark doesn't extend
  tr.setSelection(TextSelection.create(tr.doc, end + 1)).setMeta(mentionKey, { close: true }).scrollIntoView();
  view.dispatch(tr);
}

const close = (view) => view.dispatch(view.state.tr.setMeta(mentionKey, { close: true }));

export const mentionPlugin = new Plugin({
  key: mentionKey,

  state: {
    init: () => CLOSED,
    apply(tr, prev, _old, state) {
      const meta = tr.getMeta(mentionKey);
      const typed = people && typedQuery(state);
      if (meta?.close) return { active: false, dismissed: typed?.from ?? null };
      if (!typed) return CLOSED;
      if (prev.active && prev.from === typed.from) {
        if (/\s/.test(typed.query) && !people.match(typed.query.trim()).length && !nameSoFar(typed.query)) {
          return { active: false, dismissed: typed.from };
        }
        const index = meta?.index ?? (typed.query === prev.query ? prev.index : 0);
        return { active: true, ...typed, index };
      }
      // Opens when the @ is typed (not when the caret comes back to an old one).
      if (!prev.active && tr.docChanged && typed.query === '' && prev.dismissed !== typed.from) {
        return { active: true, ...typed, index: 0 };
      }
      return prev.dismissed === typed.from ? prev : CLOSED;
    },
  },

  props: {
    handleKeyDown(view, event) {
      const st = mentionKey.getState(view.state);
      if (!st.active || event.metaKey || event.ctrlKey || event.altKey) return false;
      const items = listFor(st.query);
      const move = (index) => view.dispatch(view.state.tr.setMeta(mentionKey, { index }));
      switch (event.key) {
        case 'Escape':
          close(view);
          return true;
        case 'ArrowDown':
          if (items.length) move((st.index + 1) % items.length);
          return items.length > 0;
        case 'ArrowUp':
          if (items.length) move((st.index - 1 + items.length) % items.length);
          return items.length > 0;
        case 'Enter':
        case 'Tab':
          if (!items.length) return false;
          choose(view, items[Math.min(st.index, items.length - 1)]);
          return true;
        default:
          return false;
      }
    },

    // Hovering a mention shows the person's full name. Mentions of people
    // this app doesn't know (once the list has loaded) look like plain text.
    // (Decorations, not DOM changes: ProseMirror would undo those.)
    decorations(state) {
      if (!people) return null;
      const decos = [];
      state.doc.descendants((node, pos) => {
        const mark = node.isText && schema.marks.mention.isInSet(node.marks);
        if (!mark) return;
        const person = people.get(mark.attrs.person);
        if (person) decos.push(Decoration.inline(pos, pos + node.nodeSize, { title: person.name }));
        else if (people.loaded) decos.push(Decoration.inline(pos, pos + node.nodeSize, { class: 'mention-unknown' }));
      });
      return decos.length ? DecorationSet.create(state.doc, decos) : null;
    },

    handleDOMEvents: {
      blur(view) {
        if (mentionKey.getState(view.state).active) close(view);
        return false;
      },
      // A press on a mention doesn't place the caret; the click that follows
      // opens the person's page (as a link opens). Its text is still reached
      // with the arrow keys.
      mousedown(view, event) {
        if (!knownMentionAt(event)) return false;
        event.preventDefault();
        return true;
      },
      click(view, event) {
        const id = knownMentionAt(event);
        if (!id) return false;
        event.preventDefault();
        people.open?.(id);
        return true;
      },
    },
  },

  view: (view) => new MentionList(view),
});

/** The person id of a known mention the event is on, or null. */
function knownMentionAt(event) {
  const id = event.target.closest?.('[data-person]')?.dataset.person;
  return id && people?.get(id) ? id : null;
}

/** The list under (or above) the @, drawn over the page. */
class MentionList {
  constructor(view) {
    this.view = view;
    this.el = document.createElement('ul');
    this.el.className = 'mention-list';
    this.el.setAttribute('role', 'listbox');
    this.el.hidden = true;
    // Picking mustn't take focus from the editor (or close the keyboard).
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
    this.el.addEventListener('click', (e) => this.pick(e));
    this.el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.el.addEventListener('touchend', (e) => {
      e.preventDefault();
      this.pick(e);
    }, { passive: false });
    document.body.append(this.el);
    this.items = [];
  }

  pick(event) {
    const row = event.target.closest?.('[data-index]');
    if (row) choose(this.view, this.items[Number(row.dataset.index)]);
  }

  update(view) {
    const st = mentionKey.getState(view.state);
    if (!st.active || !view.hasFocus()) {
      this.el.hidden = true;
      return;
    }
    this.items = listFor(st.query);
    if (!this.items.length) {
      this.el.hidden = true;
      return;
    }
    const index = Math.min(st.index, this.items.length - 1);
    this.el.replaceChildren(...this.items.map((item, i) => {
      const li = document.createElement('li');
      li.className = item.newName ? 'mention-row mention-new' : 'mention-row';
      li.dataset.index = i;
      li.setAttribute('role', 'option');
      li.toggleAttribute('data-chosen', i === index);
      const name = document.createElement('span');
      name.className = 'mention-name';
      name.textContent = item.newName ? `New person: ${item.newName}` : item.name;
      li.append(name);
      const detail = item.newName ? '' : [item.title, item.team].filter(Boolean).join(' · ');
      if (detail) {
        const d = document.createElement('span');
        d.className = 'mention-detail';
        d.textContent = detail;
        li.append(d);
      }
      return li;
    }));
    this.el.hidden = false;
    this.place(view, st.from);
  }

  /** Under the @, or above it if there's no room below (a phone's keyboard). */
  place(view, pos) {
    const at = view.coordsAtPos(pos);
    const vv = window.visualViewport;
    const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const { height, width } = this.el.getBoundingClientRect();
    const below = at.bottom + 4;
    const top = below + height > bottom && at.top - height - 4 > 0 ? at.top - height - 4 : below;
    const left = Math.max(4, Math.min(at.left - 8, window.innerWidth - width - 4));
    this.el.style.top = `${top}px`;
    this.el.style.left = `${left}px`;
  }

  destroy() {
    this.el.remove();
  }
}

/** For the app: redraw mentions (known / unknown) after the people list changes. */
export function refreshMentions(view) {
  view.dispatch(view.state.tr.setMeta(mentionKey, { refresh: true }));
}
