// Mentioning people: @, the list, picking, new people (editor/mentions.js).
// Clock: Wed 2026-12-02, in 2026-W49.
import { test, expect } from '@playwright/test';
import { seed, place, settle, b, person, WEEK } from './fixture.js';

const PEOPLE = [
  person('p_ella000001', 'Ella Martinez', { title: 'Engineering Manager', team: 'Platform' }),
  person('p_elliot0001', 'Elliot Wu'),
  person('p_alex000001', 'Alexandra Chen', { nickname: 'Alex' }),
  person('p_sam0000001', 'Sam Lee'),
];
// Elliot is mentioned on Monday, so he comes before Ella.
const week = structuredClone(WEEK);
week.days['2026-11-30'].push(b('lunch with <span data-person="p_elliot0001">Elliot</span>'));

const list = (page) => page.locator('.mention-list:not([hidden])');
const rows = (page) => list(page).locator('.mention-row .mention-name');
const firstP = (page, day) => page.locator('.day').nth(day).locator('li.bullet p').first();
const stored = (page) => page.evaluate(async () => {
  await window.journal.app.saver.flush();
  const { doc } = await window.journal.store.getWeek('2026-W49');
  return doc.days['2026-11-30'][0].text;
});

test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': week }, people: PEOPLE }));

test('@ and a few letters lists who fits, mentioned people first; Enter puts the short name in', async ({ page }) => {
  await place(page, 2, 'first of Monday', 15);
  await page.keyboard.type(' with @el');
  await expect(rows(page)).toHaveText(['Elliot Wu', 'Ella Martinez', 'New person: el']);
  await expect(list(page).locator('.mention-detail')).toHaveText(['Engineering Manager · Platform']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(list(page)).toHaveCount(0);
  await page.keyboard.type('today');
  await expect(firstP(page, 2).locator('.mention')).toHaveText('Ella');
  expect(await stored(page)).toBe('first of Monday with <span data-person="p_ella000001">Ella</span> today');
});

test('a nickname is what goes in; matching works on any word; Tab and a click pick too', async ({ page }) => {
  await place(page, 2, 'first of Monday', 15);
  await page.keyboard.type(' @chen');
  await expect(rows(page)).toHaveText(['Alexandra Chen', 'New person: chen']);
  await page.keyboard.press('Tab');
  await page.keyboard.type('and @sa');
  await rows(page).first().dispatchEvent('click', { bubbles: true }); // (a real click: headless browsers misplace the mouse here)
  await expect(firstP(page, 2).locator('.mention')).toHaveText(['Alex', 'Sam']);
  expect((await page.evaluate(() => window.journal.cursor())).focused).toBe(true);
});

test('nobody fits: "New person" makes them (any case, across spaces), and the mention points at them', async ({ page }) => {
  await place(page, 2, 'first of Monday', 15);
  await page.keyboard.type(' and @zed');
  await expect(rows(page)).toHaveText(['New person: zed']);
  await page.keyboard.type(' ');
  await expect(rows(page)).toHaveText(['New person: zed']);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('Zed Ortiz');
  await expect(rows(page)).toHaveText(['New person: Zed Ortiz']);
  await page.keyboard.press('Enter');
  await expect(firstP(page, 2).locator('.mention')).toHaveText('Zed');
  const people = await page.evaluate(() => window.journal.store.listPeople());
  const zed = people.find((p) => p.name === 'Zed Ortiz');
  expect(zed?.id).toMatch(/^p_/);
  expect(await stored(page)).toBe(`first of Monday and <span data-person="${zed.id}">Zed</span> `);

  // Once saved, they're still known: typing on leaves the mention a mention…
  await page.keyboard.type('today');
  await expect(firstP(page, 2).locator('.mention')).toHaveText('Zed');
  await expect(firstP(page, 2).locator('.mention-unknown')).toHaveCount(0);
  await expect(firstP(page, 2).locator('[title="Zed Ortiz"]')).toHaveCount(1);
  // …and ⌘K finds them, and opens their page.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('zed');
  await expect(page.locator('#search .search-person .search-text')).toHaveText(['Zed Ortiz']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#person-view .person-name')).toHaveText('Zed Ortiz');
  await expect(page.locator('#person-view .person-card p')).toHaveText(['first of Monday and Zed today']);
});

test('Escape leaves a plain @; an email address never opens the list; a sentence closes it', async ({ page }) => {
  await place(page, 2, 'first of Monday', 15);
  await page.keyboard.type(' @el');
  await expect(list(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await page.keyboard.type('se me@example.com, @qq went to lunch');
  await expect(list(page)).toHaveCount(0);
  await expect(firstP(page, 2)).toHaveText('first of Monday @else me@example.com, @qq went to lunch');
  await expect(firstP(page, 2).locator('.mention')).toHaveCount(0);
});

test('Backspace at the end of a mention removes it whole; inside it, one letter', async ({ page }) => {
  await place(page, 2, 'first of Monday', 15);
  await page.keyboard.type(' @sam');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Backspace'); // the space after it
  await page.keyboard.press('Backspace'); // the whole mention
  await expect(firstP(page, 2)).toHaveText('first of Monday ');
  await page.keyboard.type('@sam');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace');
  await expect(firstP(page, 2)).toHaveText('first of Monday Sm ');
});

test('a saved mention is there after leaving the week and coming back; hovering shows the full name', async ({ page }) => {
  await place(page, 2, 'first of Monday', 15);
  await page.keyboard.type(' @ella');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+BracketLeft');
  await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
  await page.keyboard.press('ControlOrMeta+BracketRight');
  const m = firstP(page, 2).locator('.mention');
  await expect(m).toHaveText('Ella');
  await expect(page.locator('.day').nth(2).locator('[title="Ella Martinez"]')).toHaveText('Ella'); // shown on hover
});

test('a mention of someone the app doesn’t know looks like plain text', async ({ page }) => {
  const w = structuredClone(WEEK);
  w.days['2026-11-30'] = [b('ask <span data-person="p_gone000001">Gone</span> and <span data-person="p_sam0000001">Sam</span>')];
  await seed(page, { weeks: { '2026-W49': w }, people: PEOPLE });
  await settle(page);
  const p = firstP(page, 2);
  await expect(p.locator('.mention')).toHaveCount(2);
  const color = (sel) => p.locator(sel).evaluate((el) => getComputedStyle(el).color);
  const plain = await p.evaluate((el) => getComputedStyle(el).color);
  await expect.poll(() => color('.mention >> nth=0')).toBe(plain);
  expect(await color('.mention >> nth=1')).not.toBe(plain);
});
