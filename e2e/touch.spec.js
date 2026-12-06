// Touch-device checks (emulated phone in Chromium): checkbox taps, the
// toolbar in the bar at the top, and starting a new bullet without precise caret placement.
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

test('the bar sits at the top: toolbar, status and menu; no ? on touch', async ({ page }) => {
  const bar = page.locator('.dock');
  await expect(bar.locator('.toolbar')).toBeVisible();
  expect((await bar.boundingBox()).y).toBeLessThan(10);
  await expect(bar.locator('#status')).toBeVisible();
  await expect(bar.locator('#menu-toggle')).toBeVisible();
  await expect(page.locator('#shortcuts-toggle')).toBeHidden();
  // The week starts below the bar, and the bar stays put when scrolling.
  expect((await page.locator('.weeknav').boundingBox()).y).toBeGreaterThan((await bar.boundingBox()).height);
  await page.evaluate(() => window.scrollTo(0, 300));
  expect((await bar.boundingBox()).y).toBeLessThan(10);
});

test('the menu drops below the bar; no export on phones', async ({ page }) => {
  await page.locator('#menu-toggle').tap();
  const menu = page.locator('#menu');
  await expect(menu).toBeVisible();
  const barBottom = await page.evaluate(() => document.querySelector('.dock').getBoundingClientRect().bottom);
  expect((await menu.boundingBox()).y).toBeGreaterThanOrEqual(barBottom);
  await expect(menu.getByRole('menuitem', { name: /Export/ }).first()).toBeHidden();
});

test('scrolling to the cursor stops below the bar', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 400 });
  await page.locator('.day').nth(2).locator('li.bullet p').first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.evaluate(() => window.journal.place(2, 'first of Monday', 0));
  const gap = await page.evaluate(() => {
    const view = window.journal.page.activeView();
    return view.coordsAtPos(view.state.selection.head).top - document.querySelector('.dock').getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(0);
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

test('toolbar buttons act on the focused bullet', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  await page.getByRole('button', { name: 'Indent' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  await page.getByRole('button', { name: 'Outdent' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  await page.getByRole('button', { name: 'Task / note' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '[ ] second of Monday']);
});

test('checking off on a phone: pop, strike sweep, and a ripple', async ({ page }) => {
  await page.locator('.day').nth(2).locator('li.bullet .marker').first().tap();
  const marker = page.locator('.day').nth(2).locator('li.bullet > .marker').first();
  await expect(marker).toHaveClass(/fx-pop/);
  expect(await marker.locator('.fx-ring').count()).toBe(1);
  expect(await marker.locator('.fx-strike').count()).toBeGreaterThan(0);
  await expect(page.locator('.fx, .fx-pop')).toHaveCount(0); // cleaned up
});

test('checking off on a phone gives a haptic tick (Android: vibrate)', async ({ page }) => {
  await page.evaluate(() => {
    window.__buzz = [];
    navigator.vibrate = (ms) => { window.__buzz.push(ms); return true; };
  });
  const box = page.locator('.day').nth(2).locator('li.bullet .marker').first();
  await box.tap();
  expect(await page.evaluate(() => window.__buzz.length)).toBe(1);
  await box.tap(); // unchecking: no tick
  expect(await page.evaluate(() => window.__buzz.length)).toBe(1);
});

test('iPhone haptic: clicks a hidden switch, leaves nothing behind, keeps the caret', async ({ page }) => {
  await page.evaluate(() => {
    delete Navigator.prototype.vibrate; // as on iOS Safari
    window.__switches = 0;
    const click = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () {
      if (this.tagName === 'LABEL' && this.querySelector('input[switch]')) window.__switches++;
      return click.call(this);
    };
  });
  await place(page, 2, 'second of Monday', 4);
  const before = await cursor(page);
  await page.locator('.day').nth(2).locator('li.bullet .marker').first().tap();
  expect(await page.evaluate(() => window.__switches)).toBe(1);
  expect(await page.locator('input[switch]').count()).toBe(0);
  const after = await cursor(page);
  expect([after.focused, after.id, after.offset]).toEqual([true, before.id, before.offset]);
});

test('toolbar: ↑ carries a bullet into the day above, ↤ brings one to today, ↦ pushes one to next week', async ({ page }) => {
  await place(page, 2, 'first of Monday');
  await page.getByRole('button', { name: 'Move up' }).tap();
  expect(await outline(page, 1)).toEqual(['[ ] first of Monday']);
  expect(await outline(page, 2)).toEqual(['second of Monday']);

  await place(page, 2, 'second of Monday');
  await page.getByRole('button', { name: 'Bring to today' }).tap();
  expect((await outline(page, 0))[0]).toBe('second of Monday');
  expect(await outline(page, 2)).toEqual(['[ ] ']);
  await expect(page.locator('#notice')).toHaveText('Moved to today');
  await expect(page.locator('#notice')).toBeInViewport();
  expect((await cursor(page)).focused).toBe(true);

  await place(page, 1, 'first of Monday');
  await page.getByRole('button', { name: 'Push to next week' }).tap();
  await expect(page.locator('#notice')).toHaveText('Moved to next week');
  expect(await outline(page, 1)).toEqual(['[ ] ']);
});

test('the toolbar has no new-task, done or undo buttons (the header, checkbox and keyboard cover them)', async ({ page }) => {
  for (const name of ['New task at the top of today', 'Done', 'Undo']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
});

// A real (CDP) one-finger drag from the middle of a bullet's text.
async function swipe(page, text, dx, { dy = 0, steps = 8 } = {}) {
  const box = await text.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 10);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
  });
  await touch('touchStart', x, y);
  for (let i = 1; i <= steps; i++) await touch('touchMove', x + (dx * i) / steps, y + (dy * i) / steps);
  await touch('touchEnd');
  await cdp.detach();
}
const bulletText = (page, day, i) => page.locator('.day').nth(day).locator('li.bullet p').nth(i);

test('swiping a bullet right indents it; left outdents it', async ({ page }) => {
  await bulletText(page, 2, 1).scrollIntoViewIfNeeded();
  await swipe(page, bulletText(page, 2, 1), 80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  await swipe(page, bulletText(page, 2, 1), -80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('a short swipe or a mostly vertical drag does nothing', async ({ page }) => {
  await bulletText(page, 2, 1).scrollIntoViewIfNeeded();
  await swipe(page, bulletText(page, 2, 1), 30);
  await swipe(page, bulletText(page, 2, 1), 70, { dy: 120 });
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  await expect(page.locator('li.bullet.swiping, li.bullet.swipe-armed')).toHaveCount(0);
});

test('swiping moves the swiped bullet and leaves the caret where it was', async ({ page }) => {
  await place(page, 2, 'first of Monday', 5);
  await bulletText(page, 2, 1).scrollIntoViewIfNeeded();
  await swipe(page, bulletText(page, 2, 1), 80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  const c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, 'first of Monday', 5]);
  await page.getByRole('button', { name: 'Undo' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('swiping with no editor focused does not focus one (keyboard stays down)', async ({ page }) => {
  await page.evaluate(() => document.activeElement?.blur());
  await bulletText(page, 2, 1).scrollIntoViewIfNeeded();
  await swipe(page, bulletText(page, 2, 1), 80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  expect(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror'))).toBe(false);
});
