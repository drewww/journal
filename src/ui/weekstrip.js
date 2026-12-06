// The week strip: the calendar on phones (docs/calendar.md, "Phone: the
// week strip"). Tap the dates at the top and the page shrinks into a card
// in a row of week cards; swipe through them (the browser's own momentum
// scrolling, snapping to a card) and tap one to open it.
//
// Cards are schematic miniatures of each week (week/schematic.js), loaded
// as they come into view.
//
//   store     for listWeeks(): which weeks were saved (only those are loaded)
//   state     () => ({ today, weekId, isOpenable(id) })
//   getDoc    (weekId) => the week's doc (or null), or a promise of it; the
//             open week comes straight from the page
//   navigate  (weekId) => opens the week

import { calendarRows, relativeWeek, weeksBetween } from '../week/calendar.js';
import { schematic } from '../week/schematic.js';
import { weekIdOf, formatWeekRange } from '../week/dates.js';

const LOADING_AT_ONCE = 3;

export function createWeekStrip({ store, state, getDoc, navigate }) {
  const root = el('div', 'weekstrip');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Weeks');
  const readout = el('p', 'ws-readout');
  readout.setAttribute('aria-live', 'polite');
  const closeButton = el('button', 'ws-close', '✕');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close');
  const head = el('div', 'ws-head');
  head.append(readout, closeButton);
  const months = el('div', 'ws-months');
  const cards = el('div', 'ws-cards');
  const track = el('div', 'ws-track');
  track.append(months, cards);
  const scroller = el('div', 'ws-scroll');
  scroller.append(track);
  root.append(head, scroller);
  document.body.append(root);

  let saved = null;           // Set of saved week ids, once listed
  let docs = new Map();       // weekId → doc, for this opening
  let visible = new Set();    // cards in or near view
  let queue = [];
  let loading = 0;
  let centered = null;
  let observer = null;
  let animating = false;
  const cleanups = [];
  const listen = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };
  const cardFor = (id) => cards.querySelector(`[data-week="${id}"]`);

  // -------------------------------------------------------------------------
  // drawing

  function render() {
    const { today, weekId, isOpenable } = state();
    const current = weekIdOf(today);
    const rows = calendarRows({ today });
    months.replaceChildren(...rows.map((row, i) => {
      const seg = el('div', 'ws-month');
      seg.style.setProperty('--n', row.weeks.length);
      if (Number(row.month.slice(5)) % 2) seg.dataset.odd = '';
      const withYear = i === 0 || row.month.endsWith('-01');
      seg.append(el('span', null, withYear ? `${row.label} ${row.year}` : row.label));
      return seg;
    }));
    cards.replaceChildren(...rows.flatMap((row) => row.weeks).map((t) => {
      const card = el('button', 'ws-card');
      card.type = 'button';
      card.dataset.week = t.id;
      card.setAttribute('aria-label', `${formatWeekRange(t.id)}, ${relativeWeek(weeksBetween(current, t.id))}`);
      if (t.id === current) card.dataset.this = '';
      if (t.id === weekId) card.dataset.open = '';
      if (!isOpenable(t.id)) card.setAttribute('aria-disabled', 'true');
      card.append(el('span', 'ws-date', shortDate(t.monday)), el('div', 'ws-page'));
      drawPage(card, docs.get(t.id) ?? null);
      return card;
    }));
  }

  function drawPage(card, doc) {
    const id = card.dataset.week;
    const { today } = state();
    const page = card.querySelector('.ws-page');
    page.replaceChildren(...schematic(id, doc, today).map((day) => {
      const d = el('div', 'ws-day');
      if (day.weekend) d.dataset.weekend = '';
      if (day.date === today) d.dataset.today = '';
      d.append(el('div', 'ws-dh'));
      for (const line of day.lines) {
        const l = el('div', 'ws-l');
        l.style.setProperty('--d', line.depth);
        l.style.setProperty('--w', line.width);
        if (line.kind) l.dataset.kind = line.kind;
        d.append(l);
      }
      return d;
    }));
    if (doc) card.dataset.loaded = '';
  }

  // -------------------------------------------------------------------------
  // loading the weeks near the view

  function want(id) {
    if (docs.has(id) || queue.includes(id)) return;
    if (id !== state().weekId && !saved?.has(id)) return; // never saved: nothing to draw
    queue.push(id);
    pump();
  }

  function pump() {
    while (loading < LOADING_AT_ONCE && queue.length) {
      const id = queue.shift();
      if (!visible.has(id) || docs.has(id)) continue;
      loading++;
      const mine = docs;
      Promise.resolve(getDoc(id)).then((doc) => {
        if (mine !== docs) return; // closed and reopened meanwhile
        docs.set(id, doc ?? null);
        const card = cardFor(id);
        if (card) drawPage(card, doc ?? null);
      }).catch(() => {}).finally(() => {
        loading--;
        pump();
      });
    }
  }

  async function loadSaved() {
    try {
      saved = new Set((await store.listWeeks()).map((w) => w.id));
    } catch {
      saved = new Set(); // offline: cards stay as bare days
    }
    visible.forEach(want);
  }

  // -------------------------------------------------------------------------
  // which card is in the middle

  function centerCard() {
    const first = cards.firstElementChild;
    const second = first?.nextElementSibling;
    if (!second) return first;
    const step = second.offsetLeft - first.offsetLeft;
    const mid = scroller.scrollLeft + scroller.clientWidth / 2;
    const i = Math.round((mid - (first.offsetLeft + first.offsetWidth / 2)) / step);
    return cards.children[Math.max(0, Math.min(cards.children.length - 1, i))];
  }

  let frame = 0;
  function onScroll() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const card = centerCard();
      if (!card || card === centered) return;
      centered?.removeAttribute('data-center');
      card.dataset.center = '';
      centered = card;
      const id = card.dataset.week;
      readout.textContent = `${formatWeekRange(id)} · ${relativeWeek(weeksBetween(weekIdOf(state().today), id))}`;
    });
  }
  listen(scroller, 'scroll', onScroll, { passive: true });

  function scrollToCard(card) {
    scroller.scrollLeft = card.offsetLeft + card.offsetWidth / 2 - scroller.clientWidth / 2;
  }

  // -------------------------------------------------------------------------
  // the page shrinking into its card, and growing back out

  /** 'in': from the whole screen down to the card. 'out': back up. */
  function zoom(card, dir) {
    const page = card.querySelector('.ws-page');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !page.animate) return Promise.resolve();
    const r = page.getBoundingClientRect();
    const ghost = page.cloneNode(true);
    ghost.classList.add('ws-ghost');
    ghost.style.visibility = ''; // the card may be mid-zoom, and hidden
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    document.body.append(ghost);
    const dx = innerWidth / 2 - (r.left + r.width / 2);
    const dy = innerHeight / 2 - (r.top + r.height / 2);
    const full = { transform: `translate(${dx}px, ${dy}px) scale(${innerWidth / r.width}, ${innerHeight / r.height})`, borderRadius: '0' };
    const small = { transform: 'none' };
    const frames = dir === 'in' ? [full, small] : [small, full];
    page.style.visibility = 'hidden';
    const opts = { duration: 280, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards' };
    root.animate([{ opacity: 0 }, { opacity: 1 }], { ...opts, direction: dir === 'in' ? 'normal' : 'reverse' });
    return ghost.animate(frames, opts).finished.catch(() => {}).then(() => {
      ghost.remove();
      page.style.visibility = '';
    });
  }

  // -------------------------------------------------------------------------
  // opening, choosing, closing

  function open() {
    if (!root.hidden || animating) return;
    docs = new Map();
    visible = new Set();
    queue = [];
    centered = null;
    // The open week is drawn from the page right away, so it's what shrinks.
    const here = getDoc(state().weekId);
    if (here && typeof here.then !== 'function') docs.set(state().weekId, here);
    render();
    root.hidden = false;
    document.documentElement.classList.add('ws-open');
    const card = cardFor(state().weekId) ?? cardFor(weekIdOf(state().today));
    scrollToCard(card);
    onScroll();
    observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = e.target.dataset.week;
        if (e.isIntersecting) {
          visible.add(id);
          want(id);
        } else visible.delete(id);
      }
    }, { root: scroller, rootMargin: '0px 100%' });
    for (const c of cards.children) observer.observe(c);
    loadSaved();
    zoom(card, 'in'); // taps still count while it plays
  }

  function hide() {
    root.hidden = true;
    document.documentElement.classList.remove('ws-open');
    observer?.disconnect();
    observer = null;
    queue = [];
  }

  async function choose(card) {
    if (animating || card.getAttribute('aria-disabled') === 'true') return;
    const id = card.dataset.week;
    animating = true;
    await zoom(card, 'out');
    animating = false;
    hide();
    if (id !== state().weekId) navigate(id);
  }

  function close() {
    if (root.hidden || animating) return;
    const card = cardFor(state().weekId);
    if (!card) return hide();
    scrollToCard(card);
    choose(card);
  }

  listen(cards, 'click', (e) => {
    const card = e.target.closest('.ws-card');
    if (card) choose(card);
  });
  listen(closeButton, 'click', close);
  listen(document, 'keydown', (e) => {
    if (e.key === 'Escape' && !root.hidden) close();
  });

  return {
    open,
    close,
    get isOpen() { return !root.hidden; },
    destroy() {
      hide();
      cancelAnimationFrame(frame);
      cleanups.forEach((fn) => fn());
      root.remove();
    },
  };
}

function shortDate(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
