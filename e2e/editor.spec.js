// Browser checks for the prototype test scripts that involve the caret.
// Run: npm run test:browser   (Chromium + WebKit)
import { test, expect } from '@playwright/test';

import { LONG, seed, cursor, outline, place, click, b } from './fixture.js';

test.beforeEach(({ page }) => seed(page));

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

  test('Mod-Backspace deletes the bullet under the caret, children and all', async ({ page }) => {
    const before = await outline(page, 0);
    await place(page, 0, 'level0', 3);
    await page.keyboard.press('ControlOrMeta+Backspace');
    expect(await outline(page, 0)).toEqual(before.filter((l) => !l.includes('level')));
    await page.keyboard.press('ControlOrMeta+z');
    expect(await outline(page, 0)).toEqual(before);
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

test('clicking a day header starts a task at the top of that day', async ({ page, browserName }) => {
  await click(page.locator('.day-header').nth(2), browserName);
  await page.keyboard.type('jot');
  expect(await outline(page, 2)).toEqual(['[ ] jot', '[ ] first of Monday', 'second of Monday']);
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

test('T13 performance: 300-bullet week mounts quickly and typing stays fast', async ({ page }) => {
  // Three busy days of 50 tasks, each with a note: 300 bullets.
  const busy = (day) => Array.from({ length: 50 }, (_, i) =>
    b(`[ ] Meeting ${i} on ${day}: follow up with the team about the plan`, [b(`notes for meeting ${i}`)]));
  const week = { schemaVersion: 1, week: '2026-W49', days: {} };
  for (const day of ['2026-12-02', '2026-12-01', '2026-11-30']) week.days[day] = busy(day);
  const mounted = page.waitForEvent('console', (m) => m.text().includes('mounted'));
  await seed(page, { weeks: { '2026-W49': week } });
  const ms = parseFloat((await mounted).text().match(/in ([\d.]+) ms/)[1]);
  const count = await page.locator('li.bullet').count();
  expect(count).toBe(300);
  expect(ms).toBeLessThan(500);

  await page.evaluate(() => window.journal.place(1, 'Meeting 5', 5));
  const perKey = await page.evaluate(async () => {
    const view = window.journal.page.activeView();
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) view.dispatch(view.state.tr.insertText('x'));
    return (performance.now() - t0) / 100;
  });
  console.log(`mount ${ms} ms for ${count} bullets; ${perKey.toFixed(2)} ms per keystroke`);
  expect(perKey).toBeLessThan(8);
});

test.describe('check-off effect', () => {
  const bullet = (page, i = 0) => page.locator('.day').first().locator('li.bullet').nth(i);
  const marker = (page, i = 0) => bullet(page, i).locator('> .marker');
  /** Did bullet i just get the effect? (pop on the box, strike sweep on the text) */
  const celebrated = (page, i = 0) => page.evaluate((n) => {
    const li = document.querySelector('.day').querySelectorAll('li.bullet')[n];
    return {
      pop: li.querySelector(':scope > .marker').classList.contains('fx-pop'),
      strike: li.querySelectorAll(':scope > .marker > .fx-strike').length > 0,
    };
  }, i);
  const none = { pop: false, strike: false };
  const both = { pop: true, strike: true };
  const settleFx = (page) => expect(page.locator('.fx, .fx-pop, .fx-striking')).toHaveCount(0);

  test('checking a box pops it and sweeps the strike across; no ripple on desktop', async ({ page, browserName }) => {
    await click(marker(page), browserName);
    expect(await celebrated(page)).toEqual(both);
    await expect(bullet(page)).toHaveClass(/fx-striking/);
    expect(await page.locator('.fx-ring').count()).toBe(0);
    await settleFx(page); // all cleaned up, leaving the real line-through
    expect((await outline(page, 0))[0]).toMatch(/^\[x\]/);
  });

  test('unchecking is plain', async ({ page, browserName }) => {
    await click(marker(page), browserName);
    await settleFx(page);
    await click(marker(page), browserName);
    expect(await celebrated(page)).toEqual(none);
    expect((await outline(page, 0))[0]).toMatch(/^\[ \]/);
  });

  test('⌘⇧Enter celebrates too; undo and redo do not', async ({ page }) => {
    await place(page, 0, 'short', 2);
    await page.keyboard.press('ControlOrMeta+Shift+Enter');
    expect(await celebrated(page, 1)).toEqual(both);
    expect((await outline(page, 0))[1]).toBe('[x] short');
    await settleFx(page);
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+Shift+z'); // redo: done again
    expect((await outline(page, 0))[1]).toBe('[x] short');
    expect(await celebrated(page, 1)).toEqual(none);
  });

  test('a check-off arriving from another device does not celebrate', async ({ page }) => {
    await page.evaluate(() => {
      const doc = structuredClone(window.journal.page.snapshot());
      doc.days['2026-12-02'][0].kind = 'done';
      doc.days['2026-12-02'][0].completed = '2026-12-02T17:00:00.000Z';
      window.journal.page.applyRemote(doc);
    });
    expect((await outline(page, 0))[0]).toMatch(/^\[x\]/);
    expect(await page.locator('.fx, .fx-pop, .fx-striking').count()).toBe(0);
  });

  test('reduce motion: no effect', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await click(marker(page), browserName);
    expect((await outline(page, 0))[0]).toMatch(/^\[x\]/);
    expect(await page.locator('.fx, .fx-pop, .fx-striking').count()).toBe(0);
  });

  test('a little gap between the box and the text', async ({ page }) => {
    const gap = await page.evaluate(() => {
      const li = document.querySelector('li.bullet[data-kind="open"]');
      const box = getComputedStyle(li.querySelector('.marker'), '::before');
      const m = li.querySelector('.marker').getBoundingClientRect();
      const boxRight = m.left + m.width / 2 + parseFloat(box.width) / 2;
      const range = document.createRange();
      range.selectNodeContents(li.querySelector('p'));
      return range.getClientRects()[0].left - boxRight;
    });
    expect(gap).toBeGreaterThanOrEqual(8);
  });

  test('the effect never moves the caret or takes focus', async ({ page }) => {
    await place(page, 0, 'short', 3);
    await page.keyboard.press('ControlOrMeta+Shift+Enter');
    const c = await cursor(page);
    expect([c.focused, c.text, c.offset]).toEqual([true, 'short', 3]);
  });
});

test.describe('deleting without a Backspace key (phone keyboards)', () => {
  // What a phone keyboard sends when it deletes without a usable key event:
  // only the browser's "about to delete" event.
  const nativeDelete = (page, inputType = 'deleteContentBackward') => page.evaluate((type) => {
    const e = new InputEvent('beforeinput', { inputType: type, bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(e);
    return e.defaultPrevented;
  }, inputType);

  test('an empty bullet goes in one press, like Backspace (it used to add one, or indent)', async ({ page }) => {
    await place(page, 0, 'short', 5);
    await page.keyboard.press('Enter');
    expect(await outline(page, 0)).toContain('[ ] ');
    expect(await nativeDelete(page)).toBe(true); // handled here, not by the browser
    expect(await outline(page, 0)).not.toContain('[ ] ');
    expect((await cursor(page)).text).toBe('short');
  });

  test('an empty bullet after a collapsed one goes without taking its hidden children', async ({ page }) => {
    await place(page, 0, 'level0', 0);
    await page.keyboard.press('ControlOrMeta+Semicolon'); // collapse
    await place(page, 0, 'level0', 6);
    await page.keyboard.press('Enter'); // an empty bullet after it
    await nativeDelete(page);
    const lines = await outline(page, 0);
    expect(lines.filter((l) => /level\d/.test(l))).toHaveLength(6); // level0 and all five hidden levels
    expect(lines).not.toContain('[ ] ');
  });

  test('inside a bullet’s text, the browser deletes as usual; at its end, forward delete follows Delete', async ({ page }) => {
    await place(page, 2, 'first of Monday', 5);
    expect(await nativeDelete(page)).toBe(false); // mid-text: left to the browser
    await place(page, 2, 'first of Monday', 15);
    expect(await nativeDelete(page, 'deleteContentForward')).toBe(true);
    expect(await outline(page, 2)).toEqual(['[ ] first of Mondaysecond of Monday']);
  });
});
