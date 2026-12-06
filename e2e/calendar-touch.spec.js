// The week strip on a phone (docs/thinking/calendar.md, "Phone: the week strip").
// Clock: Wed 2026-12-02, in 2026-W49.
import { test, expect } from '@playwright/test';
import { seed, b, WEEK } from './fixture.js';

const OLD = { schemaVersion: 1, week: '2026-W45', days: { '2026-11-03': [b('[ ] one'), b('two', [b('three')])] } };
const strip = (page) => page.locator('.weekstrip');
const card = (page, id) => page.locator(`.ws-card[data-week="${id}"]`);
const readout = (page) => page.locator('.ws-readout');

test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W45': OLD } }));

test('tapping the dates opens the strip on this week, drawn from the page', async ({ page }) => {
  await page.locator('#week-label').tap();
  await expect(strip(page)).toBeVisible();
  await expect(page.locator('#calendar')).toBeHidden(); // not the desktop panel
  await expect(readout(page)).toHaveText('Nov 30 – Dec 6, 2026 · this week');
  const now = card(page, '2026-W49');
  await expect(now).toHaveAttribute('data-center', '');
  await expect(now).toHaveAttribute('data-open', '');
  await expect(now).toBeInViewport();
  await expect(now.locator('.ws-day')).toHaveCount(3); // today back to Monday
  await expect(now.locator('.ws-l').first()).toBeVisible();
  // Same horizon as the desktop: about a year back, three months ahead.
  await expect(card(page, '2025-W49')).toHaveCount(1);
  await expect(card(page, '2027-W10')).toHaveCount(1);
  await expect(card(page, '2026-W51')).toHaveAttribute('aria-disabled', 'true');
});

test('swiping through: the readout follows, cards load, and a tap opens a week', async ({ page }) => {
  await page.locator('#week-label').tap();
  await expect(card(page, '2026-W49')).toHaveAttribute('data-center', '');
  // Scroll so 2026-W45 is in the middle (what a swipe ends with).
  await page.locator('.ws-scroll').evaluate((s) => {
    const c = s.querySelector('[data-week="2026-W45"]');
    s.scrollLeft = c.offsetLeft + c.offsetWidth / 2 - s.clientWidth / 2;
  });
  await expect(readout(page)).toHaveText('Nov 2 – 8, 2026 · 4 weeks ago');
  await expect(card(page, '2026-W45')).toHaveAttribute('data-loaded', '');
  await expect(card(page, '2026-W45').locator('.ws-l')).toHaveCount(3);
  await card(page, '2026-W45').tap();
  await expect(strip(page)).toBeHidden();
  await expect(page.locator('#week-label')).toHaveText('Nov 2 – 8, 2026');
});

test('far-future cards do nothing; ✕ closes and stays on the week', async ({ page }) => {
  await page.locator('#week-label').tap();
  await card(page, '2026-W51').dispatchEvent('click', { bubbles: true });
  await page.waitForTimeout(400);
  await expect(strip(page)).toBeVisible();
  await page.locator('.ws-close').tap();
  await expect(strip(page)).toBeHidden();
  await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
});

test('a collapsed bullet\'s children are left out of its week\'s card, as on the page', async ({ page }) => {
  const todayLines = () => card(page, '2026-W49').locator('.ws-day').first().locator('.ws-l');
  await page.locator('#week-label').tap();
  await expect(todayLines()).not.toHaveCount(0);
  const before = await todayLines().count();
  await page.locator('.ws-close').tap();
  await expect(strip(page)).toBeHidden();

  // level0 has five levels of children under it.
  const level0 = page.locator('li.bullet', { has: page.locator(':scope > .body > p', { hasText: /^level0$/ }) });
  await level0.locator(':scope > .disclosure').tap();
  await expect(level0).toHaveAttribute('data-collapsed', 'true');
  await page.locator('#week-label').tap();
  await expect(todayLines()).toHaveCount(before - 5);
});
