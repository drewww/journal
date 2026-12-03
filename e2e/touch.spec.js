// Touch-device checks (emulated phone in Chromium): checkbox taps, the top
// toolbar, and starting a new bullet without precise caret placement.
import { test, expect } from '@playwright/test';
import { seed, cursor, outline, place } from './fixture.js';

test.beforeEach(({ page }) => seed(page));

test('tapping a checkbox toggles done without moving the caret', async ({ page }) => {
  await place(page, 2, 'second of Monday', 4);
  const before = await cursor(page);
  await page.locator('.day').nth(2).locator('li.bullet .marker').first().tap();
  expect((await outline(page, 2))[0]).toBe('[x] first of Monday');
  const after = await cursor(page);
  expect([after.id, after.offset]).toEqual([before.id, before.offset]);
  await page.locator('.day').nth(2).locator('li.bullet .marker').first().tap();
  expect((await outline(page, 2))[0]).toBe('[ ] first of Monday');
});

test('two quick taps on neighboring checkboxes check both; a late ghost click is ignored', async ({ page }) => {
  await page.evaluate(() => {
    const week = JSON.parse(localStorage.getItem('notepad.prototype.week'));
    const t = '2026-12-01T00:00:00.000Z';
    week.days['2026-12-01'] = ['', '', 'c', '', 'e'].map((text, i) => ({
      id: `t${i}`, kind: 'open', text, created: t, updated: t, completed: null, children: [],
    }));
    localStorage.setItem('notepad.prototype.week', JSON.stringify(week));
  });
  await page.reload();
  await page.waitForFunction(() => window.notepad?.page);
  const markers = page.locator('.day').nth(1).locator('li.bullet .marker');
  await markers.nth(0).tap();
  await markers.nth(1).tap();
  // The kind of synthesized click iOS can deliver to the first checkbox
  // after a fast second tap:
  await markers.nth(0).dispatchEvent('click');
  expect(await outline(page, 1)).toEqual(['[x] ', '[x] ', '[ ] c', '[ ] ', '[ ] e']);
});

test('tapping a checkbox with no editor focused does not focus one (keyboard stays down)', async ({ page }) => {
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator('.day').nth(2).locator('li.bullet .marker').first().tap();
  expect((await outline(page, 2))[0]).toBe('[x] first of Monday');
  expect(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror'))).toBe(false);
});

test('the toolbar sits in the top bar', async ({ page }) => {
  const bar = page.locator('.topbar .toolbar');
  await expect(bar).toBeVisible();
  const box = await bar.boundingBox();
  expect(box.y).toBeLessThan(60);
});

test('"+" starts a new task at the end of today, focused', async ({ page }) => {
  const before = await outline(page, 0);
  await page.getByRole('button', { name: 'New bullet today' }).tap();
  await page.keyboard.type('buy milk');
  expect(await outline(page, 0)).toEqual([...before, '[ ] buy milk']);
  // Pressing it again on a blank bullet doesn't stack up empties.
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'New bullet today' }).tap();
  expect((await outline(page, 0)).filter((l) => l === '[ ] ')).toHaveLength(1);
});

test('tapping the space under a day starts a bullet there', async ({ page }) => {
  await page.locator('.day').nth(2).locator('.day-tail').tap();
  await page.keyboard.type('later that day');
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday', '[ ] later that day']);
  expect((await cursor(page)).day).toBe(2);
});

test('toolbar buttons act on the focused bullet', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  await page.getByRole('button', { name: 'Indent' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  await page.getByRole('button', { name: 'Undo' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});
