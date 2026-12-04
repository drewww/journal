// Touch-device checks (emulated phone in Chromium): checkbox taps, the
// toolbar in the dock, and starting a new bullet without precise caret placement.
import { test, expect } from '@playwright/test';
import { seed, cursor, outline, place, WEEK } from './fixture.js';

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
  const t = '2026-12-01T00:00:00.000Z';
  const week = structuredClone(WEEK);
  week.days['2026-12-01'] = ['', '', 'c', '', 'e'].map((text, i) => ({
    id: `t${i}`, kind: 'open', text, created: t, updated: t, completed: null, children: [],
  }));
  await seed(page, { weeks: { '2026-W49': week } });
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

test('the toolbar sits in the dock at the bottom, with the status and menu; no ? on touch', async ({ page }) => {
  const bar = page.locator('.dock .toolbar');
  await expect(bar).toBeVisible();
  const box = await bar.boundingBox();
  const vh = page.viewportSize().height;
  expect(box.y + box.height).toBeGreaterThan(vh - 60);
  await expect(page.locator('.dock #status')).toBeVisible();
  await expect(page.locator('.dock #menu-toggle')).toBeVisible();
  await expect(page.locator('#shortcuts-toggle')).toBeHidden();
  expect((await page.locator('.weeknav').boundingBox()).y).toBeLessThan(40); // content starts at the top
});

test('the dock rides above the on-screen keyboard', async ({ page }) => {
  // Emulate iOS with the keyboard up: the visual viewport shrinks, the layout viewport doesn't.
  const vh = page.viewportSize().height;
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { get: () => innerHeight - 300, configurable: true });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  const box = await page.locator('.dock').boundingBox();
  expect(Math.round(box.y + box.height)).toBe(vh - 300);
});

test('"+" starts a new task at the top of today, focused', async ({ page }) => {
  const before = await outline(page, 0);
  await page.getByRole('button', { name: 'New task at the top of today' }).tap();
  await page.keyboard.type('buy milk');
  expect(await outline(page, 0)).toEqual(['[ ] buy milk', ...before]);
});

test('tapping a day header starts a task at the top of that day; again reuses the blank one', async ({ page }) => {
  await page.locator('.day-header').nth(2).tap();
  await page.locator('.day-header').nth(2).tap();
  await page.keyboard.type('jot');
  expect(await outline(page, 2)).toEqual(['[ ] jot', '[ ] first of Monday', 'second of Monday']);
  expect((await cursor(page)).day).toBe(2);
});

test('double-tapping a bullet puts the caret at its start', async ({ page }) => {
  const text = page.locator('.day').nth(2).locator('li.bullet p').nth(1);
  await text.scrollIntoViewIfNeeded();
  const box = await text.boundingBox();
  const x = box.x + box.width - 10;
  const y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  const c = await cursor(page);
  expect([c.text, c.offset]).toEqual(['second of Monday', 0]);
});

test('a single tap still places the caret where you tap', async ({ page }) => {
  const text = page.locator('.day').nth(2).locator('li.bullet p').nth(1);
  await text.scrollIntoViewIfNeeded();
  const box = await text.boundingBox();
  await page.touchscreen.tap(box.x + box.width - 3, box.y + box.height / 2);
  const c = await cursor(page);
  expect(c.text).toBe('second of Monday');
  expect(c.offset).toBeGreaterThan(10);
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

test('"+" while viewing an older week jumps to this week and adds there', async ({ page }) => {
  await page.locator('#prev-week').tap();
  await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
  await page.getByRole('button', { name: 'New task at the top of today' }).tap();
  await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
  await page.keyboard.type('from the past');
  expect((await outline(page, 0))[0]).toBe('[ ] from the past');
});
