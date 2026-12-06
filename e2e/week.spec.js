// The week page around the editors: navigation, URL, saving, conflicts,
// midnight rollover, export. Clock fixed at Wed 2026-12-02 10:00 PT unless noted.
import { test, expect } from '@playwright/test';
import { seed, place, outline, click, b, WEEK } from './fixture.js';

const dates = (page) => page.evaluate(() => window.journal.dates());
const status = (page) => page.locator('#status');
const storedText = (page, week, date, i = 0) => page.evaluate(async ([w, d, n]) =>
  (await window.journal.store.getWeek(w)).doc?.days[d]?.[n]?.text, [week, date, i]);

const LAST_WEEK = { schemaVersion: 1, week: '2026-W48', days: { '2026-11-25': [b('[ ] something from last week')] } };

test.describe('opening and navigating', () => {
  test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W48': LAST_WEEK } }));

  test('opens on this week: today at the top, back to Monday', async ({ page }) => {
    expect(await dates(page)).toEqual(['2026-12-02', '2026-12-01', '2026-11-30']);
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    await expect(page.locator('.day-header').first()).toHaveAttribute('data-today', '');
    await expect(page.locator('#next-week')).toBeEnabled(); // next week, and no further
    await expect(page.locator('#this-week')).toBeHidden();
    expect(new URL(page.url()).hash).toBe('');
  });

  test('previous week shows all seven days and puts the week in the URL', async ({ page, browserName }) => {
    await click(page.locator('#prev-week'), browserName);
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    expect(await dates(page)).toEqual(['2026-11-29', '2026-11-28', '2026-11-27', '2026-11-26', '2026-11-25', '2026-11-24', '2026-11-23']);
    expect(await outline(page, 4)).toEqual(['[ ] something from last week']);
    expect(new URL(page.url()).hash).toBe('#2026-W48');
    await expect(page.locator('#next-week')).toBeEnabled();
    await expect(page.locator('#this-week')).toBeVisible();
  });

  test('back/forward and reload follow the URL', async ({ page, browserName }) => {
    await click(page.locator('#prev-week'), browserName);
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    await page.goBack();
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    await page.goForward();
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    await page.reload();
    await page.waitForFunction(() => window.journal?.page);
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
  });

  test('"This week" returns and clears the URL', async ({ page, browserName }) => {
    await click(page.locator('#prev-week'), browserName);
    await click(page.locator('#prev-week'), browserName);
    await expect(page.locator('#week-label')).toHaveText('Nov 16 – 22, 2026');
    await click(page.locator('#this-week'), browserName);
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    expect(new URL(page.url()).hash).toBe('');
  });

  test('a future or malformed week in the URL opens this week', async ({ page }) => {
    for (const hash of ['#2026-W51', '#nonsense']) { // past next week, or not a week
      await page.goto(`/${hash}`);
      await page.waitForFunction(() => window.journal?.page);
      await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    }
  });

  test('⌘[ ⌘] ⌘. work while typing in a bullet', async ({ page }) => {
    await place(page, 0, 'short', 2);
    await page.keyboard.press('ControlOrMeta+BracketLeft');
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    await page.keyboard.press('ControlOrMeta+BracketLeft');
    await expect(page.locator('#week-label')).toHaveText('Nov 16 – 22, 2026');
    await page.keyboard.press('ControlOrMeta+BracketRight');
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    await page.keyboard.press('ControlOrMeta+Period');
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    await page.keyboard.press('ControlOrMeta+BracketRight'); // next week…
    await expect(page.locator('#week-label')).toHaveText('Dec 7 – 13, 2026');
    await page.keyboard.press('ControlOrMeta+BracketRight'); // …and no further
    await expect(page.locator('#week-label')).toHaveText('Dec 7 – 13, 2026');
    await expect(page.locator('#next-week')).toBeDisabled();
  });

  test('edits are saved when navigating away, and are there on return', async ({ page }) => {
    await place(page, 0, 'short', 5);
    await page.keyboard.type(' and sweet');
    await page.keyboard.press('ControlOrMeta+BracketLeft'); // leaves immediately, before the debounce
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    expect(await storedText(page, '2026-W49', '2026-12-02', 1)).toBe('short and sweet');
    await page.keyboard.press('ControlOrMeta+Period');
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    expect((await outline(page, 0))[1]).toBe('[ ] short and sweet');
  });
});

const openMenu = async (page, browserName) => {
  await click(page.locator('#menu-toggle'), browserName);
  await expect(page.locator('#menu')).toBeVisible();
};

test.describe('layout', () => {
  test.beforeEach(({ page }) => seed(page));

  test('no top bar: the page starts with the week, status and menu sit in the dock at the bottom', async ({ page }) => {
    const nav = await page.locator('.weeknav').boundingBox();
    expect(nav.y).toBeLessThan(40);
    const dock = await page.locator('.dock').boundingBox();
    expect(dock.y + dock.height).toBeGreaterThan(800 - 30);
    for (const id of ['#status', '#shortcuts-toggle', '#menu-toggle']) {
      await expect(page.locator(`.dock ${id}`)).toBeVisible();
    }
    await expect(page.locator('#status')).toHaveText('Saved');
    expect(nav.height).toBeLessThanOrEqual(24); // a small week header
    const firstDay = await page.locator('.day-header').first().boundingBox();
    expect(firstDay.y - (nav.y + nav.height)).toBeLessThanOrEqual(14); // close under it
    // Between days: 1em (the text size), from the last line of a day to the next day's header.
    const lastLine = await page.locator('.day').nth(0).locator('.ProseMirror p').last().boundingBox();
    const nextDay = await page.locator('.day').nth(1).locator('.day-header').boundingBox();
    const em = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.day')).fontSize));
    expect(Math.abs(nextDay.y - (lastLine.y + lastLine.height) - em)).toBeLessThanOrEqual(1);
  });

  test('the menu holds export and shortcuts; Escape closes it', async ({ page, browserName }) => {
    const menu = page.locator('#menu');
    await expect(menu).toBeHidden();
    await openMenu(page, browserName);
    for (const name of ['Export everything (JSON)', 'Export everything (Markdown)', 'Keyboard shortcuts']) {
      await expect(menu.getByRole('menuitem', { name })).toBeVisible();
    }
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeHidden(); // in-memory store: no account
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });
});

test.describe('shortcut list', () => {
  test.beforeEach(({ page }) => seed(page));

  test('⌘/ shows the shortcuts and Escape closes them', async ({ page }) => {
    await place(page, 0, 'short', 2);
    await page.keyboard.press('ControlOrMeta+Slash');
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Day below (older)');
    await expect(dialog).toContainText('Back to this week');
    await expect(dialog.locator('h3').last()).toHaveText('Touch gestures'); // last on a laptop
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('the ? button and the menu item open it too', async ({ page, browserName }) => {
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await click(page.locator('#shortcuts-toggle'), browserName);
    await expect(dialog).toBeVisible();
    await click(dialog.getByRole('button', { name: 'Close' }), browserName);
    await expect(dialog).toBeHidden();
    await openMenu(page, browserName);
    await click(page.locator('#shortcuts-link'), browserName);
    await expect(dialog).toBeVisible();
    await expect(page.locator('#menu')).toBeHidden(); // choosing an item closes the menu
  });
});

test.describe('moving between days', () => {
  test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W48': LAST_WEEK } }));
  const where = (page) => page.evaluate(() => {
    const c = window.journal.cursor();
    return [window.journal.dates()[c.day], c.offset];
  });

  test('⌘⌥↓ goes down a day (older), into last week at the bottom', async ({ page }) => {
    await place(page, 0, 'short', 3);
    await page.keyboard.press('ControlOrMeta+Alt+ArrowDown');
    expect(await where(page)).toEqual(['2026-12-01', 0]);
    await page.keyboard.press('ControlOrMeta+Alt+ArrowDown');
    expect(await where(page)).toEqual(['2026-11-30', 0]);
    await page.keyboard.press('ControlOrMeta+Alt+ArrowDown');
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    expect(await where(page)).toEqual(['2026-11-29', 0]); // top (newest) day of last week
  });

  test('⌘⌥↑ goes up a day (newer), into the next week at the top, and stops at today', async ({ page }) => {
    await page.goto('/#2026-W48');
    await page.waitForFunction(() => window.journal?.page);
    await page.evaluate(() => window.journal.page.focusDay(0));
    await page.keyboard.press('ControlOrMeta+Alt+ArrowUp');
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    expect(await where(page)).toEqual(['2026-11-30', 0]); // bottom (oldest) day of this week
    await page.keyboard.press('ControlOrMeta+Alt+ArrowUp');
    await page.keyboard.press('ControlOrMeta+Alt+ArrowUp');
    expect(await where(page)).toEqual(['2026-12-02', 0]);
    await page.keyboard.press('ControlOrMeta+Alt+ArrowUp'); // nothing newer than today
    expect(await where(page)).toEqual(['2026-12-02', 0]);
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
  });
});

test.describe('typing always lands somewhere visible', () => {
  test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W48': LAST_WEEK } }));

  const focused = (page) => page.evaluate(() => {
    const c = window.journal.cursor();
    return { focused: c.focused, date: window.journal.dates()[c.day], offset: c.offset };
  });
  /** Is the caret in view: below the window's top and above the dock? */
  // (ProseMirror's coordinates: the DOM selection's rect is all zeros in an empty bullet.)
  const caretVisible = (page) => page.evaluate(() => {
    const view = window.journal.page.activeView();
    const r = view.coordsAtPos(view.state.selection.head);
    const dock = document.querySelector('.dock').getBoundingClientRect().top;
    return r.top >= 0 && r.bottom <= dock;
  });

  test('after every way of switching weeks, the cursor is at the top day, in view', async ({ page, browserName }) => {
    const top = async (date) => {
      await expect.poll(() => focused(page)).toEqual({ focused: true, date, offset: 0 });
      expect(await caretVisible(page)).toBe(true);
    };
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); // start scrolled away
    await click(page.locator('#prev-week'), browserName); // button
    await top('2026-11-29');
    await page.keyboard.press('ControlOrMeta+BracketRight'); // shortcut
    await top('2026-12-02');
    await page.goBack(); // history
    await top('2026-11-29');
    await click(page.locator('#this-week'), browserName); // "This week"
    await top('2026-12-02');
  });

  test('typing right after switching weeks goes into that week', async ({ page, browserName }) => {
    await click(page.locator('#prev-week'), browserName);
    await expect.poll(() => focused(page)).toMatchObject({ focused: true });
    await page.keyboard.type('sunday note');
    expect(await outline(page, 0)).toEqual(['[ ] sunday note']);
  });

  test('if focus wandered off, typing goes back to where you were and scrolls there', async ({ page }) => {
    await place(page, 0, 'short', 5);
    await page.evaluate(() => {
      document.activeElement.blur();
      window.scrollTo(0, document.body.scrollHeight);
    });
    await page.keyboard.type('!');
    expect((await outline(page, 0))[1]).toBe('[ ] short!');
    expect(await caretVisible(page)).toBe(true);
  });

  /** px from an element's bottom edge to the dock's top (negative = hidden under the dock). */
  const aboveDock = (page, selector, i) => page.evaluate(([sel, n]) =>
    document.querySelector('.dock').getBoundingClientRect().top
      - document.querySelectorAll(sel)[n].getBoundingClientRect().bottom, [selector, i]);

  test('arrowing down into a line hidden under the dock scrolls it out from under the dock', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 320 }); // short window, so the page scrolls
    await place(page, 2, 'first of Monday', 3);
    // Scroll so the line below the caret sits under the dock.
    await page.evaluate(() => {
      const target = [...document.querySelectorAll('.day')][2].querySelectorAll('li.bullet p')[1];
      const dock = document.querySelector('.dock').getBoundingClientRect().top;
      window.scrollBy(0, target.getBoundingClientRect().top - dock - 4);
    });
    expect(await aboveDock(page, '.day:nth-of-type(3) li.bullet p', 1)).toBeLessThan(0); // setup worked
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => page.evaluate(() => window.journal.cursor().text)).toBe('second of Monday');
    expect(await caretVisible(page)).toBe(true);
  });

  test('jumping to a day shows its header fully, at the top of the window', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 320 });
    await place(page, 0, 'short', 0);
    // Scroll Tuesday's header just out of view above (extra room below so the page can scroll that far).
    await page.evaluate(() => {
      document.querySelector('#week').style.paddingBottom = '100vh';
      const header = document.querySelectorAll('.day-header')[1];
      window.scrollTo(0, header.getBoundingClientRect().top + window.scrollY + 40);
    });
    const headerTop = () => page.evaluate(() => document.querySelectorAll('.day-header')[1].getBoundingClientRect().top);
    expect(await headerTop()).toBeLessThan(0); // setup: header scrolled away above
    await page.keyboard.press('ControlOrMeta+Alt+ArrowDown');
    expect(await headerTop()).toBeGreaterThanOrEqual(0);
    expect(await caretVisible(page)).toBe(true);
  });

  test('a button keeping focus does not swallow typing', async ({ page, browserName }) => {
    await place(page, 0, 'short', 5);
    await page.locator('#shortcuts-toggle').focus(); // e.g. after clicking it
    await page.keyboard.type('?');
    expect((await outline(page, 0))[1]).toBe('[ ] short?');
  });

  test('after "Load theirs" the cursor is back in the page', async ({ page, browserName }) => {
    await page.evaluate(async () => {
      const s = window.journal.store;
      const { doc, version } = await s.getWeek('2026-W49');
      doc.days['2026-12-02'][1].text = 'phone';
      await s.putWeek('2026-W49', doc, version);
    });
    await place(page, 0, 'short', 5);
    await page.keyboard.type('x');
    await expect(page.locator('#conflict')).toBeVisible({ timeout: 4000 });
    await click(page.getByRole('button', { name: 'Load theirs' }), browserName);
    await expect.poll(() => focused(page)).toEqual({ focused: true, date: '2026-12-02', offset: 0 });
  });
});

test.describe('saving', () => {
  test.beforeEach(({ page }) => seed(page));

  test('saves after a pause in typing and shows it', async ({ page }) => {
    await expect(status(page)).toHaveAttribute('data-status', 'saved');
    await place(page, 0, 'short', 5);
    await page.keyboard.type('!');
    await expect(status(page)).toHaveAttribute('data-status', 'dirty');
    await expect(status(page)).toHaveAttribute('data-status', 'saved', { timeout: 4000 });
    expect(await storedText(page, '2026-W49', '2026-12-02', 1)).toBe('short!');
  });

  test('a network failure shows, retries, and keeps the edit', async ({ page }) => {
    await page.evaluate(() => window.journal.store.failNext(1));
    await place(page, 0, 'short', 5);
    await page.keyboard.type('?');
    await expect(status(page)).toHaveAttribute('data-status', 'error', { timeout: 4000 });
    await expect(status(page)).toHaveText('Not saved — retrying');
    await expect(status(page)).toHaveAttribute('data-status', 'saved', { timeout: 6000 });
    expect(await storedText(page, '2026-W49', '2026-12-02', 1)).toBe('short?');
  });

  test("won't navigate away from edits that can't be saved", async ({ page }) => {
    await page.evaluate(() => window.journal.store.failNext(100));
    await place(page, 0, 'short', 5);
    await page.keyboard.type('!!');
    await page.keyboard.press('ControlOrMeta+BracketLeft');
    await expect(status(page)).toHaveAttribute('data-status', 'error');
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    expect(new URL(page.url()).hash).toBe('');
    expect((await outline(page, 0))[1]).toBe('[ ] short!!');
  });
});

test.describe('conflicts', () => {
  test.beforeEach(({ page }) => seed(page));

  /** Another device saves this week, then we edit and save. */
  async function conflict(page) {
    await page.evaluate(async () => {
      const s = window.journal.store;
      const { doc, version } = await s.getWeek('2026-W49');
      doc.days['2026-12-02'][1].text = 'edited on the phone';
      await s.putWeek('2026-W49', doc, version);
    });
    await place(page, 0, 'short', 5);
    await page.keyboard.type(' (laptop)');
    await expect(page.locator('#conflict')).toBeVisible({ timeout: 4000 });
    await expect(status(page)).toHaveAttribute('data-status', 'conflict');
  }

  test('"Load theirs" replaces the page with the other device\'s version', async ({ page, browserName }) => {
    await conflict(page);
    await click(page.getByRole('button', { name: 'Load theirs' }), browserName);
    expect((await outline(page, 0))[1]).toBe('[ ] edited on the phone');
    await expect(page.locator('#conflict')).toBeHidden();
    await expect(status(page)).toHaveAttribute('data-status', 'saved');
    // later edits save normally on top of theirs
    await place(page, 0, 'edited on the phone', 0);
    await page.keyboard.type('+');
    await expect(status(page)).toHaveAttribute('data-status', 'saved', { timeout: 4000 });
    expect(await storedText(page, '2026-W49', '2026-12-02', 1)).toBe('+edited on the phone');
  });

  test('"Keep mine" overwrites theirs', async ({ page, browserName }) => {
    await conflict(page);
    await click(page.getByRole('button', { name: 'Keep mine' }), browserName);
    await expect(status(page)).toHaveAttribute('data-status', 'saved');
    await expect(page.locator('#conflict')).toBeHidden();
    expect(await storedText(page, '2026-W49', '2026-12-02', 1)).toBe('short (laptop)');
  });
});

test.describe('midnight rollover', () => {
  const comeBack = (page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

  test('a new day appears at the top when you come back after midnight', async ({ page }) => {
    await seed(page, { now: '2026-12-03T07:59:00Z' }); // Wed 23:59 PT
    expect((await dates(page))[0]).toBe('2026-12-02');
    await place(page, 0, 'short', 5);
    await page.keyboard.type(' (before midnight)');
    await page.clock.setFixedTime(new Date('2026-12-03T08:01:00Z')); // Thu 00:01 PT
    await comeBack(page);
    await expect.poll(() => dates(page)).toEqual(['2026-12-03', '2026-12-02', '2026-12-01', '2026-11-30']);
    await expect(page.locator('.day-header').first()).toHaveAttribute('data-today', '');
    expect((await outline(page, 1))[1]).toBe('[ ] short (before midnight)'); // saved, then reloaded
  });

  test('crossing Sunday night moves on to the new week', async ({ page }) => {
    await seed(page, { now: '2026-12-07T07:59:00Z' }); // Sun 23:59 PT
    await expect(page.locator('#week-label')).toHaveText('Nov 30 – Dec 6, 2026');
    await page.clock.setFixedTime(new Date('2026-12-07T08:01:00Z')); // Mon 00:01 PT
    await comeBack(page);
    await expect(page.locator('#week-label')).toHaveText('Dec 7 – 13, 2026');
    expect(await dates(page)).toEqual(['2026-12-07']);
  });

  test('viewing an older week stays put; "This week" then means the new week', async ({ page, browserName }) => {
    await seed(page, { now: '2026-12-07T07:59:00Z', url: '/#2026-W48' });
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    await page.clock.setFixedTime(new Date('2026-12-07T08:01:00Z'));
    await comeBack(page);
    await expect(page.locator('#week-label')).toHaveText('Nov 23 – 29, 2026');
    await click(page.locator('#this-week'), browserName);
    await expect(page.locator('#week-label')).toHaveText('Dec 7 – 13, 2026');
  });
});

test.describe('export', () => {
  test.beforeEach(({ page }) => seed(page, { weeks: { '2026-W49': WEEK, '2026-W48': LAST_WEEK } }));

  test('JSON contains every week, including unsaved edits', async ({ page, browserName }) => {
    await place(page, 0, 'short', 5);
    await page.keyboard.type(' (fresh)');
    const download = page.waitForEvent('download');
    await openMenu(page, browserName);
    await click(page.locator('#export-json'), browserName);
    const file = await download;
    expect(file.suggestedFilename()).toBe('journal-export-2026-12-02.json');
    const data = JSON.parse(await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString()));
    expect(data.format).toBe('journal-export');
    expect(data.weeks.map((w) => w.id)).toEqual(['2026-W49', '2026-W48']);
    expect(data.weeks[0].doc.days['2026-12-02'][1].text).toBe('short (fresh)');
  });

  test('Markdown is readable', async ({ page, browserName }) => {
    const download = page.waitForEvent('download');
    await openMenu(page, browserName);
    await click(page.locator('#export-md'), browserName);
    const md = await (await (await download).createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
    expect(md).toContain('# 2026-W49 · Nov 30 – Dec 6, 2026');
    expect(md).toContain('## Wednesday, Dec 2');
    expect(md).toContain('- [ ] short');
    expect(md).toContain('# 2026-W48');
  });
});

test.describe('colors', () => {
  // The clock's 10:00 Pacific is daytime there.
  test.use({ timezoneId: 'America/Los_Angeles' });
  const theme = (page) => page.evaluate(() => document.documentElement.dataset.theme);

  test('follow the time of day', async ({ page }) => {
    await seed(page);
    expect(await theme(page)).toBe('day');
    await seed(page, { now: '2026-12-03T03:00:00Z' }); // 19:00 Pacific
    expect(await theme(page)).toBe('dusk');
    await seed(page, { now: '2026-12-03T07:00:00Z' }); // 23:00 Pacific
    expect(await theme(page)).toBe('night');
  });

  test('the menu picks one, which sticks across reloads, until Auto', async ({ page, browserName }) => {
    await seed(page);
    await click(page.locator('#menu-toggle'), browserName);
    const night = page.getByRole('menuitemradio', { name: 'Night' });
    await expect(page.getByRole('menuitemradio', { name: 'Auto' })).toHaveAttribute('aria-checked', 'true');
    await click(night, browserName);
    expect(await theme(page)).toBe('night');
    await expect(night).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#menu')).toBeVisible(); // stays open to show the change

    await page.reload();
    await page.waitForFunction(() => window.journal?.page);
    expect(await theme(page)).toBe('night');
    await click(page.locator('#menu-toggle'), browserName);
    await click(page.getByRole('menuitemradio', { name: 'Auto' }), browserName);
    expect(await theme(page)).toBe('day');
  });
});
