// ProseMirror schema for one day's outline.
//
//   doc → bullet_list → bullet+ → (paragraph, bullet_list?)
//
// A bullet's metadata lives in its attrs. `updated` is deliberately NOT an
// attr: it's computed at serialization time by diffing against the last saved
// version (see week/serialize.js), so we never touch node markup while typing.

import { Schema } from 'prosemirror-model';

export const KINDS = ['note', 'open', 'done'];

export const schema = new Schema({
  nodes: {
    doc: { content: 'bullet_list' },

    bullet_list: {
      content: 'bullet+',
      toDOM: () => ['ul', { class: 'bullets' }, 0],
      parseDOM: [{ tag: 'ul' }],
    },

    bullet: {
      content: 'paragraph bullet_list?',
      defining: true,
      attrs: {
        id: { default: null },
        kind: { default: 'note' },
        created: { default: null },
        completed: { default: null },
      },
      toDOM: (node) => ['li', { class: 'bullet', 'data-kind': node.attrs.kind }, 0],
      parseDOM: [
        {
          tag: 'li',
          getAttrs: (dom) => ({ kind: KINDS.includes(dom.dataset.kind) ? dom.dataset.kind : 'note' }),
        },
      ],
    },

    paragraph: {
      content: 'text*',
      toDOM: () => ['p', 0],
      parseDOM: [{ tag: 'p' }],
    },

    text: {},
  },
  marks: {},
});
