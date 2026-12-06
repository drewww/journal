// Collapsing and expanding bullets: the arrow, ⌘; and arrow keys over
// hidden children.
import { test, expect } from '@playwright/test';

import { seed, cursor, place, click, settle, b } from './fixture.js';

const WEEK = {
  schemaVersion: 1,
  week: '2026-W49',
  days: {
    '2026-12-02': [
      b('[ ] Plan the trip', [b('book flights'), b('find a hotel', [b('near the station')])]),
      b('[ ] after the trip'),
      b('[ ] last parent', [b('last child')]),
    ],
    '2026-12-01': [b('[ ] Tuesday')],
  },
};

test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK } }));

const bullet = (page, text) => page.locator('li.bullet', { has: page.locator(':scope > .body > p', { hasText: text }) }).first();

test('the arrow folds a bullet\'s children away and back, leaving the caret alone', async ({ page, browserName }) => {
  await place(page, 0, 'after the trip', 3);
  const parent = bullet(page, 'Plan the trip');
  await parent.hover();
  await click(parent.locator(':scope > .disclosure'), browserName);
  await expect(page.getByText('book flights')).toBeHidden();
  await expect(parent).toHaveAttribute('data-collapsed', 'true');
  expect(await cursor(page)).toMatchObject({ text: 'after the trip', offset: 3, focused: true });

  await click(parent.locator(':scope > .disclosure'), browserName);
  await expect(page.getByText('book flights')).toBeVisible();
});

test('bullets without children have no arrow', async ({ page }) => {
  await expect(bullet(page, 'after the trip').locator(':scope > .disclosure')).toBeHidden();
});

test('⌘; folds; ↓ and ↑ step over the hidden children', async ({ page }) => {
  await place(page, 0, 'Plan the trip', 4);
  await page.keyboard.press('ControlOrMeta+;');
  await expect(page.getByText('book flights')).toBeHidden();
  await page.keyboard.press('ArrowDown');
  expect((await cursor(page)).text).toBe('after the trip');
  await page.keyboard.press('ArrowUp');
  expect((await cursor(page)).text).toBe('Plan the trip');
  await page.keyboard.press('ControlOrMeta+;');
  await expect(page.getByText('book flights')).toBeVisible();
});

test('⌘; inside the children folds the parent, and the caret moves up to it', async ({ page }) => {
  await place(page, 0, 'near the station', 2);
  await page.keyboard.press('ControlOrMeta+;');
  await expect(page.getByText('near the station')).toBeHidden();
  expect((await cursor(page)).text).toBe('find a hotel');
});

test('→ at the end of a folded bullet goes to the next one on screen', async ({ page }) => {
  await place(page, 0, 'Plan the trip', 'Plan the trip'.length);
  await page.keyboard.press('ControlOrMeta+;');
  await page.keyboard.press('ArrowRight');
  expect((await cursor(page)).text).toBe('after the trip');
  await page.keyboard.press('ArrowLeft');
  expect((await cursor(page)).text).toBe('Plan the trip');
});

test('↓ off a folded last bullet goes on into the next day; ↑ comes back to it', async ({ page }) => {
  await place(page, 0, 'last parent', 0);
  await page.keyboard.press('ControlOrMeta+;');
  await page.keyboard.press('ArrowDown');
  expect(await cursor(page)).toMatchObject({ day: 1, text: 'Tuesday' });
  await page.keyboard.press('ArrowUp');
  expect(await cursor(page)).toMatchObject({ day: 0, text: 'last parent' });
});

test('Enter at the end of a folded bullet starts a new bullet below it, not inside', async ({ page }) => {
  await place(page, 0, 'Plan the trip', 'Plan the trip'.length);
  await page.keyboard.press('ControlOrMeta+;');
  await page.keyboard.press('Enter');
  await page.keyboard.type('new one');
  await settle(page);
  const lines = await page.evaluate(() => window.journal.outline(0));
  expect(lines.slice(0, 6)).toEqual([
    '[ ] Plan the trip', '  book flights', '  find a hotel', '    near the station', '[ ] new one', '[ ] after the trip',
  ]);
  await expect(page.getByText('book flights')).toBeHidden();
});
