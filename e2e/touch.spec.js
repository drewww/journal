// Touch-device checks (emulated phone in Chromium): checkbox taps, the
// toolbar in the bar at the top, and starting a new bullet without precise caret placement.
import { test, expect } from '@playwright/test';
import { seed, cursor, outline, place, WEEK, person, b } from './fixture.js';

test.beforeEach(({ page }) => seed(page));

test('opening the app puts the caret in a blank task at the top of the page', async ({ page }) => {
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect((await outline(page, 0))[0]).toBe('[ ] ');
  const c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, '', 0]);
});

test('coming back to the app (still in memory) goes back to the top, in the blank task', async ({ page }) => {
  await place(page, 2, 'second of Monday', 4);
  await page.evaluate(() => window.scrollTo(0, 400));
  const visibility = (state) => page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await visibility('hidden');
  await visibility('visible');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, '', 0]);
  // The blank task from opening went away on leaving; there's just one again.
  const top = await outline(page, 0);
  expect(top.slice(0, 2)).toEqual(['[ ] ', '[ ] The quick brown fox jumps over the lazy dog again and again']);
});

test('leaving the app takes the blank task back out, unless something was typed in it', async ({ page }) => {
  const original = (await outline(page, 0)).slice(1);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await outline(page, 0)).toEqual(original);
  expect(await page.evaluate(() => window.journal.page.snapshot().days['2026-12-02'].length)).toBe(WEEK.days['2026-12-02'].length);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await outline(page, 0))[0]).toBe('[ ] ');
  await page.keyboard.type('milk');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  expect(await outline(page, 0)).toEqual(['[ ] milk', ...original]);
});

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

test('toolbar: ↑ carries a bullet into the day above, ↓ back down', async ({ page }) => {
  await place(page, 2, 'first of Monday');
  await page.getByRole('button', { name: 'Move up' }).tap();
  expect(await outline(page, 1)).toEqual(['[ ] first of Monday']);
  expect(await outline(page, 2)).toEqual(['second of Monday']);
  await page.getByRole('button', { name: 'Move down' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  expect((await cursor(page)).focused).toBe(true);
});

test('toolbar: delete removes the bullet under the caret', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  await page.getByRole('button', { name: 'Delete bullet' }).tap();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday']);
  const c = await cursor(page);
  expect([c.focused, c.text]).toEqual([true, 'first of Monday']);
});

test('the toolbar is just task / note, ↑, ↓ and delete (the header, checkbox, keyboard and gestures cover the rest)', async ({ page }) => {
  const names = await page.locator('.toolbar button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
  expect(names).toEqual(['Task / note', 'Move up', 'Move down', 'Delete bullet']);
});

test('the toolbar buttons sit together at the left', async ({ page }) => {
  const boxes = await page.locator('.toolbar button').evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect()));
  expect(boxes[0].left).toBeLessThan(20);
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].left - boxes[i - 1].right).toBeLessThan(10);
});

test('the menu\'s "Gestures & shortcuts" lists the touch gestures first', async ({ page }) => {
  await page.locator('#menu-toggle').tap();
  await page.getByRole('menuitem', { name: 'Gestures & shortcuts' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Gestures & shortcuts' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('h3').first()).toHaveText('Touch gestures');
  for (const text of ['Swipe → / ←', 'Swipe →, keep holding', 'Push to next week', 'Hold, then drag ↑ / ↓',
    'Hold, drag ↑, keep holding', 'Bring to today', 'Pull back']) {
    await expect(dialog).toContainText(text);
  }
  await dialog.getByRole('button', { name: 'Close' }).tap();
  await expect(dialog).toBeHidden();
});

// A real (CDP) one-finger drag starting at `from` (a locator's center).
// With `lift: false` the finger stays down; call the returned lift() later.
async function swipe(page, from, dx, { dy = 0, steps = 8, lift = true } = {}) {
  const box = await from.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 10);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
  });
  await touch('touchStart', x, y);
  for (let i = 1; i <= steps; i++) await touch('touchMove', x + (dx * i) / steps, y + (dy * i) / steps);
  const up = async () => { await touch('touchEnd'); await cdp.detach(); };
  if (lift) await up();
  return up;
}
const bulletText = (page, day, i) => page.locator('.day').nth(day).locator('li.bullet p').nth(i);
const shiftOf = (locator) => locator.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);

test('swiping anywhere indents / outdents the caret\'s bullet, keeping the caret', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  const elsewhere = bulletText(page, 0, 1); // a bullet in another day
  await swipe(page, elsewhere, 80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  let c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, 'second of Monday', 3]);
  await swipe(page, page.locator('.day-header').nth(1), -80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  c = await cursor(page);
  expect([c.text, c.offset]).toEqual(['second of Monday', 3]);
  await page.keyboard.press('ControlOrMeta+z'); // (no Undo button on phones now: the keyboard's undo)
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
});

test('the bullet follows the finger only as far as one indent step, then tints', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const li = page.locator('.day').nth(2).locator('li.bullet').nth(1);
  const step = await li.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  const lift = await swipe(page, bulletText(page, 0, 0), 200, { lift: false });
  expect(await shiftOf(li)).toBe(step);
  await expect(li).toHaveClass(/armed/);
  await lift();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
});

test('a direction the bullet can\'t go only gives a little and does nothing', async ({ page }) => {
  await place(page, 0, 'level1'); // a first child: can't indent; nested: can't be sent
  const li = page.locator('.day').nth(0).locator('li.bullet', { has: page.locator(':scope > .body > p', { hasText: 'level1' }) });
  const from = page.locator('.day').nth(0).locator('li.bullet p', { hasText: 'level3' });
  await from.scrollIntoViewIfNeeded();
  const before = await outline(page, 0);
  const lift = await swipe(page, from, 120, { lift: false });
  expect(await shiftOf(li)).toBeLessThanOrEqual(10);
  await expect(li).not.toHaveClass(/armed/);
  await expect(li).not.toHaveAttribute('data-action', /./);
  await lift();
  expect(await outline(page, 0)).toEqual(before);
});

test('swiping back before lifting cancels', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const cdpLift = await swipe(page, bulletText(page, 0, 0), 80, { lift: false });
  await cdpLift(); // (lifted while armed: applies)
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  // Out and back in one gesture: the box ends near where it started.
  const box = await bulletText(page, 0, 0).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const t = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: box.y + 5 }] });
  const x0 = box.x + box.width / 2;
  await t('touchStart', x0);
  for (const d of [-15, -40, -80, -40, -10]) await t('touchMove', x0 + d);
  await t('touchEnd');
  await cdp.detach();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
});

test('two left swipes outdent twice', async ({ page }) => {
  await place(page, 0, 'level2');
  await swipe(page, bulletText(page, 0, 0), -80);
  await swipe(page, bulletText(page, 0, 0), -80);
  const out = await outline(page, 0);
  expect(out.find((l) => l.includes('level2'))).toBe('level2');
  expect(out.find((l) => l.includes('level3'))).toBe('  level3');
});

test('a short swipe or a mostly vertical drag does nothing', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  await swipe(page, bulletText(page, 0, 0), 20);
  await swipe(page, bulletText(page, 0, 0), 70, { dy: 120 });
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  await expect(page.locator('li.bullet.swiping, li.bullet.armed')).toHaveCount(0);
});

test('with no editor focused, a swipe does nothing (and focuses nothing)', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  await page.evaluate(() => document.activeElement?.blur());
  await swipe(page, bulletText(page, 0, 0), 80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  expect(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror'))).toBe(false);
});

// Press at `from`, hold for `ms`, drag by (dx, dy), then keep the finger
// there for `wait` ms. Lifts unless lift: false (then call the returned lift()).
async function holdAndDrag(page, from, { ms = 500, dx = 0, dy = 0, steps = 6, wait = 0, lift = true } = {}) {
  const box = await from.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 10);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
  });
  await touch('touchStart', x, y);
  await page.waitForTimeout(ms);
  for (let i = 1; i <= steps; i++) await touch('touchMove', x + (dx * i) / steps, y + (dy * i) / steps);
  if (wait) await page.waitForTimeout(wait);
  const moveTo = (mx, my) => touch('touchMove', x + mx, y + my);
  const up = async () => { await touch('touchEnd'); await cdp.detach(); };
  if (lift) await up();
  return Object.assign(up, { moveTo });
}
const bulletLi = (page, day, i) => page.locator('.day').nth(day).locator('li.bullet').nth(i);
const shiftY = (li) => li.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
const ESCALATED = 900; // > ESCALATE (600ms) in gestures.js

test('the caret\'s bullet is always tinted while editing, and the tint follows the caret', async ({ page }) => {
  const tint = (li) => li.evaluate((el) => getComputedStyle(el).backgroundColor);
  await place(page, 2, 'second of Monday');
  await expect(bulletLi(page, 2, 1)).toHaveClass(/current/);
  expect(await tint(bulletLi(page, 2, 1))).not.toBe('rgba(0, 0, 0, 0)');
  expect(await tint(bulletLi(page, 2, 0))).toBe('rgba(0, 0, 0, 0)');
  await place(page, 2, 'first of Monday');
  await expect(bulletLi(page, 2, 0)).toHaveClass(/current/);
  await expect(bulletLi(page, 2, 1)).not.toHaveClass(/current/);
  await page.evaluate(() => document.activeElement?.blur());
  expect(await tint(bulletLi(page, 2, 0))).toBe('rgba(0, 0, 0, 0)'); // not while not editing
});

test('hold, drag up: says "Move up", stops at the threshold, and moves the bullet up one', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  const li = bulletLi(page, 2, 1);
  const lift = await holdAndDrag(page, bulletText(page, 0, 2), { dy: -120, lift: false });
  await expect(li).toHaveClass(/held/);
  await expect(li).toHaveClass(/armed/);
  await expect(li).toHaveAttribute('data-action', '↑ Move up');
  expect(await shiftY(li)).toBe(-44); // stops at LIFT
  await lift();
  expect(await outline(page, 2)).toEqual(['second of Monday', '[ ] first of Monday']);
  await expect(page.locator('#notice')).toBeHidden();
  const c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, 'second of Monday', 3]);
  await expect(page.locator('li.bullet[data-action], li.bullet.held')).toHaveCount(0);
});

test('hold, drag down moves the bullet down one; at the edge of a day, on into the next', async ({ page }) => {
  await place(page, 2, 'first of Monday');
  await holdAndDrag(page, bulletText(page, 0, 2), { dy: 120 });
  expect(await outline(page, 2)).toEqual(['second of Monday', '[ ] first of Monday']);
  await place(page, 2, 'second of Monday');
  await holdAndDrag(page, bulletText(page, 0, 2), { dy: -120 });
  expect(await outline(page, 1)).toContain('second of Monday');
  const c = await cursor(page); // the caret went with it
  expect([c.day, c.text, c.focused]).toEqual([1, 'second of Monday', true]);
});

// A swipe that stays at its end for `wait` ms (no hold first).
const swipeAndHold = (page, from, dx, opts = {}) => holdAndDrag(page, from, { ms: 0, dx, ...opts });

test('swipe right and keep holding: "Next week"; lifting pushes it to next week', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const li = bulletLi(page, 2, 1);
  const lift = await swipeAndHold(page, bulletText(page, 0, 2), 80, { lift: false });
  await expect(li).toHaveAttribute('data-action', 'Indent →');
  await page.waitForTimeout(ESCALATED);
  await expect(li).toHaveAttribute('data-action', 'Next week ↦');
  await expect(li).toHaveClass(/sending/);
  await lift();
  await expect(page.locator('#notice')).toHaveText('Moved to next week');
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday']); // sent, not indented
  expect((await cursor(page)).focused).toBe(true);
  await page.locator('#next-week').tap();
  expect((await outline(page, 0))[0]).toBe('second of Monday');
});

test('hold, drag up and keep holding: "Bring to today"; lifting brings it to today', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const li = bulletLi(page, 2, 1);
  const lift = await holdAndDrag(page, bulletText(page, 0, 2), { dy: -120, lift: false });
  await expect(li).toHaveAttribute('data-action', '↑ Move up');
  await page.waitForTimeout(ESCALATED);
  await expect(li).toHaveAttribute('data-action', '⇈ Bring to today');
  await expect(li).toHaveClass(/sending/);
  await lift();
  await expect(page.locator('#notice')).toHaveText('Moved to today');
  expect((await outline(page, 0))[0]).toBe('second of Monday');
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday']); // brought, not moved up
  expect((await cursor(page)).focused).toBe(true);
});

test('a top-level bullet that can\'t move up still offers today', async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); // drops the blank task from opening
  await place(page, 0, 'short');
  await page.keyboard.press('ControlOrMeta+Shift+ArrowUp'); // first of today: nothing above it
  const li = bulletLi(page, 0, 0);
  await expect(li).toContainText('short');
  const lift = await holdAndDrag(page, bulletText(page, 0, 2), { dy: -120, lift: false });
  await expect(li).toHaveAttribute('data-action', '↑ Hold to bring to today');
  await expect(li).not.toHaveClass(/armed/);
  await page.waitForTimeout(ESCALATED);
  await expect(li).toHaveAttribute('data-action', '⇈ Bring to today');
  await lift();
  expect((await outline(page, 0))[0]).toBe('[ ] short'); // already there
});

test('swipe left and keep holding only outdents (or does nothing): no send', async ({ page }) => {
  await place(page, 2, 'first of Monday');
  const li = bulletLi(page, 2, 0);
  const lift = await swipeAndHold(page, bulletText(page, 0, 2), -80, { wait: ESCALATED, lift: false });
  await expect(li).not.toHaveAttribute('data-action', /./);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('a bullet that can\'t indent still offers next week; lifting before it turns does nothing', async ({ page }) => {
  await place(page, 2, 'first of Monday');
  const li = bulletLi(page, 2, 0);
  await swipeAndHold(page, bulletText(page, 0, 2), 80);
  await expect(page.locator('#notice')).toBeHidden();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  const lift = await swipeAndHold(page, bulletText(page, 0, 2), 80, { lift: false });
  await expect(li).toHaveAttribute('data-action', 'Hold for next week ↦');
  await page.waitForTimeout(ESCALATED);
  await expect(li).toHaveAttribute('data-action', 'Next week ↦');
  await lift();
  await expect(page.locator('#notice')).toHaveText('Moved to next week');
});

test('pulling back cancels: the label goes, and nothing happens', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const li = bulletLi(page, 2, 1);
  const lift = await swipeAndHold(page, bulletText(page, 0, 2), 80, { wait: ESCALATED, lift: false });
  await expect(li).toHaveAttribute('data-action', 'Next week ↦');
  await lift.moveTo(15, 0);
  await expect(li).not.toHaveAttribute('data-action', /./);
  await expect(li).not.toHaveClass(/armed|sending/);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  // Same for a vertical move.
  const held = await holdAndDrag(page, bulletText(page, 0, 2), { dy: -120, lift: false });
  await expect(li).toHaveAttribute('data-action', '↑ Move up');
  await held.moveTo(0, -15);
  await expect(li).not.toHaveAttribute('data-action', /./);
  await held();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('pulling back from a send and going again starts with an indent', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const li = bulletLi(page, 2, 1);
  const lift = await swipeAndHold(page, bulletText(page, 0, 2), 80, { wait: ESCALATED, lift: false });
  await lift.moveTo(10, 0);
  await lift.moveTo(80, 0);
  await expect(li).toHaveAttribute('data-action', 'Indent →');
  await lift();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  await expect(page.locator('#notice')).toBeHidden();
});

test('holding down only moves: no send, however long', async ({ page }) => {
  await place(page, 2, 'first of Monday');
  const li = bulletLi(page, 2, 0);
  const lift = await holdAndDrag(page, bulletText(page, 0, 2), { dy: 120, wait: ESCALATED, lift: false });
  await expect(li).toHaveAttribute('data-action', '↓ Move down');
  await expect(li).not.toHaveClass(/sending/);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
  expect(await outline(page, 2)).toEqual(['second of Monday', '[ ] first of Monday']);
});

test('nested bullets indent / outdent, but never go to next week / today', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  await page.keyboard.press('Tab');
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  const li = page.locator('.day').nth(2).locator('li.bullet li.bullet');
  const lift = await swipeAndHold(page, bulletText(page, 0, 2), -80, { wait: ESCALATED, lift: false });
  await expect(li).toHaveAttribute('data-action', '← Outdent'); // still, after holding
  await expect(li).not.toHaveClass(/sending/);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('during a gesture only the moving bullet is marked, even if the caret drifts', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const tint = (li) => li.evaluate((el) => getComputedStyle(el).backgroundColor);
  const lift = await holdAndDrag(page, bulletText(page, 0, 2), { dy: -20, lift: false });
  await expect(bulletLi(page, 2, 1)).toHaveClass(/held/);
  // What iOS's loupe does: the caret lands on another bullet for a moment.
  await page.evaluate(() => {
    const view = window.journal.page.days[2].view;
    const TextSelection = view.state.selection.constructor;
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(3)))); // into the first bullet
  });
  await expect(bulletLi(page, 2, 0)).toHaveClass(/current/);
  expect(await tint(bulletLi(page, 2, 0))).toBe('rgba(0, 0, 0, 0)');
  expect(await page.locator('.day').nth(2).locator('.ProseMirror').evaluate((el) => getComputedStyle(el).caretColor)).toBe('rgba(0, 0, 0, 0)');
  await lift.moveTo(0, -5);
  await lift();
  expect((await cursor(page)).text).toBe('second of Monday'); // put back
});

test('a direction a held bullet can\'t go only gives a little', async ({ page }) => {
  await place(page, 0, 'level2'); // nested, nothing above it, no day above
  const below = page.locator('.day').nth(0).locator('li.bullet p', { hasText: 'level3' });
  await below.scrollIntoViewIfNeeded();
  const li = page.locator('.day').nth(0).locator('li.bullet', { has: page.locator(':scope > .body > p', { hasText: 'level2' }) });
  const lift = await holdAndDrag(page, below, { dy: -120, wait: ESCALATED, lift: false });
  await expect(li).toHaveClass(/held/);
  expect(await shiftY(li)).toBeGreaterThanOrEqual(-10);
  await expect(li).not.toHaveAttribute('data-action', /./);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
});

test('the hold highlights before any movement; letting go there does nothing', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const li = bulletLi(page, 2, 1);
  const lift = await holdAndDrag(page, bulletText(page, 0, 0), { steps: 0, lift: false });
  await expect(li).toHaveClass(/held/);
  await expect(li).not.toHaveAttribute('data-action', /./);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
  await expect(li).not.toHaveClass(/held/);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('a hold that doesn\'t drag far enough does nothing', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  await holdAndDrag(page, bulletText(page, 0, 2), { dy: -25, wait: ESCALATED });
  await expect(page.locator('#notice')).toBeHidden();
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('dragging up without holding first is just a scroll', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  await holdAndDrag(page, bulletText(page, 0, 2), { ms: 0, dy: -120 });
  await expect(page.locator('#notice')).toBeHidden();
  await expect(page.locator('li.bullet.held')).toHaveCount(0);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
});

test('pressing on the caret\'s own line is left to the system (precise caret placement)', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const own = bulletText(page, 2, 1);
  await own.scrollIntoViewIfNeeded();
  const lift = await holdAndDrag(page, own, { steps: 0, lift: false });
  expect(await page.evaluate(() => document.documentElement.classList.contains('gesture-hold'))).toBe(false);
  await expect(page.locator('li.bullet.held')).toHaveCount(0);
  await lift();
  await expect(page.locator('#notice')).toBeHidden();
});

test('text selection stays on as the finger lands; goes off once held; back on after', async ({ page }) => {
  await place(page, 2, 'second of Monday');
  const box = await bulletText(page, 0, 2).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 20, y: box.y + 5 }],
  });
  const selectable = () => page.evaluate(() => getComputedStyle(document.querySelector('.ProseMirror p')).webkitUserSelect);
  await touch('touchStart');
  expect(await selectable()).not.toBe('none'); // (turning it off here broke swipes on iOS)
  await page.waitForTimeout(500);
  expect(await selectable()).toBe('none');
  await touch('touchEnd');
  await cdp.detach();
  expect(await selectable()).not.toBe('none');
});

test('pausing before a swipe still indents / outdents', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  await holdAndDrag(page, bulletText(page, 0, 2), { dx: 80 });
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  await holdAndDrag(page, bulletText(page, 0, 2), { dx: -80 });
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  const c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, 'second of Monday', 3]);
});

// iOS's long-press loupe drags the caret along under the finger, even into
// another day. Simulated here by moving the caret mid-gesture.
async function gestureWithCaretDrift(page, from, { hold, dx = 0, dy = 0, wait = 0, drift }) {
  const box = await from.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(box.height / 2, 10);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
  });
  await touch('touchStart', x, y);
  if (hold) await page.waitForTimeout(500);
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', x + (dx * i) / 6, y + (dy * i) / 6);
    if (i === 3) await drift();
  }
  if (wait) await page.waitForTimeout(wait);
  await drift();
  await touch('touchEnd');
  await cdp.detach();
}

test('swipe-and-send acts on the bullet the caret was in, even if the caret drifts under the finger', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  await gestureWithCaretDrift(page, bulletText(page, 0, 2), {
    hold: false, dx: 80, wait: ESCALATED, drift: () => place(page, 0, 'short'),
  });
  await expect(page.locator('#notice')).toHaveText('Moved to next week');
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday']);
  expect(await outline(page, 0)).toContain('[ ] short');
  expect((await cursor(page)).focused).toBe(true);
});

test('a swipe indents the bullet the caret was in, even if the caret drifts, and leaves the caret there', async ({ page }) => {
  await place(page, 2, 'second of Monday', 3);
  await gestureWithCaretDrift(page, bulletText(page, 0, 2), {
    hold: false, dx: 100, drift: () => place(page, 0, 'short'),
  });
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  second of Monday']);
  expect(await outline(page, 0)).toContain('[ ] short');
  const c = await cursor(page);
  expect([c.focused, c.text, c.offset]).toEqual([true, 'second of Monday', 3]);
});

test('while held the page doesn\'t scroll; after letting go it does again', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 500 });
  await place(page, 2, 'second of Monday');
  const from = page.locator('.day').nth(0).locator('li.bullet p', { hasText: 'Thinking out loud' }); // on screen, not the caret's line
  // Where the page stood before the blank task from opening was added above it.
  const blank = await page.locator('.day').nth(0).locator('li.bullet').first().evaluate((el) => el.offsetHeight);
  await page.evaluate((y) => window.scrollTo(0, y), 300 + blank);
  const before = await page.evaluate(() => window.scrollY);
  await expect(from).toBeInViewport();
  const lift = await holdAndDrag(page, from, { dy: -120, lift: false });
  await expect(page.locator('html')).toHaveClass(/gesture-lock/);
  // A scroll that gets through anyway (iOS, mid-gesture) is undone.
  await page.evaluate(() => window.scrollBy(0, 200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
  await lift.moveTo(0, -5);
  await lift();
  await expect(page.locator('html')).not.toHaveClass(/gesture-lock/);
  await page.evaluate(() => window.scrollBy(0, -200));
  expect(await page.evaluate(() => window.scrollY)).toBe(before - 200);
});

test('tapping a link opens it, even while typing, and leaves the caret where it was', async ({ page }) => {
  const week = structuredClone(WEEK);
  week.days['2026-11-30'][1].text = 'see <a href="https://example.com/">the docs</a>';
  await seed(page, { weeks: { '2026-W49': week } });
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => { window.__opened.push(url); return null; };
    document.activeElement?.blur();
  });
  const a = page.locator('.day').nth(2).locator('a');
  await a.tap();
  expect(await page.evaluate(() => window.__opened)).toEqual(['https://example.com/']);
  expect(await page.evaluate(() => document.activeElement?.classList.contains('ProseMirror'))).toBe(false);

  await place(page, 2, 'first of Monday', 3);
  await a.tap();
  expect(await page.evaluate(() => window.__opened)).toEqual(['https://example.com/', 'https://example.com/']);
  const c = await cursor(page);
  expect([c.text, c.offset]).toEqual(['first of Monday', 3]);
});

test('a swipe or hold that starts on a link moves the bullet and doesn\'t open the link', async ({ page }) => {
  const week = structuredClone(WEEK);
  week.days['2026-11-30'][1].text = 'see <a href="https://example.com/">the docs</a> here';
  await seed(page, { weeks: { '2026-W49': week } });
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => { window.__opened.push(url); return null; };
  });
  const a = page.locator('.day').nth(2).locator('a');
  await place(page, 2, 'see', 1);
  await a.scrollIntoViewIfNeeded();
  await swipe(page, a, 80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', '  see the docs here']);
  await swipe(page, a, -80);
  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'see the docs here']);
  await place(page, 2, 'first of Monday');
  await holdAndDrag(page, a, { dy: 120 });
  expect(await outline(page, 2)).toEqual(['see the docs here', '[ ] first of Monday']);
  expect(await page.evaluate(() => window.__opened)).toEqual([]);
});

test('mentions on a phone: tapping a name in the list puts it in, and the keyboard stays up', async ({ page }) => {
  await seed(page, { people: [person('p_ella000001', 'Ella Martinez'), person('p_elliot0001', 'Elliot Wu')] });
  await place(page, 2, 'second of Monday', 16);
  await page.keyboard.type(' with @el');
  const rows = page.locator('.mention-list:not([hidden]) .mention-row');
  await expect(rows).toHaveCount(3); // Ella, Elliot, New person
  await rows.nth(1).tap();
  await expect(page.locator('.day').nth(2).locator('.mention')).toHaveText('Elliot');
  const c = await cursor(page);
  expect([c.focused, c.text]).toEqual([true, 'second of Monday with Elliot ']);
});

test('a person’s page on a phone: tapping a mention opens it, and the toolbar acts on the card you’re in', async ({ page }) => {
  const w = structuredClone(WEEK);
  w.days['2026-11-30'] = [b('[ ] Meet with <span data-person="p_ella000001">Ella</span>', [b('notes')])];
  await seed(page, { weeks: { '2026-W49': w }, people: [person('p_ella000001', 'Ella Martinez')] });
  await page.locator('.day').nth(2).locator('.mention').tap();
  const view = page.locator('#person-view');
  await expect(view.locator('.person-name')).toHaveText('Ella Martinez');
  // The date: always shown, at the end of the bullet's first line.
  const date = view.locator('.person-date');
  await expect(date).toHaveText('Mon, Nov 30');
  await expect(date).toHaveCSS('opacity', '1');
  const [d, row] = await Promise.all([date.boundingBox(), view.locator('.person-row').boundingBox()]);
  expect(Math.abs(d.x + d.width - (row.x + row.width))).toBeLessThan(2);
  expect(Math.abs(d.y - row.y)).toBeLessThan(4);
  await view.locator('.person-card p', { hasText: 'notes' }).tap();
  await page.getByRole('button', { name: 'Task / note' }).tap();
  await expect(view.locator('.person-card li.bullet').nth(1)).toHaveAttribute('data-kind', 'open');
  await view.locator('.person-back').tap();
  await expect(view).toBeHidden();
  await expect(page.locator('.day').nth(2).locator('li.bullet').nth(1)).toHaveAttribute('data-kind', 'open');
});

test('opening the app on a person’s URL on a phone shows their page (not a blank task in the week)', async ({ page }) => {
  const w = structuredClone(WEEK);
  w.days['2026-11-30'] = [b('[ ] Meet with <span data-person="p_ella000001">Ella</span>')];
  await seed(page, { weeks: { '2026-W49': w }, people: [person('p_ella000001', 'Ella Martinez')], url: '/#@ella-martinez' });
  // (The app was already open, with nobody in it, and cleared the URL: open it afresh on the link.)
  await page.evaluate(() => history.replaceState(null, '', '/#@ella-martinez'));
  await page.reload();
  await expect(page.locator('#person-view .person-name')).toHaveText('Ella Martinez');
  expect((await outline(page, 0))[0]).not.toBe('[ ] '); // no blank task added to today
});
