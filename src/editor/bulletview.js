// How a bullet is drawn:
//
//   <li class="bullet" data-kind="open" data-parent="true" data-collapsed="false">
//     <span class="disclosure" contenteditable="false"></span>   ← fold arrow (with children)
//     <span class="marker" contenteditable="false"></span>       ← dot or checkbox
//     <div class="body"> <p>text</p> <ul>…children…</ul> </div>
//   </li>
//
// The arrow and marker sit outside the text flow (absolutely positioned) so
// the browser's caret movement never stops on them. Clicking a checkbox
// toggles done, and the arrow folds the children away, without moving focus
// or the caret.

import { setKinds, toggleCollapsedById } from './commands.js';
import { toggledDoneKind } from './tree.js';

// Time of the last touch on any checkbox or arrow (shared, so a ghost click
// on a neighboring one is caught too).
let lastTouch = -Infinity;

/**
 * Call fn on a click or a tap of `el`, without moving focus or the caret.
 *
 * Mouse: cancel mousedown so focus and caret stay put; act on click.
 * Clicks shortly after any touch are ignored: on iOS those are "ghost"
 * clicks synthesized from taps we've already handled (see below), and they
 * can land on a *different* control than the one just tapped.
 *
 * Touch: iOS never fires `click` if touchstart is cancelled, and if it isn't,
 * the click also moves the caret. So a touch that ends where it started is a
 * tap: act, and cancel the touchend so iOS doesn't follow up with focus/caret
 * changes. A touch that moved is a scroll and is left alone.
 */
function onTap(el, fn) {
  el.addEventListener('mousedown', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    e.preventDefault();
    if (performance.now() - lastTouch < 800) return;
    fn();
  });
  let start = null;
  el.addEventListener('touchstart', (e) => {
    lastTouch = performance.now();
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    lastTouch = performance.now();
    const t = e.changedTouches[0];
    const tap = start && Math.hypot(t.clientX - start.x, t.clientY - start.y) < 10;
    start = null;
    if (!tap) return;
    if (e.cancelable) e.preventDefault();
    fn();
  }, { passive: false });
}

export class BulletView {
  constructor(node, view, getPos) {
    this.node = node;
    this.dom = document.createElement('li');
    this.dom.className = 'bullet';

    // The disclosure arrow, shown on bullets with children: folds them away.
    this.disclosure = document.createElement('span');
    this.disclosure.className = 'disclosure';
    this.disclosure.contentEditable = 'false';
    onTap(this.disclosure, () => toggleCollapsedById(this.node.attrs.id)(view.state, view.dispatch));

    this.marker = document.createElement('span');
    this.marker.className = 'marker';
    this.marker.contentEditable = 'false';
    onTap(this.marker, () => {
      const { id, kind } = this.node.attrs;
      if (kind === 'note') return;
      setKinds(toggledDoneKind, [id])(view.state, view.dispatch);
    });

    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'body';
    this.dom.append(this.disclosure, this.marker, this.contentDOM);
    this.render();
  }

  render() {
    const parent = this.node.childCount > 1;
    this.dom.dataset.kind = this.node.attrs.kind;
    this.dom.dataset.parent = parent;
    this.dom.dataset.collapsed = parent && this.node.attrs.collapsed;
  }

  update(node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  stopEvent(event) {
    return this.marker.contains(event.target) || this.disclosure.contains(event.target);
  }

  ignoreMutation(mutation) {
    return this.marker.contains(mutation.target)
      || this.disclosure.contains(mutation.target)
      || (mutation.type === 'attributes' && mutation.target === this.dom);
  }
}
