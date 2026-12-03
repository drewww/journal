// Browser checks for the prototype test scripts that involve the caret.
// Run: npm run test:browser   (Chromium + WebKit)
import { test, expect } from '@playwright/test';

const LONG = 'Thinking out loud: ' + 'the main thing I want is that it opens to this week and stays out of the way. '.repeat(5).trim();

/** Stored-node helper: "[ ] text" → open, "[x] text" → done. */
let n = 0;
function b(label, children = []) {
  let kind = 'note';
  let text = label;
  if (label.startsWith('[ ] ')) { kind = 'open'; text = label.slice(4); }
  if (label.startsWith('[x] ')) { kind = 'done'; text = label.slice(4); }
  const t = '2026-12-01T00:00:00.000Z';
  return { id: `e${++n}`, kind, text, created: t, updated: t, completed: kind === 'done' ? t : null, children };
}

const WEEK = {
  schemaVersion: 1,
  week: '2026-W49',
  days: {
    '2026-12-02': [
      b('[ ] The quick brown fox jumps over the lazy dog again and again'),
      b('[ ] short'),
      b('[ ] Pack my box with five dozen liquor jugs, then pack another box'),
      b(LONG),
      b('level0', [b('level1', [b('level2', [b('level3', [b('level4', [b('level5 is the last bullet of the day')])])])])]),
    ],
    '2026-12-01': [],
    '2026-11-30': [b('[ ] first of Monday'), b('second of Monday')],
  },
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript((week) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('notepad.prototype.week', JSON.stringify(week));
      sessionStorage.setItem('seeded', '1');
    }
  }, WEEK);
  await page.goto('/');
  await page.waitForFunction(() => window.notepad?.page);
});

// Native caret moves reach ProseMirror via the async selectionchange event,
// so let a couple of frames pass before reading.
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const cursor = async (page) => { await settle(page); return page.evaluate(() => window.notepad.cursor()); };
// Headless WebKit on this macOS version delivers mouse clicks at the wrong
// coordinates (even on a blank page), so there we dispatch the events on the
// element instead. Chromium uses real mouse clicks.
async function click(locator, browserName) {
  if (browserName !== 'webkit') return locator.click();
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    await locator.dispatchEvent(type, { bubbles: true, cancelable: true });
  }
}
const outline = (page, day) => page.evaluate((d) => window.notepad.outline(d), day);
const place = (page, day, prefix, offset) =>
  page.evaluate(([d, p, o]) => window.notepad.place(d, p, o), [day, prefix, offset]);

test.describe('T1 goal column', () => {
  test('↓ through a short bullet returns to the original column', async ({ page }) => {
    await place(page, 0, 'The quick', 40);
    const start = await cursor(page);
    await page.keyboard.press('ArrowDown');
    expect((await cursor(page)).text).toBe('short');
    await page.keyboard.press('ArrowDown');
    const end = await cursor(page);
    expect(end.text).toMatch(/^Pack my box/);
    expect(Math.abs(end.x - start.x)).toBeLessThan(12);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    const back = await cursor(page);
    expect(back.text).toMatch(/^The quick/);
    expect(Math.abs(back.x - start.x)).toBeLessThan(12);
  });

  test('↓ moves by visual line within a wrapped bullet', async ({ page }) => {
    await place(page, 0, 'Thinking out loud', 10);
    const start = await cursor(page);
    await page.keyboard.press('ArrowDown');
    const next = await cursor(page);
    expect(next.text).toBe(LONG); // still in the same bullet
    expect(next.offset).toBeGreaterThan(40);
    expect(Math.abs(next.x - start.x)).toBeLessThan(12);
  });
});

test.describe('T2 depth', () => {
  test('↑/↓ through nesting always lands in text', async ({ page }) => {
    await place(page, 0, 'level5', 3);
    const seen = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('ArrowUp');
      const c = await cursor(page);
      expect(c.text).toBeDefined();
      seen.push(c.text.slice(0, 6));
    }
    expect(seen.slice(0, 5)).toEqual(['level4', 'level3', 'level2', 'level1', 'level0']);
  });
});

test.describe('T3 day seams', () => {
  test('↓ off the bottom of a day continues into the next, through an empty day', async ({ page }) => {
    await place(page, 0, 'level5', 0);
    await page.keyboard.press('ArrowDown');
    let c = await cursor(page);
    expect(c.day).toBe(1);
    expect(c.focused).toBe(true);
    await page.keyboard.press('ArrowDown');
    c = await cursor(page);
    expect(c.day).toBe(2);
    expect(c.text).toBe('first of Monday');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    c = await cursor(page);
    expect(c.day).toBe(0);
    expect(c.text).toMatch(/^level5/);
  });

  test('←/→ cross day seams', async ({ page }) => {
    await place(page, 2, 'first of Monday', 0);
    await page.keyboard.press('ArrowLeft');
    expect((await cursor(page)).day).toBe(1);
    await page.keyboard.press('ArrowLeft');
    const c = await cursor(page);
    expect(c.day).toBe(0);
    expect(c.offset).toBe(c.text.length);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect((await cursor(page)).text).toBe('first of Monday');
  });

  test('→ at the end of a bullet goes to the start of the next', async ({ page }) => {
    await place(page, 0, 'short', 5);
    await page.keyboard.press('ArrowRight');
    const c = await cursor(page);
    expect(c.text).toMatch(/^Pack my box/);
    expect(c.offset).toBe(0);
  });
});

test.describe('T4/T6 editing and undo', () => {
  test('Enter mid-word splits; undo restores one bullet with the caret in place', async ({ page }) => {
    await place(page, 0, 'short', 3);
    await page.keyboard.press('Enter');
    expect(await outline(page, 0)).toContain('[ ] sho');
    expect((await cursor(page)).text).toBe('rt');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await outline(page, 0)).toContain('[ ] short');
    const c = await cursor(page);
    expect([c.text, c.offset]).toEqual(['short', 3]);
  });

  test('typing, Enter, Tab gives a note under a task', async ({ page }) => {
    await place(page, 2, 'second of Monday', 16);
    await page.keyboard.press('Enter');
    await page.keyboard.type('new task');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('a note');
    expect(await outline(page, 2)).toEqual([
      '[ ] first of Monday',
      'second of Monday',
      '[ ] new task',
      '  a note',
    ]);
    // Tab didn't move focus out of the editor
    expect((await cursor(page)).focused).toBe(true);
  });

  test('Tab ×3, Shift-Tab ×2, then undo all the way restores the tree', async ({ page }) => {
    const before = await outline(page, 0);
    await place(page, 0, 'Pack my box', 0);
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+Tab');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ControlOrMeta+z');
    expect(await outline(page, 0)).toEqual(before);
  });

  test('Cmd-Shift-↑ moves a bullet', async ({ page }) => {
    await place(page, 0, 'short', 2);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    expect((await outline(page, 0)).slice(0, 2)).toEqual([
      '[ ] short',
      '[ ] The quick brown fox jumps over the lazy dog again and again',
    ]);
    expect((await cursor(page)).offset).toBe(2);
  });
});

test.describe('T8 tasks', () => {
  test('clicking a checkbox toggles it without moving the caret', async ({ page, browserName }) => {
    await place(page, 2, 'second of Monday', 4);
    const before = await cursor(page);
    await click(page.locator('.day').nth(2).locator('li.bullet .marker').first(), browserName);
    expect((await outline(page, 2))[0]).toBe('[x] first of Monday');
    const after = await cursor(page);
    expect([after.id, after.offset, after.focused]).toEqual([before.id, before.offset, true]);
  });

  test('Cmd-Enter toggles task/note; Cmd-Shift-Enter completes', async ({ page }) => {
    await place(page, 2, 'second of Monday', 0);
    await page.keyboard.press('ControlOrMeta+Enter');
    expect((await outline(page, 2))[1]).toBe('[ ] second of Monday');
    await page.keyboard.press('ControlOrMeta+Shift+Enter');
    expect((await outline(page, 2))[1]).toBe('[x] second of Monday');
  });
});

test.describe('T9/T10 whole-bullet clipboard', () => {
  /** Fire a clipboard event on the focused editor, carrying a shared DataTransfer. */
  const clip = (page, type, text) => page.evaluate(([t, txt]) => {
    window.__dt ??= new DataTransfer();
    if (txt != null) { window.__dt = new DataTransfer(); window.__dt.setData('text/plain', txt); }
    const target = document.activeElement;
    target.dispatchEvent(new ClipboardEvent(t, { clipboardData: window.__dt, bubbles: true, cancelable: true }));
  }, [type, text ?? null]);

  test('Shift-↓ across bullets selects whole bullets; cut and paste into another day', async ({ page }) => {
    await place(page, 0, 'short', 2);
    await page.keyboard.press('Shift+ArrowDown');
    expect((await cursor(page)).block).toBe(true);
    await expect(page.locator('.block-selected')).toHaveCount(2);

    await clip(page, 'cut');
    expect((await outline(page, 0)).slice(0, 2)).toEqual([
      '[ ] The quick brown fox jumps over the lazy dog again and again',
      'Thinking out loud: ' + LONG.slice(19),
    ]);
    await place(page, 2, 'first of Monday', 15);
    await clip(page, 'paste');
    expect(await outline(page, 2)).toEqual([
      '[ ] first of Monday',
      '[ ] short',
      '[ ] Pack my box with five dozen liquor jugs, then pack another box',
      'second of Monday',
    ]);
  });

  test('pasting indented text from another app makes nested bullets', async ({ page }) => {
    await place(page, 2, 'second of Monday', 16);
    await clip(page, 'paste', 'Groceries\n\tmilk\n\teggs');
    expect(await outline(page, 2)).toEqual([
      '[ ] first of Monday',
      'second of Monday',
      '[ ] Groceries',
      '  milk',
      '  eggs',
    ]);
  });

  test('pasting a single line inserts inline', async ({ page }) => {
    await place(page, 2, 'second of Monday', 6);
    await clip(page, 'paste', 'XYZ ');
    expect((await outline(page, 2))[1]).toBe('secondXYZ  of Monday');
  });
});

test('T13 performance: 300-bullet week mounts quickly and typing stays fast', async ({ page, browserName }) => {
  page.on('dialog', (d) => d.accept());
  await page.evaluate(() => document.querySelector('#debug-toggle').click());
  const mounted = page.waitForEvent('console', (m) => m.text().includes('mounted'));
  await click(page.getByRole('button', { name: 'Load 300-bullet week' }), browserName);
  const ms = parseFloat((await mounted).text().match(/in ([\d.]+) ms/)[1]);
  const count = await page.locator('li.bullet').count();
  expect(count).toBeGreaterThan(250);
  expect(ms).toBeLessThan(500);

  await page.evaluate(() => window.notepad.place(3, 'Meeting 5', 5));
  const perKey = await page.evaluate(async () => {
    const view = window.notepad.page.activeView();
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) view.dispatch(view.state.tr.insertText('x'));
    return (performance.now() - t0) / 100;
  });
  console.log(`mount ${ms} ms for ${count} bullets; ${perKey.toFixed(2)} ms per keystroke`);
  expect(perKey).toBeLessThan(8);
});
