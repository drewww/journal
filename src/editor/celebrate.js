// Check-off effects: a little reward when you mark a task done.
//
// Runs only for a check-off you just made (checkbox, ✓ button, ⌘⇧Enter):
// setKinds() tags those transactions with meta 'checked'. Never on load,
// undo, changes from another device, or unchecking. "Reduce motion" turns
// off everything visual.
//
// Trying them out: each check-off uses the next effect in EFFECTS, and a
// small label shows which one it was.
//
// Every effect element lives inside the bullet's marker (contenteditable=
// false, ignored by ProseMirror), so the editor's DOM is never touched.

import { log } from '../debuglog.js';

export const EFFECTS = ['pop', 'ripple', 'strike', 'glow', 'sparks', 'haptic'];
let next = 0;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Celebrate the bullets with these ids, which `view` has just marked done. */
export function celebrate(view, ids) {
  const name = EFFECTS[next];
  next = (next + 1) % EFFECTS.length;
  log('celebrate', name, ids);
  if (name === 'haptic') haptic(view);
  if (reducedMotion()) return;
  for (const li of bulletElements(view, ids)) {
    const marker = li.querySelector(':scope > .marker');
    if (!marker) continue;
    marker.dataset.fx = name;
    if (name !== 'haptic') EFFECT_FNS[name](li, marker);
    label(marker, `${EFFECTS.indexOf(name) + 1}·${name}`);
    setTimeout(() => { if (marker.dataset.fx === name) delete marker.dataset.fx; }, 600);
  }
}

function bulletElements(view, ids) {
  const out = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === 'bullet' && ids.includes(node.attrs.id)) {
      const dom = view.nodeDOM(pos);
      if (dom) out.push(dom);
    }
    return true;
  });
  return out;
}

/** Add a temporary effect element to the marker; removed when its animation ends. */
function fx(marker, className, style = {}) {
  const el = document.createElement('span');
  el.className = `fx ${className}`;
  Object.assign(el.style, style);
  el.addEventListener('animationend', () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 1500); // in case animationend never fires
  marker.append(el);
  return el;
}

function label(marker, text) {
  fx(marker, 'fx-label').textContent = text;
}

/** Where `el` is, relative to the marker (effect elements are positioned in it). */
const relTo = (marker, rect) => {
  const m = marker.getBoundingClientRect();
  return { left: rect.left - m.left, top: rect.top - m.top, width: rect.width, height: rect.height };
};

const EFFECT_FNS = {
  // 2. Pop: the box squashes, then springs up and settles (CSS on [data-fx=pop]).
  pop: (li, marker) => {
    marker.classList.remove('fx-pop');
    void marker.offsetWidth; // restart the animation if it's still running
    marker.classList.add('fx-pop');
    const done = (e) => {
      if (e.target !== marker) return; // an effect element's animation, bubbling up
      marker.classList.remove('fx-pop');
      marker.removeEventListener('animationend', done);
    };
    marker.addEventListener('animationend', done);
  },

  // 4. Ripple: a ring spreads out from the box and fades.
  ripple: (li, marker) => fx(marker, 'fx-ring'),

  // 5. Strike sweep: the line-through draws left to right, line by line.
  strike: (li, marker) => {
    const p = li.querySelector(':scope > .body > p');
    if (!p) return;
    const range = document.createRange();
    range.selectNodeContents(p);
    const lines = [...range.getClientRects()].filter((r) => r.width > 1);
    if (!lines.length) return;
    const total = lines.reduce((sum, r) => sum + r.width, 0);
    const duration = 260; // ms for the whole sweep, however long the text
    let start = 0;
    li.classList.add('fx-striking'); // hide the real line-through meanwhile
    for (const r of lines) {
      const pos = relTo(marker, r);
      const ms = (duration * r.width) / total;
      fx(marker, 'fx-strike', {
        left: `${pos.left}px`,
        top: `${pos.top + pos.height * 0.55}px`,
        width: `${pos.width}px`,
        animationDuration: `${ms}ms`,
        animationDelay: `${start}ms`,
      });
      start += ms;
    }
    setTimeout(() => li.classList.remove('fx-striking'), duration + 20);
  },

  // 7. Row glow: the row's line(s) flash a soft green that fades.
  glow: (li, marker) => {
    const p = li.querySelector(':scope > .body > p');
    if (!p) return;
    const m = marker.getBoundingClientRect();
    const r = p.getBoundingClientRect();
    li.classList.add('fx-glowing');
    fx(marker, 'fx-glow', {
      left: '-4px',
      top: `${r.top - m.top - 1}px`,
      width: `${r.right - m.left + 8}px`,
      height: `${r.height + 2}px`,
    }).addEventListener('animationend', () => li.classList.remove('fx-glowing'));
  },

  // 8. Sparks: a small burst of dots out of the box.
  sparks: (li, marker) => {
    const n = 8;
    const colors = ['#2f9e63', '#3b6fd8', '#e0a526', '#2f9e63'];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = 20 + Math.random() * 10;
      fx(marker, 'fx-spark', {
        '--dx': `${Math.cos(angle) * dist}px`,
        '--dy': `${Math.sin(angle) * dist}px`,
        background: colors[i % colors.length],
      });
    }
  },
};

// 9. Haptic tick. Android: the vibration API. iPhone: Safari has none, but
// toggling an <input type="checkbox" switch> through its label gives a
// system haptic (iOS 18+). It must happen inside the tap's own event
// handler, which it does: the toggle runs synchronously from touchend.
let hapticLabel = null;
function haptic(view) {
  if (navigator.vibrate) {
    navigator.vibrate(12);
    return;
  }
  if (!hapticLabel) {
    hapticLabel = document.createElement('label');
    hapticLabel.className = 'fx-haptic';
    hapticLabel.setAttribute('aria-hidden', 'true');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    hapticLabel.append(input);
    document.body.append(hapticLabel);
  }
  // Safari focuses the switch when its label is clicked; give focus straight
  // back so the caret stays put (and the iPhone keyboard stays up).
  const hadFocus = view.hasFocus();
  hapticLabel.click();
  if (hadFocus && !view.hasFocus()) view.focus();
}
