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
  // Test hooks (window.notepad) without opening the debug panel over the page.
  await page.addInitScript(() => { window.__NOTEPAD_TEST__ = true; });
  await page.goto('/');
  if (signIn) {
    await page.getByPlaceholder('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForFunction(() => window.notepad?.page);
    await expect(page.locator('#status')).toHaveAttribute('data-status', 'saved');
  }
  return { context, page };
}

const outline = (page, day = 0) => page.evaluate((d) => window.notepad.outline(d), day);
/** New task at the top of today; waits until the edit is registered (pending save). */
const typeToday = async (page, text) => {
  await page.locator('.day-header').first().click();
  await page.keyboard.type(text);
  await expect(page.locator('#status')).toHaveAttribute('data-status', /dirty|saving|conflict|error/);
};
const saved = (page) => expect(page.locator('#status')).toHaveAttribute('data-status', 'saved', { timeout: 5000 });

test('signing in: wrong password is refused, right one opens the app', async ({ browser }) => {
  const { page } = await device(browser, { signIn: false });
  await expect(page.getByRole('heading', { name: 'Notepad' })).toBeVisible();
  await page.getByPlaceholder('Password').fill('nope');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong password.');
  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForFunction(() => window.notepad?.page);
  await expect(page.locator('.signin')).toBeHidden();
  await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
});

test('edits are saved to the server and survive a reload', async ({ browser }) => {
  const { page } = await device(browser);
  await typeToday(page, 'buy milk');
  await saved(page);
  await page.reload();
  await page.waitForFunction(() => window.notepad?.page); // still signed in: no form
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
  await a.page.getByRole('button', { name: 'Sign out everywhere' }).click();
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
