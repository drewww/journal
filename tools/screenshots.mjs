// Screenshots for the README, from the built app with a made-up sample week
// (never real data). Writes docs/screenshots/*.png.
//
//   node tools/screenshots.mjs        (builds the app first)
//
// The app runs on its in-memory store (window.__JOURNAL_SEED__), with the
// clock fixed on a Thursday so "today" and the week are always the same.
import { chromium, webkit, devices } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const PORT = 4179;
const NOW = '2026-12-03T17:30:00Z'; // Thu Dec 3, 9:30 am Pacific

// ---------------------------------------------------------------------------
// Sample journal

let n = 0;
const T = '2026-12-01T00:00:00.000Z';
/** "[ ] task", "[x] done", or a plain note; children as an array. */
function b(label, children = []) {
  let kind = 'note';
  let text = label;
  if (label.startsWith('[ ] ')) { kind = 'open'; text = label.slice(4); }
  if (label.startsWith('[x] ')) { kind = 'done'; text = label.slice(4); }
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return { id: `s${++n}`, kind, text: esc, created: T, updated: T, completed: kind === 'done' ? T : null, children };
}

const THIS_WEEK = {
  schemaVersion: 1,
  week: '2026-W49',
  days: {
    '2026-12-03': [
      b('[ ] Draft the Q1 planning doc', [
        b('Check notes from staff meeting for potential goals'),
        b('[ ] Merge infra OKR expectations'),
      ]),
      b('[x] Review the onboarding design proposal'),
      b('[ ] Book flights for the offsite'),
      b('Meet with Ella', [
        b('Share feedback from finance about forecasting updates'),
        b('brainstorm potential projects'),
      ]),
      b('[ ] reschedule haircut'),
    ],
    '2026-12-02': [
      b('[x] Share vision doc with eng LT'),
      b('[ ] consider how to resolve auth / services scope disagreement', [
        b('Wants more ownership of the API work'),
        b('Been on migrations for months'),
      ]),

    ],
    '2026-12-01': [
      b('[x] Order groceries'),
      b('[x] School pickup today'),
      b('Idea: change to async slack standup'),
    ],
    '2026-11-30': [
      b('[x] Send team note', [
        b('Focus: planning doc, offsite logistics, hiring loop'),
      ]),
    ],
  },
};

const LAST_WEEK = {
  schemaVersion: 1,
  week: '2026-W48',
  days: {
    '2026-11-29': [b('[x] Long run, 10k'), b('Slow week ahead. Good time to finally write things down.')],
    '2026-11-28': [b('[x] Farmers market'), b('[ ] Fix the bike brakes', [b('Pads are fine, it’s the cable')])],
    '2026-11-27': [b('[x] Send the offsite agenda'), b('[ ] Clean out the garage')],
    '2026-11-26': [b('Thanksgiving: quiet day, long walk')],
    '2026-11-24': [
      b('[x] Quarterly numbers to finance'),
      b('[x] Draft the hiring plan', [b('Two engineers, one designer'), b('[x] Share with the leads')]),
      b('[ ] Try the new standup format'),
    ],
    '2026-11-23': [b('[x] Plan the week'), b('[x] Car service')],
  },
};

// ---------------------------------------------------------------------------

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
  await page.addInitScript((weeks) => { window.__JOURNAL_SEED__ = weeks; }, { '2026-W49': THIS_WEEK, '2026-W48': LAST_WEEK });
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
  // Desktop, zoomed in: a phone-sized slice of the same page (393 x 659 CSS px
  // at 3x, so 1179 x 1977 like the phone shots), for the README's top pair.
  {
    const { browser, page } = await open(chromium, { viewport: { width: 1100, height: 760 }, deviceScaleFactor: 3 });
    const left = await page.locator('.ProseMirror').first().evaluate((el) => el.getBoundingClientRect().left);
    await page.screenshot({ path: `${OUT}desktop-week-crop.png`, clip: { x: Math.round(left) - 24, y: 0, width: 393, height: 659 } });
    shots.push('desktop-week-crop');
    await browser.close();
  }
  // Phone: this week, and last week.
  {
    const phone = devices['iPhone 15'];
    const { browser, page } = await open(webkit, phone);
    await shot(page, 'phone-week');
    await browser.close();
    const prev = await open(webkit, phone, { hash: '#2026-W48' });
    await shot(prev.page, 'phone-last-week');
    await prev.browser.close();
  }
  console.log(`Wrote ${shots.map((s) => `docs/screenshots/${s}.png`).join(', ')}`);
} finally {
  server.kill();
}
