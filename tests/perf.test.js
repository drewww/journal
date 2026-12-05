import { describe, it, expect } from 'vitest';
import { describeStartup } from '../src/perf.js';

describe('startup timing line', () => {
  it('lists where the time went', () => {
    expect(describeStartup({ total: 820, page: 300, scripts: 60, week: 380, server: 120, drawing: 40 }))
      .toBe('Opened in 820 ms: page 300 · scripts 60 · week 380 (server 120) · drawing 40');
  });
  it('leaves out what it couldn’t measure', () => {
    expect(describeStartup({ total: 500, page: 10, scripts: 40, week: 400, server: null, drawing: null }))
      .toBe('Opened in 500 ms: page 10 · scripts 40 · week 400');
    expect(describeStartup({ total: null })).toBe('');
  });
});
