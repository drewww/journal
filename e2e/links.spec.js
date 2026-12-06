// Links: paste a URL over selected text, stored as <a href>, a click opens.
import { test, expect } from '@playwright/test';

import { WEEK, b, seed, place, outline, click, settle, cursor } from './fixture.js';

/** Paste plain text into the focused editor. */
const paste = (page, text) => page.evaluate((txt) => {
  const dt = new DataTransfer();
  dt.setData('text/plain', txt);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, text);

const stored = (page) => page.evaluate(async () => {
  const { doc } = await window.journal.store.getWeek('2026-W49');
  return doc.days['2026-11-30'].map((n) => n.text);
});

test('pasting a URL over selected text links it, and it is saved', async ({ page }) => {
  await seed(page);
  await place(page, 2, 'first of Monday', 0);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
  await settle(page); // let ProseMirror see the native selection
  await paste(page, 'https://example.com/a?b=1&c=2');

  expect(await outline(page, 2)).toEqual(['[ ] first of Monday', 'second of Monday']);
  const a = page.locator('.day').nth(2).locator('a');
  await expect(a).toHaveText('first');
  await expect(a).toHaveAttribute('href', 'https://example.com/a?b=1&c=2');

  // Typing right after the link doesn't extend it.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('!');
  await expect(a).toHaveText('first');

  await expect.poll(() => stored(page)).toEqual([
    '<a href="https://example.com/a?b=1&amp;c=2">first</a>! of Monday',
    'second of Monday',
  ]);
});

test('pasting a URL with no selection inserts it as a link; other text pastes plain', async ({ page }) => {
  await seed(page);
  await place(page, 2, 'second of Monday', 7);
  await paste(page, 'https://x.test');
  await expect(page.locator('.day').nth(2).locator('a')).toHaveText('https://x.test');
  await paste(page, ' not a url ');
  expect((await outline(page, 2))[1]).toBe('second https://x.test not a url of Monday');
  await expect(page.locator('.day').nth(2).locator('a')).toHaveText('https://x.test');
});

test('stored links render, and a click opens one without moving the caret', async ({ page, browserName }) => {
  const week = structuredClone(WEEK);
  week.days['2026-11-30'] = [b('read <a href="https://example.com/">the docs</a> today')];
  await seed(page, { weeks: { '2026-W49': week } });
  await page.evaluate(() => {
    window.__opened = [];
    window.open = (url) => { window.__opened.push(url); return null; };
  });
  const a = page.locator('.day').nth(2).locator('a');
  await expect(a).toHaveText('the docs');

  await place(page, 0, 'short', 2);
  const before = await cursor(page);
  await click(a, browserName);
  expect(await page.evaluate(() => window.__opened)).toEqual(['https://example.com/']);
  expect(page.url()).not.toContain('example.com');
  const after = await cursor(page);
  expect([after.day, after.id, after.offset]).toEqual([before.day, before.id, before.offset]);
});
