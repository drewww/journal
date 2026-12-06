// Screenshots for the README, from the built app with a made-up sample week
// (never real data). Writes docs/screenshots/*.png. The animated headline
// is tools/demo-gif.mjs.
//
//   node tools/screenshots.mjs        (builds the app first)
//
// The app runs on its in-memory store (window.__JOURNAL_SEED__), with the
// clock fixed on a Thursday so "today" and the week are always the same.
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { NOW, WEEKS } from './sample-journal.mjs';

const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const PORT = 4179;

// Build first (with the default time zone, so the sample week's "today" holds).
execFileSync('npx', ['vite', 'build'], { stdio: 'ignore', env: { ...process.env, JOURNAL_TEST: '1' } });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
  if (i > 100) throw new Error('vite preview did not start');
  await new Promise((r) => setTimeout(r, 100));
}
mkdirSync(OUT, { recursive: true });

async function open(browserType, contextOptions, { hash = '' } = {}) {
  const browser = await browserType.launch();
  const context = await browser.newContext({ ...contextOptions, colorScheme: 'light' });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript((weeks) => { window.__JOURNAL_SEED__ = weeks; }, WEEKS);
  await page.goto(`${base}/${hash}`);
  await page.waitForSelector('.ProseMirror');
  await page.waitForTimeout(300);
  return { browser, page };
}

const shots = [];
const shot = async (page, name) => {
  await page.screenshot({ path: `${OUT}${name}.png` });
  shots.push(name);
};

try {
  // Desktop: this week, caret in today's first bullet.
  {
    const { browser, page } = await open(chromium, { viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2 });
    await shot(page, 'desktop-week');
    await page.keyboard.press('ControlOrMeta+Slash');
    await page.waitForTimeout(200);
    await shot(page, 'desktop-shortcuts');
    await browser.close();
  }
  console.log(`Wrote ${shots.map((s) => `docs/screenshots/${s}.png`).join(', ')}`);
} finally {
  server.kill();
}
