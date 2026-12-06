// Search (desktop only): ⌘K opens a palette that lists matching bullets as
// you type, newest first, each with its date. ↑/↓ choose one and Enter or a
// click goes to it; Enter with none chosen shows every match in the results
// view, which takes the week page's place until Escape (or "Back to week").
// Going to a match opens its week with the bullet flashing (week/page.js
// reveal). The matching itself is search/search.js.
//
//   palette    the popover element (#search)
//   view       the results view element (#search-view), in place of the week
//   index      search/search.js createSearchIndex
//   today      () => today's date
//   goTo       (match) => opens its week and reveals the bullet
//   backToWeek () => focus back in the week page (leaving the results view)

import { matchRanges } from '../search/search.js';
import { formatShortDate, formatDayHeader } from '../week/dates.js';
import { el, cleanupList } from './dom.js';

const PALETTE_ROWS = 8;
const VIEW_LIMIT = 500; // more would be slow to draw, and too many to read

export function createSearch({ palette, view, index, today, goTo, backToWeek }) {
  const cleanups = cleanupList();
  const { listen } = cleanups;
  let query = '';
  let returnTo = null; // focus before the palette opened

  // -------------------------------------------------------------------------
  // the palette

  const input = searchInput('search-palette-list');
  const list = el('ul', 'search-list');
  list.id = 'search-palette-list';
  list.setAttribute('role', 'listbox');
  const foot = el('p', 'search-foot');
  palette.replaceChildren(input, list, foot);

  let shown = []; // matches in the palette
  let chosen = -1; // index into `shown`, -1 = none
  let status = ''; // 'loading' | 'error' | ''

  const isOpen = () => palette.matches(':popover-open');

  function renderPalette() {
    const all = index.search(query);
    shown = all.slice(0, PALETTE_ROWS);
    chosen = Math.min(chosen, shown.length - 1);
    list.replaceChildren(...shown.map((m, i) => {
      const li = el('li', 'search-row');
      li.id = `search-row-${i}`;
      li.setAttribute('role', 'option');
      li.dataset.index = i;
      li.append(marker(m), hitText(m, query, 'search-text'), el('span', 'search-date', formatShortDate(m.date, today())));
      return li;
    }));
    showChosen();
    foot.textContent = !query.trim() ? 'Search every week'
      : status === 'loading' && !index.loaded ? 'Loading weeks…'
      : !all.length ? (status === 'error' ? 'No matches (couldn’t load every week)' : 'No matches')
      : `↵ all ${all.length} ${all.length === 1 ? 'match' : 'matches'}${status === 'error' ? ' (couldn’t load every week)' : ''}`;
  }

  function showChosen() {
    for (const li of list.children) li.toggleAttribute('data-chosen', Number(li.dataset.index) === chosen);
    if (chosen >= 0) {
      input.setAttribute('aria-activedescendant', `search-row-${chosen}`);
      list.children[chosen].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  listen(input, 'input', () => {
    query = input.value;
    chosen = -1;
    renderPalette();
  });

  listen(palette, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(); // Safari doesn't always close popovers on Escape
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!shown.length) return;
      const n = shown.length;
      chosen = e.key === 'ArrowDown' ? (chosen + 1) % n : (chosen <= 0 ? n : chosen) - 1;
      showChosen();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (chosen >= 0) choose(shown[chosen]);
      else if (query.trim()) showView();
    }
  });

  // Choose on mousedown, so the input never loses focus in between.
  listen(list, 'mousedown', (e) => {
    const li = e.target.closest('.search-row');
    if (!li) return;
    e.preventDefault();
    choose(shown[Number(li.dataset.index)]);
  });
  listen(list, 'mousemove', (e) => {
    const li = e.target.closest('.search-row');
    if (!li || Number(li.dataset.index) === chosen) return;
    chosen = Number(li.dataset.index);
    showChosen();
  });

  listen(palette, 'beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    returnTo = document.activeElement !== document.body ? document.activeElement : null;
  });
  listen(palette, 'toggle', (e) => {
    if (e.newState === 'open') return;
    const back = returnTo;
    returnTo = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  });

  function open() {
    if (isViewOpen()) {
      viewInput.focus();
      viewInput.select();
      return;
    }
    if (isOpen()) return;
    palette.showPopover();
    input.value = query; // the last search, selected: type over it, or ↵ to see it again
    input.focus();
    input.select();
    chosen = -1;
    load();
  }

  function close() { if (isOpen()) palette.hidePopover(); }

  /** Bring the index up to date, redrawing whatever's showing as it lands. */
  function load() {
    status = 'loading';
    redraw();
    index.load().then(() => { status = ''; }, () => { status = 'error'; }).then(redraw);
  }

  function redraw() {
    if (isOpen()) renderPalette();
    if (isViewOpen()) renderView();
  }

  function choose(match) {
    if (!match) return;
    returnTo = null; // going to the match puts the caret there
    close();
    hideView({ focus: false });
    goTo(match);
  }

  // -------------------------------------------------------------------------
  // the results view

  const viewInput = searchInput('search-results');
  const back = el('button', 'search-back', 'Back to week');
  back.type = 'button';
  back.title = 'Back to week (Esc)';
  const head = el('div', 'search-view-head');
  head.append(viewInput, back);
  const count = el('p', 'search-count');
  count.setAttribute('aria-live', 'polite');
  const results = el('div', 'search-results');
  results.id = 'search-results';
  view.replaceChildren(head, count, results);

  let hits = []; // the result buttons, in order
  let viewChosen = -1;
  let scrollBefore = 0; // the week page's scroll position, put back on leaving

  const isViewOpen = () => !view.hidden;

  function showView() {
    returnTo = null;
    close();
    if (!isViewOpen()) scrollBefore = window.scrollY;
    view.hidden = false;
    document.body.classList.add('searching');
    window.scrollTo(0, 0);
    viewInput.value = query;
    viewInput.focus();
    renderView();
    if (status !== 'loading') load(); // (already loading if it came from the palette)
  }

  function hideView({ focus = true } = {}) {
    if (!isViewOpen()) return;
    view.hidden = true;
    document.body.classList.remove('searching');
    window.scrollTo(0, scrollBefore);
    if (focus) backToWeek();
  }

  function renderView() {
    const all = index.search(query);
    const matches = all.slice(0, VIEW_LIMIT);
    count.textContent = !query.trim() ? 'Type to search every week'
      : status === 'loading' && !index.loaded ? 'Loading weeks…'
      : `${all.length} ${all.length === 1 ? 'match' : 'matches'}${all.length > VIEW_LIMIT ? `, the newest ${VIEW_LIMIT} shown` : ''}`
        + (status === 'error' ? ' (couldn’t load every week)' : '');
    const frag = document.createDocumentFragment();
    hits = [];
    let date = null;
    let ul = null;
    for (const m of matches) {
      if (m.date !== date) {
        date = m.date;
        const sameYear = date.slice(0, 4) === today().slice(0, 4);
        frag.append(el('h2', 'search-day', formatDayHeader(date) + (sameYear ? '' : `, ${date.slice(0, 4)}`)));
        ul = el('ul', 'search-hits');
        frag.append(ul);
      }
      const b = el('button', 'search-hit');
      b.type = 'button';
      b.tabIndex = -1;
      b.dataset.index = hits.length;
      if (m.path.length) b.append(el('span', 'search-path', m.path.map(ellipsize).join(' › ')));
      const line = el('span', 'search-line');
      line.append(marker(m), hitText(m, query, 'search-text'));
      b.append(line);
      const li = el('li');
      li.append(b);
      ul.append(li);
      hits.push({ match: m, button: b });
    }
    results.replaceChildren(frag);
    viewChosen = -1;
  }

  function chooseInView(i, { scroll = true } = {}) {
    hits[viewChosen]?.button.removeAttribute('data-chosen');
    viewChosen = i;
    const b = hits[i]?.button;
    if (!b) return;
    b.toggleAttribute('data-chosen', true);
    if (scroll) b.scrollIntoView({ block: 'nearest' });
  }

  listen(viewInput, 'input', () => {
    query = viewInput.value;
    renderView();
  });
  listen(view, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      hideView();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return;
      e.preventDefault();
      const n = hits.length;
      chooseInView(e.key === 'ArrowDown' ? Math.min(viewChosen + 1, n - 1) : Math.max(viewChosen - 1, 0));
    } else if (e.key === 'Enter' && e.target === viewInput) {
      e.preventDefault();
      if (viewChosen >= 0) choose(hits[viewChosen].match);
    }
  });
  listen(results, 'click', (e) => {
    const b = e.target.closest('.search-hit');
    if (b) choose(hits[Number(b.dataset.index)].match);
  });
  listen(back, 'click', () => hideView());

  return {
    open,
    /** Leave the results view (e.g. another week was opened). */
    hideView: () => hideView({ focus: false }),
    destroy() {
      close();
      hideView({ focus: false });
      cleanups.runAll();
    },
  };
}

function searchInput(controls) {
  const input = el('input', 'search-input');
  input.type = 'search';
  input.placeholder = 'Search every week';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Search');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', controls);
  input.setAttribute('aria-expanded', 'true');
  return input;
}

/** A bullet's dot or checkbox, small. */
function marker(m) {
  const s = el('span', 'search-marker');
  s.dataset.kind = m.kind;
  return s;
}

/** The bullet's text with the query's words marked. */
function hitText(m, query, cls) {
  const span = el('span', cls);
  if (m.kind === 'done') span.dataset.done = '';
  let at = 0;
  for (const [from, to] of matchRanges(m.text, query)) {
    if (from > at) span.append(m.text.slice(at, from));
    span.append(el('mark', null, m.text.slice(from, to)));
    at = to;
  }
  if (at < m.text.length) span.append(m.text.slice(at));
  if (!m.text) span.append(el('span', 'search-empty', '(blank)'));
  return span;
}

const ellipsize = (s) => (s.length > 40 ? `${s.slice(0, 39)}…` : s);
