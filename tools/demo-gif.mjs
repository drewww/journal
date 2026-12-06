// The animated README headline: on an emulated phone, type a task, add two
// sub-bullets (indenting with a swipe), then swipe-and-hold the task off to
// next week. Writes docs/screenshots/demo.gif.
//
//   node tools/demo-gif.mjs        (builds the app first; needs ImageMagick)
//
// Frames come from Chromium's screencast (pushed as the page repaints, with
// timestamps), so the GIF plays at the speed the gestures really ran. A grey
// dot shows where the finger is.
import { chromium, devices } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NOW, WEEKS } from './sample-journal.mjs';

const OUT = new URL('../docs/screenshots/demo.gif', import.meta.url).pathname;
const PORT = 4180;
const VIEWPORT = { width: 393, height: 600 };
const SCALE = 2;          // device pixels per CSS pixel in the frames
const GIF_WIDTH = 640;    // shown at 320 in the README
const MIN_FRAME_MS = 33;  // at most 30 fps
const END_HOLD_MS = 2500; // pause on the last frame before looping

execFileSync('npx', ['vite', 'build'], { stdio: 'ignore', env: { ...process.env, JOURNAL_TEST: '1' } });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const base = `http://localhost:${PORT}`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
  if (i > 100) throw new Error('vite preview did not start');
  await new Promise((r) => setTimeout(r, 100));
}

// A dot that follows touches, drawn over everything and ignoring events.
function fingerDot() {
  addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    Object.assign(dot.style, {
      position: 'fixed', left: '0', top: '0', width: '34px', height: '34px', margin: '-17px 0 0 -17px',
      borderRadius: '50%', background: 'rgba(60,60,60,0.28)', border: '1.5px solid rgba(60,60,60,0.45)',
      pointerEvents: 'none', zIndex: '99999', display: 'none',
    });
    document.body.append(dot);
    const at = (e) => {
      const t = e.touches[0];
      if (!t) { dot.style.display = 'none'; return; }
      dot.style.display = 'block';
      dot.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
    };
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(type, at, { capture: true, passive: true });
  });
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const work = mkdtempSync(join(tmpdir(), 'journal-demo-'));
try {
  const context = await browser.newContext({
    ...devices['Pixel 7'], viewport: VIEWPORT, deviceScaleFactor: SCALE, colorScheme: 'light',
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript((weeks) => { window.__JOURNAL_TEST__ = true; window.__JOURNAL_SEED__ = weeks; }, WEEKS);
  await page.addInitScript(fingerDot);
  await page.goto(base);
  await page.waitForFunction(() => window.journal?.page);
  await pause(300);

  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const centerOf = async (locator) => {
    const box = await locator.boundingBox();
    return { x: box.x + Math.min(box.width / 2, 90), y: box.y + Math.min(box.height / 2, 11) };
  };
  async function tap(locator, { atEnd = false } = {}) {
    const box = await locator.boundingBox();
    const x = atEnd ? box.x + box.width - 2 : box.x + Math.min(box.width / 2, 90);
    const y = box.y + Math.min(box.height / 2, 11);
    await touch('touchStart', x, y);
    await pause(120);
    await touch('touchEnd');
  }
  // A finger drag right by dx over `ms`, optionally staying down for `hold` ms.
  async function swipe(locator, dx, { ms = 260, hold = 0 } = {}) {
    const { x, y } = await centerOf(locator);
    await touch('touchStart', x, y);
    const steps = 12;
    for (let i = 1; i <= steps; i++) { await touch('touchMove', x + (dx * i) / steps, y); await pause(ms / steps); }
    if (hold) await pause(hold);
    await touch('touchEnd');
  }
  const type = (text) => page.keyboard.type(text, { delay: 75 });
  const today = page.locator('.day').filter({ has: page.locator('li.bullet') }).first();
  const bulletP = (text) => today.locator('li.bullet p', { hasText: text });

  // Record.
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp * 1000 });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await pause(800);

  // 1. A new task at the end of today.
  await tap(bulletP('reschedule haircut'), { atEnd: true });
  await pause(500);
  await page.keyboard.press('Enter');
  await pause(300);
  await type('Plan the team offsite');
  await pause(500);
  // 2. Two sub-bullets: Enter, swipe right to indent, type; Enter, type.
  await page.keyboard.press('Enter');
  await pause(400);
  await swipe(today.locator('li.bullet').last(), 90);
  await pause(500);
  await type('Pick a venue');
  await pause(300);
  await page.keyboard.press('Enter');
  await pause(300);
  await type('Draft the agenda');
  await pause(900);
  // 3. Back up to the task, then swipe right and hold: off to next week.
  await tap(bulletP('Plan the team offsite'));
  await pause(700);
  await swipe(bulletP('Plan the team offsite'), 90, { hold: 1100 });
  await pause(END_HOLD_MS > 1500 ? 1500 : END_HOLD_MS);
  await cdp.send('Page.stopScreencast');

  // Keep a frame only if it lasts at least MIN_FRAME_MS (else the next one
  // replaces it); each kept frame lasts until the next kept one.
  const end = frames.at(-1).t;
  const kept = [];
  for (let i = 0; i < frames.length; i++) {
    const next = frames[i + 1]?.t ?? end;
    if (i === frames.length - 1 || next - frames[i].t >= MIN_FRAME_MS || frames[i].t - (kept.at(-1)?.t ?? -Infinity) >= MIN_FRAME_MS * 2) kept.push(frames[i]);
  }
  const args = [];
  kept.forEach((f, i) => {
    const file = join(work, `f${String(i).padStart(4, '0')}.png`);
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    const ms = i < kept.length - 1 ? kept[i + 1].t - f.t : END_HOLD_MS;
    args.push('-delay', String(Math.max(2, Math.round(ms / 10))), file);
  });
  mkdirSync(join(OUT, '..'), { recursive: true });
  execFileSync('magick', [...args, '-resize', `${GIF_WIDTH}x`, '-dither', 'None', '-colors', '64', '-fuzz', '2%', '-layers', 'Optimize', '-loop', '0', OUT]);
  console.log(`Wrote docs/screenshots/demo.gif (${kept.length} of ${frames.length} frames)`);
} finally {
  await browser.close();
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
