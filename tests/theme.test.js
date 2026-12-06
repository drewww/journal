// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { themeAt, nextChange, followTimeOfDay, savedChoice, THEMES, STORAGE_KEY } from '../src/ui/theme.js';

function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

const at = (h, m = 0) => new Date(2026, 11, 6, h, m);

describe('themeAt', () => {
  it('day from 7:00, dusk from 18:00, night from 21:00', () => {
    expect(themeAt(at(6, 59))).toBe('night');
    expect(themeAt(at(7))).toBe('day');
    expect(themeAt(at(12))).toBe('day');
    expect(themeAt(at(17, 59))).toBe('day');
    expect(themeAt(at(18))).toBe('dusk');
    expect(themeAt(at(20, 59))).toBe('dusk');
    expect(themeAt(at(21))).toBe('night');
    expect(themeAt(at(0))).toBe('night');
  });
});

describe('nextChange', () => {
  it('the next start, rolling over midnight', () => {
    expect(nextChange(at(12))).toEqual(at(18));
    expect(nextChange(at(18))).toEqual(at(21));
    expect(nextChange(at(22))).toEqual(new Date(2026, 11, 7, 7));
    expect(nextChange(at(3))).toEqual(at(7));
  });
});

describe('index.html', () => {
  // Its inline script picks the first scheme before the app loads: same hours.
  const html = readFileSync('index.html', 'utf8') // run from the repo root;
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const run = (date, search = '', saved = {}) => {
    const root = { dataset: {} };
    const RealDate = Date;
    const FakeDate = function () { return new RealDate(date); };
    new Function('Date', 'document', 'location', 'localStorage', script)(
      FakeDate, { documentElement: root }, { search }, memoryStorage(saved));
    return root.dataset.theme;
  };
  it('agrees with themeAt at every quarter hour', () => {
    for (let q = 0; q < 96; q++) {
      const d = at(Math.floor(q / 4), (q % 4) * 15);
      expect(run(d), d.toString()).toBe(themeAt(d));
    }
  });
  it('?theme= pins one', () => {
    for (const t of THEMES) expect(run(at(12), `?theme=${t}`)).toBe(t);
    expect(run(at(12), '?theme=bogus')).toBe('day');
  });
  it('a saved choice wins over the clock; ?theme= over both', () => {
    expect(run(at(12), '', { [STORAGE_KEY]: 'night' })).toBe('night');
    expect(run(at(12), '?theme=dusk', { [STORAGE_KEY]: 'night' })).toBe('dusk');
    expect(run(at(12), '', { [STORAGE_KEY]: 'bogus' })).toBe('day');
  });
});

describe('followTimeOfDay', () => {
  let follow;
  afterEach(() => { follow?.stop(); delete document.documentElement.dataset.theme; });

  it('sets data-theme for the time, or the pinned one', () => {
    follow = followTimeOfDay({ now: () => at(19), storage: memoryStorage() });
    expect(document.documentElement.dataset.theme).toBe('dusk');
    follow.stop();
    follow = followTimeOfDay({ now: () => at(19), pinned: 'day', storage: memoryStorage() });
    expect(document.documentElement.dataset.theme).toBe('day');
  });
  it('re-checks when the app comes back into view', () => {
    let t = at(12);
    follow = followTimeOfDay({ now: () => t, storage: memoryStorage() });
    expect(follow.theme).toBe('day');
    t = at(22);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(follow.theme).toBe('night');
  });

  it('a chosen scheme holds whatever the time, is saved, and Auto goes back to the clock', () => {
    let t = at(12);
    const storage = memoryStorage();
    follow = followTimeOfDay({ now: () => t, storage });
    expect(follow.choice).toBe('auto');
    follow.choose('night');
    expect(follow.theme).toBe('night');
    expect(savedChoice(storage)).toBe('night');
    t = at(19);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(follow.theme).toBe('night');
    follow.choose('auto');
    expect(follow.theme).toBe('dusk');
    expect(storage.getItem(STORAGE_KEY)).toBe(null);
  });
  it('starts from the saved choice', () => {
    follow = followTimeOfDay({ now: () => at(12), storage: memoryStorage({ [STORAGE_KEY]: 'dusk' }) });
    expect(follow.choice).toBe('dusk');
    expect(follow.theme).toBe('dusk');
  });
});
