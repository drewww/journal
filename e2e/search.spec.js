// Search (⌘K): the palette, the results view, and going to a match. Clock: Wed 2026-12-02.
import { test, expect } from '@playwright/test';
import { seed, cursor, b, WEEK } from './fixture.js';

const OLD = {
  schemaVersion: 1,
  week: '2026-W40',
  days: {
    '2026-09-29': [b('[ ] Book the dentist'), b('errands', [b('dentist forms')])],
    '2026-10-01': [b('nothing here')],
  },
};
// A match tucked inside a collapsed bullet.
const FOLDED = {
  schemaVersion: 1,
  week: '2026-W45',
  days: { '2026-11-03': [{ ...b('trip', [b('pack for the dentist trip')]), collapsed: true }] },
};

const palette = (page) => page.locator('#search');
const rows = (page) => page.locator('.search-row');
const label = (page) => page.locator('#week-label');

test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W40': OLD, '2026-W45': FOLDED } }));

test('⌘K lists matches newest first with dates; Escape puts the cursor back', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette(page)).toBeVisible();
  await expect(page.locator('#search .search-input')).toBeFocused();
  await page.keyboard.type('DENTIST');
  await expect(rows(page).locator('.search-text')).toHaveText(['pack for the dentist trip', 'Book the dentist', 'dentist forms']);
  await expect(rows(page).locator('.search-date')).toHaveText(['Tue, Nov 3', 'Tue, Sep 29', 'Tue, Sep 29']);
  await expect(rows(page).first().locator('mark')).toHaveText('dentist');
  await expect(page.locator('.search-foot')).toHaveText(/^↵ open · (⌘|Ctrl\+)↵ all 3 matches$/);
  // The open week is searched too, edits included.
  await page.keyboard.press('Backspace');
  await page.keyboard.type('zzz');
  await expect(page.locator('.search-foot')).toHaveText('No matches');

  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();
  await expect(page.locator('.ProseMirror').first()).toBeFocused();
});

test('the top match is chosen; Enter goes to it, opening any collapsed bullets around it', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('pack dentist');
  await expect(rows(page).first()).toHaveAttribute('data-chosen', '');
  await page.keyboard.press('Enter');
  await expect(palette(page)).toBeHidden();
  await expect(label(page)).toHaveText('Nov 2 – 8, 2026');
  const found = page.locator('li.bullet.found');
  await expect(found.locator(':scope > .body > p')).toHaveText('pack for the dentist trip');
  await expect(found).toBeVisible();
  expect(await cursor(page)).toMatchObject({ text: 'pack for the dentist trip', offset: 0, focused: true });
});

test('↓ chooses the next match; ⌘Enter shows every match by day; clicking one goes there', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('dentist');
  await expect(rows(page).first()).toHaveAttribute('data-chosen', '');
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1)).toHaveAttribute('data-chosen', '');
  await expect(rows(page).first()).not.toHaveAttribute('data-chosen', '');
  await expect(page.locator('#search .search-foot')).toHaveText(/^↵ open · (⌘|Ctrl\+)↵ all 3 matches$/);
  await page.keyboard.press('ControlOrMeta+Enter');
  const view = page.locator('#search-view');
  await expect(view).toBeVisible();
  await expect(palette(page)).toBeHidden();
  await expect(page.locator('#week')).toBeHidden();
  await expect(view.locator('.search-count')).toHaveText('3 matches');
  await expect(view.locator('.search-day')).toHaveText(['Tuesday, Nov 3', 'Tuesday, Sep 29']);
  await expect(view.locator('.search-hit').nth(2).locator('.search-path')).toHaveText('errands');
  // Refine it right there.
  await view.locator('.search-input').fill('dentist forms');
  await expect(view.locator('.search-count')).toHaveText('1 match');

  await view.locator('.search-hit').first().click();
  await expect(view).toBeHidden();
  await expect(label(page)).toHaveText('Sep 28 – Oct 4, 2026');
  await expect(page.locator('li.bullet.found > .body > p')).toHaveText('dentist forms');

  // ⌘K again: the last search, ready to see again or type over.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('#search .search-input')).toHaveValue('dentist forms');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(view).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect(page.locator('#week')).toBeVisible();
});
