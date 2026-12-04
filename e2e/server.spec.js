// The real thing: built app + Worker + D1 (tests-server/serve.mjs).
// Two browser contexts stand in for two devices.
import { test, expect } from '@playwright/test';
import { NOW } from './fixture.js';

const PASSWORD = 'test-password-for-local-only'; // tests-server/server.js
test.describe.configure({ mode: 'serial' });

/** Fresh server state before each test. */
test.beforeEach(async ({ request }) => {
  const login = await request.post('/api/login', { data: { password: PASSWORD } });
  expect(login.ok()).toBe(true);
  expect((await request.post('/api/test/reset')).ok()).toBe(true);
});

/** A "device": a browser context at the fixed test time, signed in. */
async function device(browser, { signIn = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  // Test hooks (window.journal) without opening the debug panel over the page.
  await page.addInitScript(() => { window.__JOURNAL_TEST__ = true; });
  await page.goto('/');
  if (signIn) {
    await page.getByPlaceholder('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForFunction(() => window.journal?.page);
    await expect(page.locator('#status')).toHaveAttribute('data-status', 'saved');
  }
  return { context, page };
}

const outline = (page, day = 0) => page.evaluate((d) => window.journal.outline(d), day);
/** New task at the top of today; waits until the edit is registered (pending save). */
const typeToday = async (page, text) => {
  await page.locator('.day-header').first().click();
  await page.keyboard.type(text);
  await expect(page.locator('#status')).toHaveAttribute('data-status', /dirty|saving|conflict|error/);
};
const saved = (page) => expect(page.locator('#status')).toHaveAttribute('data-status', 'saved', { timeout: 5000 });

test('signing in: wrong password is refused, right one opens the app', async ({ browser }) => {
  const { page } = await device(browser, { signIn: false });
  await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
  await page.getByPlaceholder('Password').fill('nope');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong password.');
  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForFunction(() => window.journal?.page);
  await expect(page.locator('.signin')).toBeHidden();
  await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
});

test('edits are saved to the server and survive a reload', async ({ browser }) => {
  const { page } = await device(browser);
  await typeToday(page, 'buy milk');
  await saved(page);
  await page.reload();
  await page.waitForFunction(() => window.journal?.page); // still signed in: no form
  expect(await outline(page)).toEqual(['[ ] buy milk']);
});

test('a second device sees what the first saved', async ({ browser }) => {
  const a = await device(browser);
  await typeToday(a.page, 'from the laptop');
  await saved(a.page);
  const b = await device(browser);
  expect(await outline(b.page)).toEqual(['[ ] from the laptop']);
});

test('editing the same week on two devices: conflict, then "Keep mine"', async ({ browser }) => {
  const a = await device(browser);
  const b = await device(browser); // both loaded the empty week
  await typeToday(a.page, 'laptop');
  await saved(a.page);
  await typeToday(b.page, 'phone');
  await expect(b.page.locator('#conflict')).toBeVisible({ timeout: 5000 });
  await b.page.getByRole('button', { name: 'Keep mine' }).click();
  await saved(b.page);
  const c = await device(browser);
  expect(await outline(c.page)).toEqual(['[ ] phone']);
});

test('signed out elsewhere mid-edit: sign back in and the edit is saved', async ({ browser }) => {
  const a = await device(browser);
  const b = await device(browser);
  a.page.on('dialog', (d) => d.accept()); // "Sign out on every device…?"
  await a.page.locator('#menu-toggle').click();
  await a.page.getByRole('menuitem', { name: 'Sign out everywhere' }).click();
  await expect(a.page.locator('.signin')).toBeVisible(); // A reloads to the sign-in screen
  await typeToday(b.page, 'written while signed out');
  await expect(b.page.locator('.signin')).toBeVisible({ timeout: 5000 });
  await expect(b.page.locator('.signin-why')).toHaveText('You were signed out. Sign in to keep saving.');
  await b.page.getByPlaceholder('Password').fill(PASSWORD);
  await b.page.getByRole('button', { name: 'Sign in' }).click();
  await saved(b.page);
  const c = await device(browser);
  expect(await outline(c.page)).toEqual(['[ ] written while signed out']);
});

// --- crash safety, refresh on focus -----------------------------------------

/** New task at the top of day i (0 = today). */
const typeInDay = async (page, i, text) => {
  await page.locator('.day-header').nth(i).click();
  await page.keyboard.type(text);
  await expect(page.locator('#status')).toHaveAttribute('data-status', /dirty|saving|conflict|error/);
};
const comeBack = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));
/**
 * Take this device fully offline until `online()` is called. (Blocking routes
 * isn't enough: the keepalive save sent as a page closes can slip past them.)
 */
async function offline(context) {
  await context.setOffline(true);
  return () => context.setOffline(false);
}
/** Reopen the app in the same "device" (same storage), as after the app was killed. */
async function reopen(context) {
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => { window.__JOURNAL_TEST__ = true; });
  await page.goto('/');
  await page.waitForFunction(() => window.journal?.page);
  return page;
}

test('app killed before saving: the draft is restored and saved on reopening', async ({ browser }) => {
  const a = await device(browser);
  const online = await offline(a.context);
  await typeInDay(a.page, 0, 'written on the subway');
  await expect(a.page.locator('#status')).toHaveAttribute('data-status', 'error', { timeout: 5000 });
  await a.page.close({ runBeforeUnload: false }); // iOS kills the app
  await online();
  const again = await reopen(a.context);
  expect(await outline(again)).toEqual(['[ ] written on the subway']);
  await saved(again);
  const other = await device(browser);
  expect(await outline(other.page)).toEqual(['[ ] written on the subway']);
});

test('a draft whose week changed elsewhere becomes a conflict, and "Keep mine" logs theirs', async ({ browser }) => {
  const a = await device(browser);
  const online = await offline(a.context);
  await typeInDay(a.page, 0, 'offline on the phone');
  await expect(a.page.locator('#status')).toHaveAttribute('data-status', 'error', { timeout: 5000 });
  await a.page.close({ runBeforeUnload: false });
  await online();

  const b = await device(browser);
  await typeInDay(b.page, 0, 'meanwhile on the laptop');
  await saved(b.page);

  const again = await reopen(a.context);
  expect(await outline(again)).toEqual(['[ ] offline on the phone']); // the draft, not lost
  await expect(again.locator('#conflict')).toBeVisible({ timeout: 5000 });
  await again.getByRole('button', { name: 'Keep mine' }).click();
  await saved(again);
  const log = await again.evaluate(() => window.journal.app.drafts.conflicts());
  expect(log.at(-1).doc.days['2026-12-02'][0].text).toBe('meanwhile on the laptop');
});

test('coming back to the app picks up changes from another device', async ({ browser }) => {
  const a = await device(browser);
  const b = await device(browser);
  await typeInDay(a.page, 0, 'from the laptop');
  await saved(a.page);
  await comeBack(b.page);
  await expect.poll(() => outline(b.page)).toEqual(['[ ] from the laptop']);
  // and B can carry on editing without a conflict
  await typeInDay(b.page, 2, 'monday, from the phone');
  await saved(b.page);
  await expect(b.page.locator('#conflict')).toBeHidden();
});

test("a refresh doesn't move your cursor", async ({ browser }) => {
  const a = await device(browser);
  await typeInDay(a.page, 0, 'wednesday line');
  await saved(a.page);
  const b = await device(browser);
  await b.page.evaluate(() => window.journal.place(0, 'wednesday line', 4));
  const before = await b.page.evaluate(() => window.journal.cursor());

  await a.page.reload();
  await a.page.waitForFunction(() => window.journal?.page);
  await typeInDay(a.page, 2, 'monday, from the laptop'); // a different day
  await saved(a.page);

  await comeBack(b.page);
  await expect.poll(() => outline(b.page, 2)).toEqual(['[ ] monday, from the laptop']);
  const after = await b.page.evaluate(() => window.journal.cursor());
  expect([after.day, after.id, after.offset, after.focused]).toEqual([before.day, before.id, before.offset, true]);
});

test('a refresh never overwrites unsaved edits; saving them shows the conflict', async ({ browser }) => {
  const a = await device(browser);
  const b = await device(browser);
  const online = await offline(b.context); // keep B's edit unsaved
  await typeInDay(b.page, 0, 'unsaved on B');
  await typeInDay(a.page, 0, 'saved on A');
  await saved(a.page);
  await comeBack(b.page);
  expect(await outline(b.page)).toEqual(['[ ] unsaved on B']);
  await online();
  await b.page.evaluate(() => window.journal.app.saver.flush());
  await expect(b.page.locator('#conflict')).toBeVisible({ timeout: 5000 });
});
