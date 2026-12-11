// A person's page (ui/person.js) and people in ⌘K (ui/search.js).
// Clock: Wed 2026-12-02, in 2026-W49. Clicks are dispatched: headless
// browsers here misplace the mouse.
import { test, expect } from '@playwright/test';
import { seed, b, person, settle } from './fixture.js';

const ELLA = '<span data-person="p_ella000001">Ella</span>';
const PEOPLE = [
  person('p_ella000001', 'Ella Martinez', { title: 'Engineering Manager', team: 'Platform' }),
  person('p_sam0000001', 'Sam Lee'),
  person('p_samo000001', 'Sam Ortiz'),
  person('p_samantha01', 'Samantha Green'),
];
const W49 = {
  schemaVersion: 1, week: '2026-W49',
  days: {
    '2026-12-02': [
      b(`[ ] Meet with ${ELLA}`, [b('Wants more ownership of the API work')]),
      b('Planning', [b(`[ ] ask ${ELLA} about hiring`)]),
      b('nothing to do with her'),
    ],
    '2026-11-30': [b('[ ] first of Monday')],
  },
};
const W45 = { schemaVersion: 1, week: '2026-W45', days: { '2026-11-04': [b(`lunch with ${ELLA}`)] } };

const view = (page) => page.locator('#person-view');
const cards = (page) => view(page).locator('.person-card');
const click = (locator) => locator.dispatchEvent('click', { bubbles: true });
const stored = (page, week) => page.evaluate(async (w) => (await window.journal.store.getWeek(w)).doc, week);

test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': W49, '2026-W45': W45 }, people: PEOPLE }));

test('clicking a mention opens their page: by month, each bullet with its children and date; Escape goes back', async ({ page }) => {
  await click(page.locator('#week .mention').first());
  await expect(view(page)).toBeVisible();
  await expect(page.locator('#week')).toBeHidden();
  await expect(view(page).locator('.person-name')).toHaveText('Ella Martinez');
  await expect(view(page).locator('.person-detail')).toHaveText('Engineering Manager · Platform');
  await expect(view(page).locator('.person-month')).toHaveText(['December 2026', 'November 2026']);
  await expect(view(page).locator('.person-day')).toHaveCount(0); // no grouping by day
  await expect(view(page).locator('.person-date')).toHaveText(['Wed, Dec 2', 'Wed, Dec 2', 'Wed, Nov 4']);
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).nth(0).locator('p')).toHaveText(['Meet with Ella', 'Wants more ownership of the API work']);
  await expect(cards(page).nth(1).locator('.person-path')).toHaveText('Planning');
  await expect(cards(page).nth(1).locator('p')).toHaveText(['ask Ella about hiring']);
  expect(await page.evaluate(() => location.hash)).toBe('#@ella-martinez');

  await page.keyboard.press('Escape');
  await expect(view(page)).toBeHidden();
  await expect(page.locator('#week')).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe('');
});

test('editing on the page edits the journal: the week has it, saved, and it’s there on the page again', async ({ page }) => {
  await click(page.locator('#week .mention').first());
  const editor = cards(page).nth(1).locator('.ProseMirror');
  await editor.focus();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  await page.keyboard.type(' this week');
  await page.keyboard.press('Enter');
  await page.keyboard.type('[added on her page]');
  // Another week's card saves too.
  await cards(page).nth(2).locator('.ProseMirror').focus();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  await page.keyboard.type(' (Thai)');

  await click(view(page).locator('.person-back'));
  await expect(view(page)).toBeHidden();
  const planning = page.locator('.day').first().locator('li.bullet', { hasText: 'Planning' });
  await expect(planning.locator('p')).toHaveText(['Planning', 'ask Ella about hiring this week', '[added on her page]']);
  const w49 = await stored(page, '2026-W49');
  expect(w49.days['2026-12-02'][1].children.map((n) => n.text)).toEqual([
    'ask <span data-person="p_ella000001">Ella</span> about hiring this week', '[added on her page]',
  ]);
  expect((await stored(page, '2026-W45')).days['2026-11-04'][0].text).toBe('lunch with <span data-person="p_ella000001">Ella</span> (Thai)');

  // And the other way: an edit on the week shows on her page.
  await page.evaluate(() => window.journal.place(0, 'Wants more', 5));
  await page.keyboard.type(' MUCH');
  await click(page.locator('#week .mention').first());
  await expect(cards(page).nth(0).locator('p').nth(1)).toHaveText('Wants MUCH more ownership of the API work');
});

test('a bullet’s date goes to it in its week', async ({ page }) => {
  await click(page.locator('#week .mention').first());
  await click(view(page).locator('.person-date').nth(2));
  await expect(view(page)).toBeHidden();
  await expect(page.locator('#week-label')).toHaveText('Nov 2 – 8, 2026');
  await expect(page.locator('li.bullet.found')).toHaveCount(1);
});

test('the browser’s Back leaves the page; Forward comes back to it', async ({ page }) => {
  await click(page.locator('#week .mention').first());
  await expect(view(page)).toBeVisible();
  await page.goBack();
  await expect(view(page)).toBeHidden();
  await page.goForward();
  await expect(view(page).locator('.person-name')).toHaveText('Ella Martinez');
});

test('⌘K: people who match well come first, with an icon; Enter on one opens their page', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('sam');
  const rows = page.locator('#search .search-row');
  // Exact short names first; "Samantha" only starts with it.
  await expect(rows.locator('.search-text')).toHaveText(['Sam Lee', 'Sam Ortiz', 'Samantha Green']);
  await expect(rows.locator('.search-person-icon')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('ella');
  await expect(rows.first().locator('.search-text')).toHaveText('Ella Martinez');
  await expect(rows.first().locator('.search-date')).toHaveText('Engineering Manager · Platform');
  await expect(rows.nth(1).locator('.search-text')).toHaveText('Meet with Ella'); // then bullets
  await expect(rows.first()).toHaveAttribute('data-chosen', '');
  await page.keyboard.press('Enter'); // the top one
  await expect(view(page).locator('.person-name')).toHaveText('Ella Martinez');
});

test('⌘K: "@" lists only people; Enter opens the first', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('@ort');
  const rows = page.locator('#search .search-row');
  await expect(rows.locator('.search-text')).toHaveText(['Sam Ortiz']);
  await page.keyboard.press('Enter');
  await expect(view(page).locator('.person-name')).toHaveText('Sam Ortiz');
  await expect(view(page).locator('.person-note')).toHaveText('Nothing mentions Sam Ortiz yet.');
});

test('a mention of someone unknown does nothing when clicked', async ({ page }) => {
  const w = structuredClone(W49);
  w.days['2026-11-30'] = [b('ask <span data-person="p_gone000001">Gone</span>')];
  await seed(page, { weeks: { '2026-W49': w }, people: PEOPLE });
  await settle(page);
  await click(page.locator('.day').nth(2).locator('[data-person]'));
  await page.waitForTimeout(300);
  await expect(view(page)).toBeHidden();
});

test('a bullet’s date is always shown, at the end of its first line', async ({ page }) => {
  await click(page.locator('#week .mention').first());
  const row = cards(page).first().locator('.person-row');
  const date = row.locator('.person-date');
  await expect(date).toHaveCSS('opacity', '1');
  const [d, r] = await Promise.all([date.boundingBox(), row.boundingBox()]);
  expect(Math.abs(d.x + d.width - (r.x + r.width))).toBeLessThan(2); // right-aligned
  expect(Math.abs(d.y - r.y)).toBeLessThan(4); // on the first line
});

test('opening the app on a person’s URL shows their page; an unknown one shows the week', async ({ page }) => {
  await seed(page, { weeks: { '2026-W49': W49, '2026-W45': W45 }, people: PEOPLE, url: '/#@ella-martinez' });
  await expect(view(page).locator('.person-name')).toHaveText('Ella Martinez');
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('#week')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#week')).toBeVisible();

  await seed(page, { weeks: { '2026-W49': W49 }, people: PEOPLE, url: '/#@nobody-at-all' });
  await expect(page.locator('#week')).toBeVisible();
  await expect(view(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(''); // (once people have loaded)

  // The same, opening the app afresh on it.
  await page.evaluate(() => history.replaceState(null, '', '/#@nobody-at-all'));
  await page.reload();
  await page.waitForFunction(() => window.journal?.page);
  await expect(page.locator('#week')).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});
