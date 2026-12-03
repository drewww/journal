// How a bullet is drawn:
//
//   <li class="bullet" data-kind="open">
//     <span class="marker" contenteditable="false"></span>   ← dot or checkbox
//     <div class="body"> <p>text</p> <ul>…children…</ul> </div>
//   </li>
//
// The marker sits outside the text flow (absolutely positioned) so the
// browser's caret movement never stops on it. Clicking a checkbox toggles
// done without moving focus or the caret.

import { setKinds } from './commands.js';
import { toggledDoneKind } from './tree.js';
import { log } from '../debuglog.js';

// Time of the last touch on any checkbox (shared, so a ghost click on a
// neighboring checkbox is caught too).
let lastTouch = -Infinity;

export class BulletView {
  constructor(node, view, getPos) {
    this.node = node;
    this.dom = document.createElement('li');
    this.dom.className = 'bullet';

    this.marker = document.createElement('span');
    this.marker.className = 'marker';
    this.marker.contentEditable = 'false';
    const toggle = (via) => {
      const { id, kind } = this.node.attrs;
      log('toggle', via, id, kind, '→', toggledDoneKind(kind));
      if (kind === 'note') return;
      setKinds(toggledDoneKind, [id])(view.state, view.dispatch);
    };

    // Mouse: cancel mousedown so focus and caret stay put; toggle on click.
    // Clicks shortly after any touch are ignored: on iOS those are "ghost"
    // clicks synthesized from taps we've already handled (see below), and
    // they can land on a *different* checkbox than the one just tapped.
    this.marker.addEventListener('mousedown', (e) => e.preventDefault());
    this.marker.addEventListener('click', (e) => {
      e.preventDefault();
      if (performance.now() - lastTouch < 800) {
        log('ignored ghost click', this.node.attrs.id);
        return;
      }
      toggle('click');
    });

    // Touch: iOS never fires `click` if touchstart is cancelled, and if it
    // isn't, the click also moves the caret. So we treat a touch that ends
    // where it started as a tap: toggle, and cancel the touchend so iOS
    // doesn't follow up with focus/caret changes. A touch that moved is a
    // scroll and is left alone.
    let start = null;
    this.marker.addEventListener('touchstart', (e) => {
      lastTouch = performance.now();
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY };
    }, { passive: true });
    this.marker.addEventListener('touchend', (e) => {
      lastTouch = performance.now();
      const t = e.changedTouches[0];
      const tap = start && Math.hypot(t.clientX - start.x, t.clientY - start.y) < 10;
      start = null;
      if (!tap) return;
      if (e.cancelable) e.preventDefault();
      toggle(e.cancelable ? 'tap' : 'tap (uncancelable)');
    }, { passive: false });

    this.contentDOM = document.createElement('div');
    this.contentDOM.className = 'body';
    this.dom.append(this.marker, this.contentDOM);
    this.render();
  }

  render() {
    this.dom.dataset.kind = this.node.attrs.kind;
  }

  update(node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  stopEvent(event) {
    return this.marker.contains(event.target);
  }

  ignoreMutation(mutation) {
    return this.marker.contains(mutation.target)
      || (mutation.type === 'attributes' && mutation.target === this.dom);
  }
}
