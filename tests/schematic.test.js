import { describe, it, expect } from 'vitest';
import { schematic, textLength } from '../src/week/schematic.js';

const node = (kind, text, children = []) => ({ id: text, kind, text, created: '', updated: '', completed: null, children });
const TODAY = '2026-12-02'; // Wednesday of 2026-W49

describe('schematic', () => {
  it('this week: today back to Monday, newest first, a line per bullet, indented', () => {
    const doc = { schemaVersion: 1, week: '2026-W49', days: {
      '2026-12-02': [node('open', 'short', [node('note', 'child')]), node('done', 'x'.repeat(100))],
    } };
    const days = schematic('2026-W49', doc, TODAY);
    expect(days.map((d) => d.date)).toEqual(['2026-12-02', '2026-12-01', '2026-11-30']);
    expect(days[0].lines).toEqual([
      { depth: 0, kind: 'open', width: 0.11 },
      { depth: 1, kind: 'note', width: 0.11 },
      { depth: 0, kind: 'done', width: 1 },  // 100 chars: three lines
      { depth: 0, kind: null, width: 1 },
      { depth: 0, kind: null, width: 0.27 },
    ]);
    expect(days[1].lines).toEqual([]);
  });

  it('a past week shows all seven days, with the weekend marked; no doc is just the days', () => {
    const days = schematic('2026-W48', null, TODAY);
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.weekend)).toEqual([true, true, false, false, false, false, false]); // Sun, Sat first
  });

  it('a very long bullet stops at four lines; an empty one is still a stub', () => {
    const doc = { schemaVersion: 1, week: '2026-W48', days: { '2026-11-23': [node('note', 'y'.repeat(1000)), node('note', '')] } };
    const lines = schematic('2026-W48', doc, TODAY).at(-1).lines;
    expect(lines).toHaveLength(5);
    expect(lines[4].width).toBe(0.08);
  });

  it('leaves out a collapsed bullet\'s children, as the page does', () => {
    const doc = { schemaVersion: 1, week: '2026-W49', days: {
      '2026-12-02': [{ ...node('open', 'folded', [node('note', 'hidden', [node('note', 'deeper')])]), collapsed: true }, node('note', 'after')],
    } };
    expect(schematic('2026-W49', doc, TODAY)[0].lines.map((l) => l.depth)).toEqual([0, 0]);
  });

  it('counts text, not markup', () => {
    expect(textLength('<a href="https://example.com/long/path">link</a> &amp; more')).toBe(11);
  });
});
