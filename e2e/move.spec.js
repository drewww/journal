// Moving bullets between days and weeks: ⌘⇧↑/↓ past the edge of a day, and
// ⌘⇧← "bring to today". Clock fixed at Wed 2026-12-02; days on the page are
// Wed (0, today), Tue (1, empty), Mon (2).
import { test, expect } from '@playwright/test';
import { seed, place, outline, cursor, settle, b, WEEK } from './fixture.js';

const LAST_WEEK = {
  schemaVersion: 1,
  week: '2026-W48',
  days: { '2026-11-25': [b('[ ] from last week', [b('its note')]), b('[ ] stays behind')] },
};
const TODAY = ['[ ] The quick brown fox jumps over the lazy dog again and again', '[ ] short'];
const stored = (page, week) => page.evaluate(async (w) => (await window.journal.store.getWeek(w)).doc, week);
const flush = (page) => page.evaluate(() => window.journal.app.saver.flush());
const notice = (page) => page.locator('#notice');

test.describe('between days', () => {
  test.beforeEach(({ page }) => seed(page));

  test('⌘⇧↑/↓ carry a bullet on past the edge of its day, caret and all', async ({ page }) => {
    await place(page, 2, 'first of Monday', 3);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    expect(await outline(page, 1)).toEqual(['[ ] first of Monday']); // replaces the empty day's blank
    expect(await outline(page, 2)).toEqual(['second of Monday']);
    expect(await cursor(page)).toMatchObject({ day: 1, text: 'first of Monday', offset: 3, focused: true });

    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    expect((await outline(page, 0)).at(-1)).toBe('[ ] first of Monday'); // the bottom of the day above
    expect(await outline(page, 1)).toEqual(['[ ] ']);
    expect(await cursor(page)).toMatchObject({ day: 0, text: 'first of Monday', offset: 3 });

    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']); // the top of the day below
    expect(await cursor(page)).toMatchObject({ day: 2, text: 'first of Monday' });

    // The page's ends stop it.
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    expect(await outline(page, 2)).toEqual(['second of Monday', '[ ] first of Monday']);
  });

  test('a nested bullet at the edge moves into the next day at the top level, with its children', async ({ page }) => {
    await place(page, 0, 'level5');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    expect(await outline(page, 1)).toEqual(['level5 is the last bullet of the day']);
    expect((await outline(page, 0)).at(-1)).toBe('        level4');
  });

  test('⌘Z undoes a move between days in both days at once; ⌘⇧Z redoes it', async ({ page }) => {
    await place(page, 2, 'first of Monday', 2);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await outline(page, 1)).toEqual(['[ ] ']);
    expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
    expect(await cursor(page)).toMatchObject({ day: 2, text: 'first of Monday', offset: 2 });
    await page.keyboard.press('ControlOrMeta+Shift+z');
    expect(await outline(page, 1)).toEqual(['[ ] first of Monday']);
    expect(await outline(page, 2)).toEqual(['second of Monday']);
  });

  test('after any other edit, ⌘Z never undoes just half of a move', async ({ page }) => {
    await place(page, 2, 'first of Monday');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    await page.keyboard.type('X');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z');
    expect(await outline(page, 1)).toEqual(['[ ] first of Monday']);
    expect(await outline(page, 2)).toEqual(['second of Monday']);
  });

  test('⌘⇧← brings a bullet to the top of today; the caret stays to carry on down the list', async ({ page }) => {
    await place(page, 2, 'first of Monday');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    expect((await outline(page, 0)).slice(0, 2)).toEqual(['[ ] first of Monday', TODAY[0]]);
    expect(await outline(page, 2)).toEqual(['second of Monday']);
    expect(await cursor(page)).toMatchObject({ day: 2, text: 'second of Monday', focused: true });
    await expect(notice(page)).toHaveText('Moved to today');
    await expect(notice(page)).toBeHidden({ timeout: 4000 });

    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    expect((await outline(page, 0)).slice(0, 2)).toEqual(['second of Monday', '[ ] first of Monday']);
    expect(await outline(page, 2)).toEqual(['[ ] ']);

    await page.keyboard.press('ControlOrMeta+z');
    expect(await outline(page, 2)).toEqual(['second of Monday']);
  });

  test('⌘⇧← within today moves to the top, and the caret follows', async ({ page }) => {
    await place(page, 0, 'short', 2);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    expect((await outline(page, 0)).slice(0, 2)).toEqual([TODAY[1], TODAY[0]]);
    expect(await cursor(page)).toMatchObject({ day: 0, text: 'short', offset: 2 });
    await expect(notice(page)).toBeHidden();
    await page.keyboard.press('ControlOrMeta+z');
    expect((await outline(page, 0)).slice(0, 2)).toEqual(TODAY);
  });

  test('⌘⇧← brings every selected bullet, in order', async ({ page }) => {
    await place(page, 2, 'first of Monday');
    await page.keyboard.press('Shift+ArrowDown');
    expect((await cursor(page)).block).toBe(true);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    expect((await outline(page, 0)).slice(0, 3)).toEqual(['[ ] first of Monday', 'second of Monday', TODAY[0]]);
    expect(await outline(page, 2)).toEqual(['[ ] ']);
  });

  test('⌘⇧← on a blank bullet does nothing', async ({ page }) => {
    await place(page, 1, '');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    expect((await outline(page, 0)).slice(0, 2)).toEqual(TODAY);
    expect(await outline(page, 1)).toEqual(['[ ] ']);
  });

  test('a moved bullet keeps its id, created and updated in the saved week', async ({ page }) => {
    const original = WEEK.days['2026-11-30'][0];
    await place(page, 2, 'first of Monday');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    await flush(page);
    const doc = await stored(page, '2026-W49');
    expect(doc.days['2026-12-02'][0]).toEqual(original);
    expect(doc.days['2026-11-30'].map((n) => n.id)).not.toContain(original.id);
  });
});

test.describe('from an older week', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { weeks: { '2026-W49': WEEK, '2026-W48': LAST_WEEK } });
    await page.keyboard.press('ControlOrMeta+BracketLeft');
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
  });

  test('⌘⇧← moves it to the top of today in this week, and out of the old week', async ({ page }) => {
    const original = LAST_WEEK.days['2026-11-25'][0];
    await place(page, 4, 'from last week');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    await expect(notice(page)).toHaveText('Moved to today');
    expect(await outline(page, 4)).toEqual(['[ ] stays behind']);
    expect(await cursor(page)).toMatchObject({ day: 4, text: 'stays behind' }); // still here
    expect((await stored(page, '2026-W49')).days['2026-12-02'][0]).toEqual(original);

    await flush(page);
    expect((await stored(page, '2026-W48')).days['2026-11-25'].map((n) => n.text)).toEqual(['stays behind']);

    await page.keyboard.press('ControlOrMeta+Period');
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    expect((await outline(page, 0)).slice(0, 3)).toEqual(['[ ] from last week', '  its note', TODAY[0]]);
  });

  test('if this week can’t be saved, nothing moves', async ({ page }) => {
    await page.evaluate(() => {
      const store = window.journal.store;
      const put = store.putWeek.bind(store);
      store.putWeek = (id, ...rest) => (id === '2026-W49' ? Promise.reject(new Error('offline')) : put(id, ...rest));
    });
    await place(page, 4, 'from last week');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    await expect(notice(page)).toHaveText(/Not moved/);
    expect(await outline(page, 4)).toEqual(['[ ] from last week', '  its note', '[ ] stays behind']);
    expect((await stored(page, '2026-W49')).days['2026-12-02'][0].text).not.toBe('from last week');
    // It started sliding off the page; it's back where it was, in sight.
    const li = page.locator('li.bullet', { hasText: 'from last week' }).first();
    expect(await li.evaluate((el) => el.getAnimations().length)).toBe(0);
    await expect(li).toBeInViewport();
  });

  test('a bullet leaving for another week slides off the page toward it, then is gone', async ({ page }) => {
    await page.evaluate(() => {
      const store = window.journal.store;
      const put = store.putWeek.bind(store);
      store.putWeek = (...args) => new Promise((ok) => setTimeout(() => ok(put(...args)), 300));
    });
    await place(page, 4, 'from last week');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    const li = page.locator('li.bullet', { hasText: 'from last week' }).first();
    await expect.poll(() => li.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41)).toBeGreaterThan(0);
    await expect(notice(page)).toHaveText('Moved to today');
    expect(await outline(page, 4)).toEqual(['[ ] stays behind']);
  });

  test('someone else saving this week at the same moment: the move goes on top of theirs', async ({ page }) => {
    await page.evaluate(() => {
      const store = window.journal.store;
      const get = store.getWeek.bind(store);
      let once = true;
      store.getWeek = async (id) => {
        const res = await get(id);
        if (id === '2026-W49' && once) { // another device saves between our read and write
          once = false;
          const doc = structuredClone(res.doc);
          doc.days['2026-12-02'][1].text = 'edited elsewhere';
          await store.putWeek(id, doc, res.version);
        }
        return res;
      };
    });
    await place(page, 4, 'from last week');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    await expect(notice(page)).toHaveText('Moved to today');
    const today = (await stored(page, '2026-W49')).days['2026-12-02'].map((n) => n.text);
    expect(today.slice(0, 3)).toEqual(['from last week', TODAY[0].slice(4), 'edited elsewhere']);
    await settle(page);
  });
});

test.describe('next week', () => {
  const NEXT = { schemaVersion: 1, week: '2026-W50', days: { '2026-12-09': [b('[ ] planned for Wednesday')] } };

  test('⌘⇧→ pushes a bullet to the top of next Monday; the caret stays to carry on', async ({ page }) => {
    await seed(page);
    const original = WEEK.days['2026-11-30'][0];
    await place(page, 2, 'first of Monday');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowRight');
    await expect(notice(page)).toHaveText('Moved to next week');
    expect(await outline(page, 2)).toEqual(['second of Monday']);
    expect(await cursor(page)).toMatchObject({ day: 2, text: 'second of Monday', focused: true });
    expect((await stored(page, '2026-W50')).days['2026-12-07']).toEqual([original]);
  });

  test('next week opens (and no further): just Monday plus days with content; ⌘⇧← brings a bullet back', async ({ page }) => {
    await seed(page, { weeks: { '2026-W49': WEEK, '2026-W50': NEXT } });
    await place(page, 0, 'short');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowRight');
    await expect(notice(page)).toHaveText('Moved to next week');

    await page.locator('#next-week').click();
    await expect(page.locator('#week-label')).toHaveText('Dec 7 – 13, 2026');
    await expect(page.locator('#next-week')).toBeDisabled();
    await expect(page.locator('#this-week')).toBeVisible();
    expect(await page.evaluate(() => window.journal.dates())).toEqual(['2026-12-09', '2026-12-07']);
    expect(await outline(page, 1)).toEqual(['[ ] short']);

    await place(page, 1, 'short');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
    await expect(notice(page)).toHaveText('Moved to today');
    expect(await outline(page, 1)).toEqual(['[ ] ']);
    await page.keyboard.press('ControlOrMeta+Period');
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    expect((await outline(page, 0))[0]).toBe('[ ] short');
  });

  test('⌘⇧→ while looking at next week moves the bullet to its Monday, on the page', async ({ page }) => {
    await seed(page, { weeks: { '2026-W49': WEEK, '2026-W50': NEXT }, url: '/#2026-W50' });
    await expect(page.locator('#week-label')).toHaveText('Dec 7 – 13, 2026');
    await place(page, 0, 'planned for Wednesday');
    await page.keyboard.press('ControlOrMeta+Shift+ArrowRight');
    expect(await outline(page, 1)).toEqual(['[ ] planned for Wednesday']);
    expect(await outline(page, 0)).toEqual(['[ ] ']);
  });

  test('a URL two weeks ahead opens this week', async ({ page }) => {
    await seed(page, { url: '/#2026-W51' });
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
  });
});
