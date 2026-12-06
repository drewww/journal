// The README's calendar GIFs (docs/thinking/calendar.md):
//   docs/screenshots/calendar-desktop.gif  click the dates, scrub across the
//     weeks (the days and the readout follow the pointer), open an older week
//   docs/screenshots/calendar-phone.gif    tap the dates, the page shrinks
//     into the week strip, flick back through the weeks, tap one to open it
//
//   node tools/calendar-gifs.mjs [desktop|phone]   (builds the app first;
//                                                  needs ImageMagick)
//
// Shared parts (sample journal, recording): tools/sample-app.mjs.
import { devices } from '@playwright/test';
import { serve, openApp, record, writeGif, pause } from './sample-app.mjs';

const { base, stop } = await serve(4182);
try {
  const only = process.argv[2];
  if (!only || only === 'desktop') await desktop();
  if (!only || only === 'phone') await phone();
} finally {
  stop();
}

async function desktop() {
  const { browser, page, cdp } = await openApp(base, { viewport: { width: 800, height: 720 }, deviceScaleFactor: 2 });
  try {
    const center = async (locator, fx = 0.5) => {
      const box = await locator.boundingBox();
      return { x: box.x + box.width * fx, y: box.y + box.height / 2 };
    };
    const glide = async (locator, { fx, steps = 18, ms = 500 } = {}) => {
      const { x, y } = await center(locator, fx);
      await page.mouse.move(x, y, { steps });
      await pause(ms);
    };
    const tile = (id) => page.locator(`.cal-week[data-week="${id}"]`);
    await page.mouse.move(560, 420);

    const frames = await record(cdp, async () => {
      await glide(page.locator('#week-label'), { ms: 400 });
      await page.mouse.down();
      await page.mouse.up();
      await pause(900);
      // Scrub along December into the future: the days and readout follow.
      await glide(tile('2026-W49'), { fx: 0.3, ms: 600 });
      for (const id of ['2026-W50', '2026-W51', '2026-W52', '2026-W53']) await glide(tile(id), { fx: 0.55, steps: 10, ms: 450 });
      await glide(tile('2026-W53'), { fx: 0.9, steps: 8, ms: 700 });
      // Up into the autumn: weeks with writing are shaded. Open one.
      await glide(tile('2026-W45'), { steps: 14, ms: 500 });
      await glide(tile('2026-W42'), { steps: 14, ms: 900 });
      await page.mouse.down();
      await page.mouse.up();
      await pause(1600);
    });
    writeGif(frames, 'docs/screenshots/calendar-desktop.gif', { width: 800 });
  } finally {
    await browser.close();
  }
}

async function phone() {
  const { browser, page, cdp, touch } = await openApp(base, { ...devices['Pixel 7'], viewport: { width: 393, height: 700 }, deviceScaleFactor: 2 });
  try {
    const tap = async (locator) => {
      const box = await locator.boundingBox();
      await touch('touchStart', box.x + box.width / 2, box.y + Math.min(box.height / 2, 14));
      await pause(120);
      await touch('touchEnd');
    };
    // A flick across the strip: quick, so it carries on with momentum.
    const flick = async (dx, { y = 420, ms = 140 } = {}) => {
      const x = dx > 0 ? 60 : 333;
      await touch('touchStart', x, y);
      const steps = 8;
      for (let i = 1; i <= steps; i++) { await touch('touchMove', x + (dx * i) / steps, y); await pause(ms / steps); }
      await touch('touchEnd');
    };
    const centered = page.locator('.ws-card[data-center]');

    const frames = await record(cdp, async () => {
      await page.evaluate(() => document.activeElement?.blur()); // no keyboard in the way
      await pause(500);
      await tap(page.locator('#week-label'));
      await pause(1600);
      await flick(220, { ms: 220 }); // gently: last week
      await pause(1400);
      await flick(270); // a flick: several weeks back
      await pause(2000);
      await tap(centered);
      await pause(1800);
    });
    writeGif(frames, 'docs/screenshots/calendar-phone.gif', { width: 393 * 2 * 0.8 });
  } finally {
    await browser.close();
  }
}
