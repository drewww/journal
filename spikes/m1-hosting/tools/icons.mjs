// Render the home-screen icons (PNG) with headless Chromium. Run once:
//   node spikes/m1-hosting/tools/icons.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const variants = { cf: { color: '#3b6fd8', tag: 'CF' }, dbx: { color: '#2e8a57', tag: 'DBX' } };
const browser = await chromium.launch();
for (const [dir, { color, tag }] of Object.entries(variants)) {
  mkdirSync(join(root, 'web/icons', dir), { recursive: true });
  for (const size of [180, 192, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const u = size / 100;
    await page.setContent(`<body style="margin:0"><div style="width:${size}px;height:${size}px;background:#fbfaf7;
      display:flex;flex-direction:column;justify-content:center;gap:${7 * u}px;padding:0 ${20 * u}px;box-sizing:border-box;font-family:-apple-system,system-ui">
      ${[0, 1, 2].map((i) => `<div style="display:flex;align-items:center;gap:${6 * u}px">
        <div style="width:${9 * u}px;height:${9 * u}px;border:${2.2 * u}px solid ${color};border-radius:${2 * u}px;${i === 0 ? `background:${color}` : ''}"></div>
        <div style="height:${4 * u}px;flex:1;border-radius:${2 * u}px;background:#c9c4b8"></div></div>`).join('')}
      <div style="font-weight:700;font-size:${11 * u}px;color:${color};letter-spacing:.04em;text-align:right">${tag}</div>
    </div></body>`);
    await page.screenshot({ path: join(root, 'web/icons', dir, `icon-${size}.png`) });
    await page.close();
  }
}
await browser.close();
console.log('icons written to web/icons/');
