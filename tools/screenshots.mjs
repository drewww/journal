// Screenshots for the README, from the built app with a made-up sample week
// (never real data). Writes docs/screenshots/*.png.
//
//   npm run build && node tools/screenshots.mjs
//
// The app runs on its in-memory store (window.__JOURNAL_SEED__), with the
// clock fixed on a Thursday so "today" and the week are always the same.
import { chromium, webkit, devices } from '@playwright/test';
import { spawn } from 'node:child_process';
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
        b('Start from the three outcomes we agreed on Monday'),
        b('[ ] Ask Priya for the hiring numbers'),
      ]),
      b('[x] Review the onboarding design proposal'),
      b('[ ] Book flights for the offsite'),
      b('Good talk with Alex about onboarding. The first week matters more than the first day.', [
        b('Most confusion comes from access requests, not from the product'),
        b('[ ] Write up three changes to try'),
      ]),
      b('[ ] Call the dentist'),
    ],
    '2026-12-02': [
      b('[x] Ship the export fix'),
      b('[x] 1:1 with Jordan', [
        b('Wants more ownership of the API work'),
        b('[x] Find a starter project for next quarter'),
      ]),
      b('[ ] Read The Design of Everyday Things, ch. 3'),
      b('“Affordances are relationships, not properties.”'),
    ],
    '2026-12-01': [
      b('[x] Groceries'),
      b('[x] Fix the leaking faucet'),
      b('Idea: a short weekly review, Friday afternoons, ten minutes'),
    ],
    '2026-11-30': [
      b('[x] Plan the week', [
        b('Focus: planning doc, offsite logistics, hiring loop'),
      ]),
      b('[x] Inbox to zero'),
      b('[ ] Renew passport'),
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

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
  if (i > 100) throw new Error('vite preview did not start (run npm run build first)');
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
