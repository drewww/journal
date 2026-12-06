// ProseMirror schema for one day's outline.
//
//   doc → bullet_list → bullet+ → (paragraph, bullet_list?)
//
// A bullet's metadata lives in its attrs. `updated` is deliberately NOT an
// attr: it's computed at serialization time by diffing against the last saved
// version (see week/serialize.js), so we never touch node markup while typing.
//
// Marks: `link`, `bold` and `italic`. In the tree (tree.js) a bullet's links
// are `links: [{ from, to, href }]` and its bold / italic runs are
// `marks: [{ from, to, type }]`, offsets into its text, each present only
// when there are some.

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
        // Children hidden (see tree.js). Only meaningful with children.
        collapsed: { default: false },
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
  marks: {
    // Made by pasting a URL (editor/plugins.js). Not inclusive: typing at
    // either end of a link doesn't extend it.
    link: {
      attrs: { href: {} },
      inclusive: false,
      toDOM: (mark) => ['a', { href: mark.attrs.href, target: '_blank', rel: 'noopener noreferrer' }, 0],
      parseDOM: [{ tag: 'a[href]', getAttrs: (dom) => ({ href: dom.getAttribute('href') }) }],
    },
    // ⌘B / ⌘I (editor/commands.js toggleStyle).
    bold: {
      toDOM: () => ['strong', 0],
      parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
    },
    italic: {
      toDOM: () => ['em', 0],
      parseDOM: [{ tag: 'em' }, { tag: 'i' }],
    },
  },
});

/** The marks kept in a bullet's `marks` (links are kept apart, in `links`). */
export const STYLES = ['bold', 'italic'];

/** A pasted string that should become a link: one http(s) or mailto URL. */
export function linkHref(text) {
  const t = text.trim();
  return /^(https?:\/\/[^\s/]+|mailto:[^\s@]+@)\S*$/i.test(t) ? t : null;
}
