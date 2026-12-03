// Prototype entry point. Data lives in localStorage so a real journaling
// session (T16) survives reloads; there's no server yet.

import './styles.css';
import { createWeekPage } from './week/page.js';
import { createToolbar } from './ui/toolbar.js';
import { createDebugPanel } from './ui/debug.js';
import { fitToVisualViewport } from './ui/viewport.js';
import { fixtureWeek, perfWeek } from './fixtures.js';
import { cursorInfo, docToTree, posForCursor } from './editor/convert.js';
import { isBlockSelection } from './editor/blockselect.js';
import { flatten } from './editor/tree.js';
import { TextSelection } from 'prosemirror-state';

const KEY = 'notepad.prototype.week';

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.days) return saved;
  } catch { /* fall through */ }
  return fixtureWeek();
}

let week = load();
let page = null;

const root = document.getElementById('week');
const debug = createDebugPanel({
  getJSON: () => page.snapshot(),
  onReset: () => mount(fixtureWeek()),
  onPerf: () => mount(perfWeek()),
});
document.body.append(debug.el);

function mount(data) {
  page?.destroy();
  week = data;
  localStorage.setItem(KEY, JSON.stringify(week));
  const t0 = performance.now();
  page = createWeekPage(root, week, {
    onChange: (json) => {
      week = json;
      localStorage.setItem(KEY, JSON.stringify(json));
      debug.showJSON(json);
    },
    onSelect: (info) => debug.showSelection(info),
  });
  console.log(`[notepad] mounted ${page.days.length} days in ${(performance.now() - t0).toFixed(1)} ms`);
  debug.showJSON(page.snapshot());
  // On touch devices, wait for a tap (iOS won't show the keyboard otherwise).
  if (!matchMedia('(pointer: coarse)').matches) page.focusToday();
}

mount(week);

document.getElementById('debug-toggle').addEventListener('click', () => debug.toggle());

fitToVisualViewport(document.querySelector('.app'));

// Toolbar in the top bar on touch devices (or ?toolbar to force it on desktop).
const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('toolbar');
if (touch) {
  document.body.classList.add('has-toolbar');
  const toolbar = createToolbar({
    getView: () => page.activeView(),
    addToday: () => page.addToToday(),
  });
  document.querySelector('.topbar').insertBefore(toolbar, document.getElementById('debug-toggle'));
}

// Hooks for the console and the browser tests (e2e/).
window.notepad = {
  get page() { return page; },
  /** Where the caret is: { day, id, offset, text, kind, block, x }. */
  cursor() {
    const view = page.activeView();
    const cur = cursorInfo(view.state);
    const { head } = view.state.selection;
    return {
      day: page.days.findIndex((d) => d.view === view),
      id: cur?.id,
      offset: cur?.offset,
      text: cur?.node.firstChild.textContent,
      kind: cur?.node.attrs.kind,
      block: isBlockSelection(view.state.selection),
      focused: view.hasFocus(),
      x: view.coordsAtPos(head).left,
    };
  },
  /** Outline of a day as "  text" lines with "[ ]"/"[x]" for tasks. */
  outline(day) {
    return flatten(docToTree(page.days[day].view.state.doc)).map(({ node, depth }) =>
      '  '.repeat(depth) + (node.kind === 'open' ? '[ ] ' : node.kind === 'done' ? '[x] ' : '') + node.text);
  },
  /** Put the caret in the bullet whose text starts with `prefix`. */
  place(day, prefix, offset = 0) {
    const view = page.days[day].view;
    const { node } = flatten(docToTree(view.state.doc)).find((f) => f.node.text.startsWith(prefix));
    view.focus();
    view.dispatch(view.state.tr.setSelection(
      TextSelection.create(view.state.doc, posForCursor(view.state.doc, { id: node.id, offset }))));
  },
};
