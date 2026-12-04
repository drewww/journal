// Check-off effect: a little reward when you mark a task done. The box pops
// and the line-through sweeps across the text; on touch screens a ring also
// ripples out from the box.
//
// Runs only for a check-off you just made (checkbox, ✓ button, ⌘⇧Enter):
// setKinds() tags those transactions with meta 'checked'. Never on load,
// undo, changes from another device, or unchecking. "Reduce motion" turns
// it off.
//
// Every effect element lives inside the bullet's marker (contenteditable=
// false, ignored by ProseMirror), so the editor's DOM is never touched.

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = () => matchMedia('(pointer: coarse)').matches;

/** Celebrate the bullets with these ids, which `view` has just marked done. */
export function celebrate(view, ids) {
  if (reducedMotion()) return;
  for (const li of bulletElements(view, ids)) {
    const marker = li.querySelector(':scope > .marker');
    if (!marker) continue;
    pop(marker);
    strike(li, marker);
    if (touch()) fx(marker, 'fx-ring');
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

/** Where `el` is, relative to the marker (effect elements are positioned in it). */
const relTo = (marker, rect) => {
  const m = marker.getBoundingClientRect();
  return { left: rect.left - m.left, top: rect.top - m.top, width: rect.width, height: rect.height };
};

/** The box squashes, springs up and settles (CSS: .marker.fx-pop::before). */
function pop(marker) {
  marker.classList.remove('fx-pop');
  void marker.offsetWidth; // restart the animation if it's still running
  marker.classList.add('fx-pop');
  const done = (e) => {
    if (e.target !== marker) return; // an effect element's animation, bubbling up
    marker.classList.remove('fx-pop');
    marker.removeEventListener('animationend', done);
  };
  marker.addEventListener('animationend', done);
}

/** The line-through draws left to right, line by line, then the real one takes over. */
function strike(li, marker) {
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
}
