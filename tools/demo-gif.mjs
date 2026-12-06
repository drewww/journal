// The animated README headline, on an emulated phone: the app opens in a
// blank task; type a task, add two sub-bullets (indenting with a swipe),
// tap the arrow to collapse them, swipe-and-hold the task off to next week, then hold, drag up and hold to
// bring a task from an earlier day to today. Writes docs/screenshots/demo.gif.
//
//   node tools/demo-gif.mjs        (builds the app first; needs ImageMagick)
//
// A grey dot shows where the finger is. Shared parts: tools/sample-app.mjs.
import { devices } from '@playwright/test';
import { serve, openApp, record, writeGif, pause } from './sample-app.mjs';

const VIEWPORT = { width: 393, height: 490 }; // shown at 320 x 400 in the README

const { base, stop } = await serve(4180);
const { browser, page, touch, cdp } = await openApp(base, { ...devices['Pixel 7'], viewport: VIEWPORT, deviceScaleFactor: 2 });
try {
  const point = async (locator, { atEnd = false } = {}) => {
    const box = await locator.boundingBox();
    return { x: atEnd ? box.x + box.width - 2 : box.x + Math.min(box.width / 2, 90), y: box.y + Math.min(box.height / 2, 11) };
  };
  async function tap(locator, opts) {
    const { x, y } = await point(locator, opts);
    await touch('touchStart', x, y);
    await pause(120);
    await touch('touchEnd');
  }
  // A finger drag by (dx, dy) over `ms`, after resting `rest` ms (a hold),
  // then staying down for `hold` ms.
  async function drag(locator, { dx = 0, dy = 0, rest = 0, ms = 260, hold = 0 }) {
    const { x, y } = await point(locator);
    await touch('touchStart', x, y);
    if (rest) await pause(rest);
    const steps = 12;
    for (let i = 1; i <= steps; i++) { await touch('touchMove', x + (dx * i) / steps, y + (dy * i) / steps); await pause(ms / steps); }
    if (hold) await pause(hold);
    await touch('touchEnd');
  }
  const type = (text) => page.keyboard.type(text, { delay: 75 });
  const day = (n) => page.locator('.day').nth(n);
  const bulletP = (text) => page.locator('li.bullet p', { hasText: text });

  const frames = await record(cdp, async () => {
    // 1. Opening lands in a blank task at the top of today: just type.
    await type('Plan the team offsite');
    await pause(500);
    // 2. Two sub-bullets: Enter, swipe right to indent, type; Enter, type.
    await page.keyboard.press('Enter');
    await pause(400);
    await drag(day(0).locator('li.bullet').nth(1), { dx: 90 });
    await pause(500);
    await type('Pick a venue');
    await pause(300);
    await page.keyboard.press('Enter');
    await pause(300);
    await type('Draft the agenda');
    await pause(900);
    // 3. Tap the arrow beside the task: its sub-bullets fold away.
    await tap(day(0).locator('li.bullet[data-parent="true"] > .disclosure').first());
    await pause(1300);
    // 4. Back up to the task, then swipe right and hold: off to next week.
    await tap(bulletP('Plan the team offsite'));
    await pause(700);
    await drag(bulletP('Plan the team offsite'), { dx: 90, hold: 1100 });
    await pause(1500);
    // 5. A task from Wednesday: tap into it, then (pressing on another line)
    // hold, drag up and keep holding: it comes to the top of today.
    const wednesday = bulletP('consider how to resolve auth');
    await tap(wednesday);
    await pause(700);
    await drag(bulletP('Wants more ownership'), { dy: -120, rest: 500, ms: 300, hold: 1100 });
    await pause(1200);
  });
  writeGif(frames, 'docs/screenshots/demo.gif', { width: 640 });
} finally {
  await browser.close();
  stop();
}
