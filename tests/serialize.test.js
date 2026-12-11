import { describe, it, expect } from 'vitest';
import { dayToJSON, dayFromJSON, escapeText, unescapeText, htmlToText, htmlToMarkdown } from '../src/week/serialize.js';
import { linkHref } from '../src/editor/schema.js';
import { docToTree, treeToDoc } from '../src/editor/convert.js';
import { forestToText, textToForest } from '../src/week/plaintext.js';
import { testCtx, outline, show, trim } from './helpers.js';

describe('text escaping', () => {
  it('round-trips characters that matter in HTML', () => {
    const s = 'a < b && c > d <b>not bold</b> &amp;';
    expect(unescapeText(escapeText(s))).toBe(s);
    expect(escapeText('<b>')).toBe('&lt;b&gt;');
  });
});

describe('doc ↔ tree', () => {
  it('round-trips through a ProseMirror document', () => {
    const t = outline(`
      [ ] a
        b
          [x] c
      d`);
    expect(docToTree(treeToDoc(t))).toEqual(t);
  });
});

describe('day JSON', () => {
  it('round-trips tree → JSON → tree', () => {
    const t = outline(`
      [ ] a:x < y & z
        b`);
    const json = dayToJSON(t, [], 'NOW');
    expect(json[0].text).toBe('x &lt; y &amp; z');
    expect(dayFromJSON(json, testCtx())).toEqual(t);
  });

  it('keeps updated for unchanged bullets and stamps changed ones', () => {
    const t = outline('a\nb');
    const v1 = dayToJSON(t, [], 'T1');
    t[1].text = 'changed';
    const v2 = dayToJSON(t, v1, 'T2');
    expect(v2[0].updated).toBe('T1');
    expect(v2[1].updated).toBe('T2');
  });

  it('stamps updated when only the kind changes', () => {
    const t = outline('[ ] a');
    const v1 = dayToJSON(t, [], 'T1');
    t[0].kind = 'done';
    expect(dayToJSON(t, v1, 'T2')[0].updated).toBe('T2');
  });

  it('stores a day that is just one blank bullet as empty, and loads it back as one', () => {
    expect(dayToJSON(outline('e:'), [], 'T')).toEqual([]);
    const tree = dayFromJSON([], testCtx());
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ text: '', kind: 'open' });
  });
});

describe('plain text clipboard format', () => {
  it('round-trips our own format', () => {
    const t = outline(`
      [ ] a
        b
          [x] c
      d`);
    const text = forestToText(t);
    expect(text).toBe('- [ ] a\n  - b\n    - [x] c\n- d');
    const back = textToForest(text, testCtx());
    expect(show(back.map(stripIds))).toBe(show(t.map(stripIds)));
  });

  it('parses loose indented text from other apps (tabs, 4 spaces, bullets)', () => {
    const forest = textToForest('Groceries\n\t• milk\n\t• eggs\n        * free range\nCall mom', testCtx());
    expect(show(forest)).toBe(trim(`
      [ ] x1:Groceries
        x2:milk
        x3:eggs
          x4:free range
      [ ] x5:Call mom`));
  });

  it("doesn't let a line skip nesting levels", () => {
    const forest = textToForest('a\n        deep', testCtx());
    expect(forest[0].children[0].text).toBe('deep');
  });
});

function stripIds(b) {
  return { ...b, id: b.text, created: 'c', completed: b.kind === 'done' ? 'd' : null, children: b.children.map(stripIds) };
}

describe('links', () => {
  const linked = () => {
    const t = outline('a:see the docs & more\nb');
    t[0].links = [{ from: 8, to: 12, href: 'https://example.com/?q="x"&y=1' }];
    return t;
  };

  it('store as <a href> and load back', () => {
    const t = linked();
    const json = dayToJSON(t, [], 'NOW');
    expect(json[0].text).toBe('see the <a href="https://example.com/?q=&quot;x&quot;&amp;y=1">docs</a> &amp; more');
    expect(json[1].text).toBe('b');
    expect(dayFromJSON(json, testCtx())).toEqual(t);
  });

  it('round-trip through a ProseMirror document', () => {
    const t = linked();
    expect(docToTree(treeToDoc(t))).toEqual(t);
  });

  it('stamp updated when only a link changes', () => {
    const t = outline('a:docs');
    const v1 = dayToJSON(t, [], 'T1');
    t[0].links = [{ from: 0, to: 4, href: 'https://x.test' }];
    expect(dayToJSON(t, v1, 'T2')[0].updated).toBe('T2');
  });

  it('drop other tags and empty links on load', () => {
    expect(htmlToText('<span>x</span> <a href="u"></a><a href="v" title="t">y</a><br>')).toEqual({
      text: 'x y',
      links: [{ from: 2, to: 3, href: 'v' }],
      mentions: [],
      marks: [],
    });
  });

  it('export to Markdown as [text](href)', () => {
    expect(htmlToMarkdown('see <a href="https://x.test/a">the docs</a> &amp; more')).toBe(
      'see [the docs](https://x.test/a) & more');
  });

  it('only whole http(s) / mailto URLs become links when pasted', () => {
    expect(linkHref(' https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1');
    expect(linkHref('mailto:me@example.com')).toBe('mailto:me@example.com');
    expect(linkHref('see https://example.com')).toBe(null);
    expect(linkHref('https://')).toBe(null);
    expect(linkHref('javascript:alert(1)')).toBe(null);
  });
});

describe('bold and italic', () => {
  const M = (from, to, type) => ({ from, to, type });
  const styled = () => {
    // "see the docs now": "the docs" bold, "docs now" italic, "docs" a link.
    const t = outline('a:see the docs now\nb');
    t[0].marks = [M(4, 12, 'bold'), M(8, 16, 'italic')];
    t[0].links = [{ from: 8, to: 12, href: 'https://x.test' }];
    return t;
  };

  it('store as <strong> / <em> (inside links), and load back', () => {
    const t = styled();
    const json = dayToJSON(t, [], 'NOW');
    expect(json[0].text).toBe('see <strong>the </strong><a href="https://x.test"><strong><em>docs</em></strong></a><em> now</em>');
    expect(dayFromJSON(json, testCtx())).toEqual(t);
  });

  it('round-trip through a ProseMirror document', () => {
    const t = styled();
    expect(docToTree(treeToDoc(t))).toEqual(t);
  });

  it('text with only links stores exactly as before', () => {
    const t = outline('a:see the docs');
    t[0].links = [{ from: 4, to: 7, href: 'u' }, { from: 8, to: 12, href: 'v' }];
    expect(dayToJSON(t, [], 'NOW')[0].text).toBe('see <a href="u">the</a> <a href="v">docs</a>');
  });

  it('stamp updated when only bold / italic changes', () => {
    const t = outline('a:docs');
    const v1 = dayToJSON(t, [], 'T1');
    t[0].marks = [M(0, 4, 'italic')];
    expect(dayToJSON(t, v1, 'T2')[0].updated).toBe('T2');
  });

  it('load <b> / <i> too, and merge runs that touch', () => {
    expect(htmlToText('<b>a</b><strong>b</strong> <i class="x">c</i>')).toEqual({
      text: 'ab c', links: [], mentions: [], marks: [M(0, 2, 'bold'), M(3, 4, 'italic')],
    });
  });

  it('export to Markdown as **bold** and _italic_', () => {
    expect(htmlToMarkdown('a <strong>b <em>c</em></strong> <a href="u"><em>d</em></a>')).toBe('a **b _c_** [_d_](u)');
  });
});

describe('mentions', () => {
  const P = (from, to, person) => ({ from, to, person });
  const mentioning = () => {
    // "Meet with Ella and Sam": Ella (bold too) and Sam are mentions.
    const t = outline('a:Meet with Ella and Sam\nb');
    t[0].mentions = [P(10, 14, 'p_ella000001'), P(19, 22, 'p_sam0000001')];
    t[0].marks = [{ from: 5, to: 14, type: 'bold' }];
    return t;
  };

  it('store as <span data-person> (inside bold runs split around them), and load back', () => {
    const t = mentioning();
    const json = dayToJSON(t, [], 'NOW');
    expect(json[0].text).toBe('Meet <strong>with </strong><span data-person="p_ella000001"><strong>Ella</strong></span> and <span data-person="p_sam0000001">Sam</span>');
    expect(dayFromJSON(json, testCtx())).toEqual(t);
  });

  it('round-trip through a ProseMirror document', () => {
    const t = mentioning();
    expect(docToTree(treeToDoc(t))).toEqual(t);
  });

  it('an older copy of the app (which knows no mentions) keeps the name as text', () => {
    // What it does with any unknown tag: drop the tag, keep the text.
    expect(htmlToText('see <span data-person="p_x">Ella</span>, <span class="y">z</span>')).toMatchObject({ text: 'see Ella, z' });
  });

  it('export to Markdown as @Name', () => {
    expect(htmlToMarkdown('with <span data-person="p_ella000001">Ella</span> &amp; <strong><span data-person="p_s">Sam</span></strong>'))
      .toBe('with @Ella & @**Sam**');
  });

  it('stamp updated when only a mention changes', () => {
    const t = outline('a:Ella');
    const v1 = dayToJSON(t, [], 'T1');
    t[0].mentions = [P(0, 4, 'p_ella000001')];
    expect(dayToJSON(t, v1, 'T2')[0].updated).toBe('T2');
  });
});
