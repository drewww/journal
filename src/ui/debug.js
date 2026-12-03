// Debug panel: live week JSON, selection info, convention toggles, fixtures.

import { undoDepth, redoDepth } from 'prosemirror-history';
import { cursorInfo } from '../editor/convert.js';
import { isBlockSelection, blockRoots } from '../editor/blockselect.js';
import { settings } from '../editor/settings.js';
import { onLog } from '../debuglog.js';

export function createDebugPanel({ onReset, onPerf, getJSON }) {
  const panel = document.createElement('aside');
  panel.className = 'debug';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="debug-row">
      <strong>Debug</strong> <code class="debug-build"></code>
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
    <details open><summary>Event log</summary><pre class="debug-log"></pre></details>
    <details><summary>Viewport</summary><pre class="debug-vp"></pre></details>
    <details open><summary>Week JSON</summary><pre class="debug-json"></pre></details>
  `;
  for (const select of panel.querySelectorAll('select[data-setting]')) {
    select.value = settings[select.dataset.setting];
    select.addEventListener('change', () => {
      settings[select.dataset.setting] = select.value;
    });
  }
  panel.querySelector('.debug-build').textContent = typeof __BUILD__ === 'undefined' ? 'dev' : __BUILD__;
  const logEl = panel.querySelector('.debug-log');
  onLog((entries) => { logEl.textContent = entries.slice().reverse().join('\n') || '(empty)'; });

  // Viewport numbers: what iOS reports as the keyboard opens/closes.
  const vpEl = panel.querySelector('.debug-vp');
  const vp = () => {
    const vv = window.visualViewport;
    vpEl.textContent = [
      `inner      ${innerWidth}×${innerHeight}  scrollY ${Math.round(scrollY)}`,
      vv ? `visual     ${Math.round(vv.width)}×${Math.round(vv.height)}  offsetTop ${Math.round(vv.offsetTop)}  scale ${vv.scale.toFixed(2)}` : 'visual     (none)',
      `doc        ${document.documentElement.scrollHeight}px tall`,
      `topbar     y=${Math.round(document.querySelector('.topbar').getBoundingClientRect().top)}`,
      `touch      ${matchMedia('(pointer: coarse)').matches}  standalone ${matchMedia('(display-mode: standalone)').matches}`,
      `ua         ${navigator.userAgent}`,
    ].join('\n');
  };
  window.visualViewport?.addEventListener('resize', vp);
  window.visualViewport?.addEventListener('scroll', vp);
  window.addEventListener('scroll', vp, { passive: true });
  vp();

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
