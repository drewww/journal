// Shared by the README image scripts (tools/screenshots.mjs, tools/demo-gif.mjs,
// tools/calendar-gifs.mjs): build and serve the app, open it on the made-up
// sample journal with the clock fixed; for GIFs, record with Chromium's
// screencast and write the frames out.
//
// Frames come from the screencast (pushed as the page repaints, with
// timestamps), so a GIF plays at the speed things really ran. Needs
// ImageMagick (`magick`).
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { NOW, WEEKS } from './sample-journal.mjs';

const MIN_FRAME_MS = 33;  // at most 30 fps
const END_HOLD_MS = 2500; // pause on the last frame before looping

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Build the app and serve it; returns { base, stop }. */
export async function serve(port) {
  // Built with the default time zone, so the sample week's "today" holds.
  execFileSync('npx', ['vite', 'build'], { stdio: 'ignore', env: { ...process.env, JOURNAL_TEST: '1' } });
  const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  const base = `http://localhost:${port}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* starting */ }
    if (i > 100) throw new Error('vite preview did not start');
    await pause(100);
  }
  return { base, stop: () => server.kill() };
}

// Drawn over everything, ignoring events: a grey dot where a finger is, or
// an arrow where the mouse is.
function pointerMarks() {
  addEventListener('DOMContentLoaded', () => {
    const mark = (style) => {
      const el = document.createElement('div');
      Object.assign(el.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '2147483647', display: 'none', ...style });
      document.documentElement.append(el);
      return el;
    };
    const dot = mark({
      width: '34px', height: '34px', margin: '-17px 0 0 -17px', borderRadius: '50%',
      background: 'rgba(60,60,60,0.28)', border: '1.5px solid rgba(60,60,60,0.45)',
    });
    // The arrow is a popover so it can sit above popovers (the calendar):
    // the top layer stacks by opening order, so it re-opens after any other.
    const arrow = mark({ width: '18px', height: '26px', margin: '0', inset: '0 auto auto 0', padding: '0', border: 'none', background: 'none', overflow: 'visible' });
    arrow.popover = 'manual';
    const raise = () => { arrow.hidePopover(); arrow.showPopover(); };
    document.addEventListener('toggle', (e) => { if (e.target !== arrow && e.newState === 'open' && arrow.style.display === 'block') raise(); }, true);
    arrow.innerHTML = '<svg width="18" height="26" viewBox="0 0 18 26"><path d="M1 1v20l5-5 4 9 3-1.4-4-8.6h7z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    const at = (e) => {
      const t = e.touches[0];
      if (!t) { dot.style.display = 'none'; return; }
      dot.style.display = 'block';
      dot.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
    };
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(type, at, { capture: true, passive: true });
    addEventListener('mousemove', (e) => {
      if (e.sourceCapabilities?.firesTouchEvents) return;
      if (arrow.style.display !== 'block') { arrow.style.display = 'block'; raise(); }
      arrow.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    }, { capture: true, passive: true });
  });
}

/**
 * Open the app on the sample journal. Returns { browser, page, cdp, touch }
 * where touch(type, x, y) sends a raw touch event ('touchStart', …).
 */
export async function openApp(base, contextOptions) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...contextOptions, colorScheme: 'light' });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript((weeks) => { window.__JOURNAL_TEST__ = true; window.__JOURNAL_SEED__ = weeks; }, WEEKS);
  await page.addInitScript(pointerMarks);
  await page.goto(base);
  await page.waitForFunction(() => window.journal?.page);
  await pause(300);
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return { browser, page, cdp, touch };
}

/** Record while `act()` runs; returns the frames. */
export async function record(cdp, act) {
  const frames = [];
  const onFrame = ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp * 1000 });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await pause(800);
  await act();
  await pause(1500);
  await cdp.send('Page.stopScreencast');
  cdp.off('Page.screencastFrame', onFrame);
  return frames;
}

/** Write frames as a GIF `width` px wide (repo-relative `out`). */
export function writeGif(frames, out, { width, colors = 64 }) {
  // Keep a frame only if it lasts at least MIN_FRAME_MS (else the next one
  // replaces it); each kept frame lasts until the next kept one.
  const end = frames.at(-1).t;
  const kept = [];
  for (let i = 0; i < frames.length; i++) {
    const next = frames[i + 1]?.t ?? end;
    if (i === frames.length - 1 || next - frames[i].t >= MIN_FRAME_MS || frames[i].t - (kept.at(-1)?.t ?? -Infinity) >= MIN_FRAME_MS * 2) kept.push(frames[i]);
  }
  const work = mkdtempSync(join(tmpdir(), 'journal-gif-'));
  try {
    const args = [];
    kept.forEach((f, i) => {
      const file = join(work, `f${String(i).padStart(4, '0')}.png`);
      writeFileSync(file, Buffer.from(f.data, 'base64'));
      const ms = i < kept.length - 1 ? kept[i + 1].t - f.t : END_HOLD_MS;
      args.push('-delay', String(Math.max(2, Math.round(ms / 10))), file);
    });
    const path = new URL(`../${out}`, import.meta.url).pathname;
    mkdirSync(dirname(path), { recursive: true });
    execFileSync('magick', [...args, '-resize', `${width}x`, '-dither', 'None', '-colors', String(colors), '-fuzz', '0.5%', '-layers', 'Optimize', '-loop', '0', path]);
    console.log(`Wrote ${out} (${kept.length} of ${frames.length} frames)`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
