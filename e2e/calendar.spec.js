// The calendar (⌘J or the week label; docs/thinking/calendar.md). Clock: Wed 2026-12-02.
import { test, expect } from '@playwright/test';
import { seed, click, b, WEEK } from './fixture.js';

const OLD = { schemaVersion: 1, week: '2026-W40', days: { '2026-09-29': [b('autumn')] } };
const panel = (page) => page.locator('#calendar');
const tile = (page, id) => page.locator(`.cal-week[data-week="${id}"]`);
const label = (page) => page.locator('#week-label');

test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W40': OLD } }));

test('⌘J opens it on this week; Escape closes it and the cursor goes back', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+j');
  await expect(panel(page)).toBeVisible();
  const now = tile(page, '2026-W49');
  await expect(now).toHaveAttribute('data-this', '');
  await expect(now).toHaveAttribute('data-open', '');
  await expect(now).toBeFocused();
  await expect(page.locator('.cal-readout')).toHaveText('Week of Nov 30 · this week');
  // A month per row; the week of Nov 30 sits in December (its Thursday).
  await expect(page.locator('.cal-row[data-month="2026-12"] .cal-label')).toHaveText(['30', '7', '14', '21', '28']);
  await expect(tile(page, '2026-W49')).toHaveAttribute('data-split', '');
  // Weeks with writing are marked once the list arrives.
  await expect(tile(page, '2026-W40')).toHaveAttribute('data-content', '');
  await expect(tile(page, '2026-W48')).not.toHaveAttribute('data-content', '');
  // About three months ahead, and only next week can be opened.
  await expect(tile(page, '2027-W10')).toHaveCount(1);
  await expect(tile(page, '2026-W50')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(tile(page, '2026-W51')).toHaveAttribute('aria-disabled', 'true');
  // ±9 weeks are in view without scrolling.
  await expect(tile(page, '2026-W40')).toBeInViewport();
  await expect(tile(page, '2027-W06')).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('.ProseMirror').first()).toBeFocused();
});

test('arrows move between weeks and Enter opens one', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+j');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.cal-readout')).toHaveText('Week of Nov 23 · last week');
  await page.keyboard.press('ArrowUp'); // the row above, nearest tile
  await expect(tile(page, '2026-W43')).toBeFocused(); // Oct 19: 4th in its row, like Nov 23
  await page.keyboard.press('t');
  await expect(tile(page, '2026-W49')).toBeFocused();
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.cal-readout')).toHaveText('Week of Sep 28 · 9 weeks ago');
  await page.keyboard.press('Enter');
  await expect(panel(page)).toBeHidden();
  await expect(label(page)).toHaveText('Sep 28 – Oct 4, 2026');
  expect(new URL(page.url()).hash).toBe('#2026-W40');
  await page.goBack();
  await expect(label(page)).toHaveText('Nov 30 – Dec 6, 2026');
});

test('clicking the label opens it; clicking a tile goes there; future weeks stay shut', async ({ page, browserName }) => {
  await click(label(page), browserName);
  await expect(panel(page)).toBeVisible();
  await tile(page, '2027-W02').dispatchEvent('click', { bubbles: true }); // too far ahead: nothing happens
  await page.waitForTimeout(100);
  await expect(panel(page)).toBeVisible();
  await click(tile(page, '2026-W45'), browserName);
  await expect(panel(page)).toBeHidden();
  await expect(label(page)).toHaveText('Nov 2 – 8, 2026');
  await page.keyboard.press('ControlOrMeta+j');
  await expect(tile(page, '2026-W45')).toHaveAttribute('data-open', '');
  await expect(tile(page, '2026-W45')).toBeFocused();
});

test('hovering shows the days and reads out the one under the pointer', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'headless WebKit puts the mouse in the wrong place');
  await page.keyboard.press('ControlOrMeta+j');
  const t = tile(page, '2026-W52'); // Dec 21 – 27
  const box = await t.boundingBox();
  await page.mouse.move(box.x + box.width * (2.5 / 7), box.y + box.height / 2); // Wednesday
  await expect(t.locator('.cal-days')).toBeVisible();
  await expect(page.locator('.cal-readout')).toHaveText('Wed, Dec 23 · 3 weeks from now');
  await expect(t.locator('.cal-days [data-hover]')).toHaveText('23');
  await page.mouse.move(5, 5);
  await expect(page.locator('.cal-readout')).toHaveText('Week of Nov 30 · this week');
});
