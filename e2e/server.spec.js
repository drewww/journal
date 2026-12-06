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
async function device(browser, { signIn = true, pollMs } = {}) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  // Test hooks (window.journal).
  await page.addInitScript((ms) => {
    window.__JOURNAL_TEST__ = true;
    if (ms) window.__JOURNAL_POLL_MS__ = ms;
  }, pollMs);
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

test('a draft whose week changed elsewhere becomes a conflict, and "Keep mine" saves it', async ({ browser }) => {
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
  const c = await device(browser);
  expect(await outline(c.page)).toEqual(['[ ] offline on the phone']); // theirs was overwritten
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

test('an open, visible app picks up changes from another device on its own', async ({ browser }) => {
  const b = await device(browser, { pollMs: 500 });
  const a = await device(browser);
  await typeInDay(a.page, 0, 'from the laptop');
  await saved(a.page);
  // no focus or visibility change on B: the poll brings it in
  await expect.poll(() => outline(b.page), { timeout: 5000 }).toEqual(['[ ] from the laptop']);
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

// --- installed app (M4) -------------------------------------------------------

test('installable: manifest, icons and iOS tags are served', async ({ page, request }) => {
  await page.goto('/');
  expect(await page.locator('link[rel=manifest]').getAttribute('href')).toBe('/manifest.webmanifest');
  expect(await page.locator('meta[name=apple-mobile-web-app-title]').getAttribute('content')).toBe('Journal');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Journal', display: 'standalone', start_url: '/' });
  const icons = [...manifest.icons.map((i) => i.src), await page.locator('link[rel=apple-touch-icon]').getAttribute('href')];
  for (const src of icons) {
    const res = await request.get(src);
    expect(res.ok(), src).toBe(true);
    expect(res.headers()['content-type']).toContain('image/png');
  }
});

test('opens with no connection (from the device copy), then loads the week once back online', async ({ browser }) => {
  const a = await device(browser);
  await typeToday(a.page, 'before the tunnel');
  await saved(a.page);
  await a.page.evaluate(() => navigator.serviceWorker.ready);
  await a.page.reload(); // now controlled by the service worker, which has the app's files
  await a.page.waitForFunction(() => navigator.serviceWorker.controller && window.journal?.page);

  const online = await offline(a.context);
  await a.page.reload();
  await expect(a.page.locator('.weeknav')).toBeVisible(); // the app opened
  await expect(a.page.locator('#status')).toHaveAttribute('data-status', 'load-error');
  await online();
  await comeBack(a.page);
  await saved(a.page);
  expect(await outline(a.page)).toEqual(['[ ] before the tunnel']);
});

test('the service worker never answers for /api (data always comes from the server)', async ({ browser }) => {
  const a = await device(browser);
  await a.page.evaluate(() => navigator.serviceWorker.ready);
  await a.page.reload();
  await a.page.waitForFunction(() => navigator.serviceWorker.controller && window.journal?.page);
  const cached = await a.page.evaluate(async () => {
    const urls = [];
    for (const key of await caches.keys()) {
      for (const req of await (await caches.open(key)).keys()) urls.push(new URL(req.url).pathname);
    }
    return urls;
  });
  expect(cached).toContain('/');
  expect(cached.some((u) => u.startsWith('/assets/'))).toBe(true);
  expect(cached.filter((u) => u.startsWith('/api'))).toEqual([]);
});

test('a newly deployed version shows "Update", which saves and then reloads', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, serviceWorkers: 'block' });
  // The page as fetched by the update check: same app, different main script.
  await context.route('**/', async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    const html = await (await route.fetch()).text();
    return route.fulfill({ body: html.replace(/\/assets\/index-[^"]+\.js/, '/assets/index-NEWVERSION.js'), contentType: 'text/html' });
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => { window.__JOURNAL_TEST__ = true; });
  await page.goto('/');
  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForFunction(() => window.journal?.page);

  const update = page.getByRole('button', { name: 'Update' });
  await expect(update).toBeVisible();
  await typeToday(page, 'typed just before updating');
  await update.click(); // without waiting for the autosave
  await page.waitForFunction(() => window.journal?.page && document.readyState === 'complete');
  expect(await outline(page)).toEqual(['[ ] typed just before updating']);
});

test('the menu shows the backup status, and "Back up now" backs up', async ({ browser }) => {
  const { page } = await device(browser);
  await typeToday(page, 'worth keeping');
  await saved(page);
  await page.locator('#menu-toggle').click();
  await expect(page.locator('#backup-status')).toHaveText('Not backed up yet');
  await page.getByRole('menuitem', { name: 'Back up to GitHub now' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#notice')).toHaveText(/^Backed up \((\d+ files? updated)\)$/);
  await page.locator('#menu-toggle').click();
  await expect(page.locator('#backup-status')).toHaveText('Backed up just now');
  await expect(page.locator('#backup-status')).not.toHaveClass(/warn/);
});

test('opens from the device copy without waiting for the network; "Update" brings in a new deploy', async ({ browser }) => {
  const { context, page } = await device(browser);
  await page.reload(); // now controlled by the service worker
  await page.waitForFunction(() => window.journal?.page && navigator.serviceWorker.controller);
  await page.waitForTimeout(500); // its background refresh of the page settles

  // "Deploy" a new version: the page names a new main script (same code) and carries a marker.
  const main = await page.evaluate(() => document.querySelector('script[type=module][src]').getAttribute('src'));
  await context.route('**/assets/index-NEWVERSION.js', async (route) =>
    route.fulfill({ response: await route.fetch({ url: new URL(main, route.request().url()).href }) }));
  let slow = false;
  await context.route((url) => url.pathname === '/', async (route) => {
    if (slow) await new Promise((r) => setTimeout(r, 3000)); // a slow network
    const html = (await (await route.fetch()).text())
      .replace(main, '/assets/index-NEWVERSION.js')
      .replace('<head>', '<head><meta name="test-deploy" content="2">');
    return route.fulfill({ body: html, contentType: 'text/html' });
  });

  slow = true;
  const t0 = Date.now();
  await page.reload();
  await page.waitForFunction(() => window.journal?.page);
  expect(Date.now() - t0).toBeLessThan(2500); // didn't wait for the slow page
  await expect(page.locator('meta[name=test-deploy]')).toHaveCount(0); // the copy: still the old version
  slow = false;

  const update = page.getByRole('button', { name: 'Update' });
  await expect(update).toBeVisible();
  await update.click();
  await expect(page.locator('meta[name=test-deploy]')).toHaveCount(1); // reloaded into the new one
  await page.waitForFunction(() => window.journal?.page);
});

test('the menu shows how long opening took, and where the time went', async ({ browser }) => {
  // Not device(): its fake clock replaces the browser's timing data.
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const page = await context.newPage();
  await page.addInitScript(() => { window.__JOURNAL_TEST__ = true; });
  await page.goto('/');
  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForFunction(() => window.journal?.page);
  await page.reload();
  await page.waitForFunction(() => window.journal?.page);
  await page.locator('#menu-toggle').click();
  await expect(page.locator('#startup-time'))
    .toHaveText(/^Opened in \d+ ms: page \d+ · scripts \d+ · week \d+ \(server \d+\) · drawing \d+$/);
});

test('search loads every week in one request and finds edits made elsewhere', async ({ browser, request }) => {
  const t = '2026-12-01T00:00:00.000Z';
  const bullet = (id, text) => ({ id, kind: 'note', text, created: t, updated: t, completed: null, children: [] });
  for (const [week, date, text] of [['2026-W40', '2026-09-29', 'dentist in the fall'], ['2025-W50', '2025-12-10', 'dentist last year']]) {
    const put = await request.put(`/api/weeks/${week}`, { data: { doc: { schemaVersion: 1, week, days: { [date]: [bullet(`s-${week}`, text)] } }, baseVersion: 0 } });
    expect(put.ok()).toBe(true);
  }
  const { page } = await device(browser);
  const batches = [];
  page.on('request', (r) => { if (r.url().includes('/api/weeks?ids=')) batches.push(r.url()); });
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('dentist');
  await expect(page.locator('.search-row .search-text')).toHaveText(['dentist in the fall', 'dentist last year']);
  expect(batches).toHaveLength(1);

  // Another device changes one week: the next search fetches just that one.
  const put = await request.put('/api/weeks/2026-W40', { data: { doc: { schemaVersion: 1, week: '2026-W40', days: { '2026-09-29': [bullet('s2', 'dentist rescheduled')] } }, baseVersion: 1 } });
  expect(put.ok()).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('.search-row .search-text')).toHaveText(['dentist rescheduled', 'dentist last year']);
  expect(batches).toHaveLength(2);
  expect(batches[1]).toContain('ids=2026-W40');
  expect(batches[1]).not.toContain('2025-W50');

  await page.keyboard.press('Enter');
  await page.locator('.search-hit').first().click();
  await expect(page.locator('#week-label')).toHaveText('Sep 28 – Oct 4, 2026');
  await expect(page.locator('li.bullet.found > .body > p')).toHaveText('dentist rescheduled');
});
