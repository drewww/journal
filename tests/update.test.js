import { describe, it, expect } from 'vitest';
import { mainScript } from '../src/ui/update.js';

describe('mainScript', () => {
  it("finds Vite's entry script in built HTML", () => {
    const html = `<head><link rel="modulepreload" crossorigin href="/assets/vendor-1.js">
      <script type="module" crossorigin src="/assets/index-DQXYjdxj.js"></script></head>`;
    expect(mainScript(html)).toBe('/assets/index-DQXYjdxj.js');
  });
  it('accepts either attribute order', () => {
    expect(mainScript('<script src="/assets/index-a.js" type="module"></script>')).toBe('/assets/index-a.js');
  });
  it('null when there is none (an error page, say)', () => {
    expect(mainScript('<html><body>502</body></html>')).toBe(null);
  });
});
