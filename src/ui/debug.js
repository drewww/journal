// Debug panel: live week JSON, selection info, convention toggles, fixtures.

import { undoDepth, redoDepth } from 'prosemirror-history';
import { cursorInfo } from '../editor/convert.js';
import { isBlockSelection, blockRoots } from '../editor/blockselect.js';
import { settings } from '../editor/settings.js';

export function createDebugPanel({ onReset, onPerf, getJSON }) {
  const panel = document.createElement('aside');
  panel.className = 'debug';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="debug-row">
      <strong>Debug</strong>
      <button type="button" data-act="close">Close</button>
    </div>
    <fieldset>
      <legend>Conventions</legend>
      <label>Enter at end of a parent
        <select data-setting="enterOnParent">
          <option value="firstChild">new first child</option>
          <option value="sibling">new sibling after subtree</option>
        </select>
      </label>
      <label>Shift-Tab (outdent)
        <select data-setting="outdentMode">
          <option value="siblingsBecomeChildren">following siblings become children</option>
          <option value="logical">following siblings stay put</option>
        </select>
      </label>
    </fieldset>
    <div class="debug-row">
      <button type="button" data-act="reset">Reset to fixture</button>
      <button type="button" data-act="perf">Load 300-bullet week</button>
      <button type="button" data-act="copy">Copy JSON</button>
    </div>
    <pre class="debug-sel"></pre>
    <pre class="debug-json"></pre>
  `;
  for (const select of panel.querySelectorAll('select[data-setting]')) {
    select.value = settings[select.dataset.setting];
    select.addEventListener('change', () => {
      settings[select.dataset.setting] = select.value;
    });
  }
  const sel = panel.querySelector('.debug-sel');
  const json = panel.querySelector('.debug-json');
  panel.addEventListener('click', (e) => {
    const act = e.target.dataset?.act;
    if (act === 'close') panel.hidden = true;
    if (act === 'reset' && confirm('Replace everything with the fixture data?')) onReset();
    if (act === 'perf' && confirm('Replace everything with a synthetic 300-bullet week?')) onPerf();
    if (act === 'copy') navigator.clipboard.writeText(JSON.stringify(getJSON(), null, 2));
  });

  return {
    el: panel,
    toggle() {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) this.showJSON(getJSON());
    },
    showJSON(week) {
      if (!panel.hidden) json.textContent = JSON.stringify(week, null, 2);
    },
    showSelection(info) {
      if (panel.hidden || !info) return;
      const { state } = info.view;
      const s = state.selection;
      const cur = cursorInfo(state);
      const block = isBlockSelection(s);
      sel.textContent = [
        `day        ${info.date}`,
        `selection  ${s.constructor.name.replace('Selection', '').toLowerCase()}${block ? ' (whole bullets)' : ''}  ${s.anchor}→${s.head}`,
        `bullet     ${cur?.id ?? '-'}  offset ${cur?.offset ?? '-'}  kind ${cur?.node.attrs.kind ?? '-'}`,
        block ? `selected   ${blockRoots(state).map((r) => r.id).join(', ')}` : null,
        `undo/redo  ${undoDepth(state)} / ${redoDepth(state)}`,
      ].filter(Boolean).join('\n');
    },
  };
}
