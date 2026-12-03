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

export class BulletView {
  constructor(node, view, getPos) {
    this.node = node;
    this.dom = document.createElement('li');
    this.dom.className = 'bullet';

    this.marker = document.createElement('span');
    this.marker.className = 'marker';
    this.marker.contentEditable = 'false';
    // Keep focus and caret where they are.
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
      this.marker.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    }
    this.marker.addEventListener('click', (e) => {
      e.preventDefault();
      if (this.node.attrs.kind === 'note') return;
      setKinds(toggledDoneKind, [this.node.attrs.id])(view.state, view.dispatch);
    });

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
