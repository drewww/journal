// Screenshots for the README, from the built app on the made-up sample
// journal (never real data). Writes docs/screenshots/*.png. The GIFs are
// tools/demo-gif.mjs and tools/calendar-gifs.mjs; shared parts are in
// tools/sample-app.mjs.
//
//   node tools/screenshots.mjs        (builds the app first)
import { serve, openApp } from './sample-app.mjs';

const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;

const { base, stop } = await serve(4179);
try {
  // Desktop: this week, caret in today's first bullet; then the shortcut list.
  const { browser, page } = await openApp(base, { viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2 });
  try {
    await page.screenshot({ path: `${OUT}desktop-week.png` });
    await page.keyboard.press('ControlOrMeta+Slash');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}desktop-shortcuts.png` });
  } finally {
    await browser.close();
  }
  console.log('Wrote docs/screenshots/desktop-week.png, docs/screenshots/desktop-shortcuts.png');
} finally {
  stop();
}
