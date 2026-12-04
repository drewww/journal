// The app icon: an emerald memo book with a checked box.
// Writes public/icons/icon.svg and the PNG sizes.   node tools/icon.mjs
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

/**
 * A staple-bound memo book, slightly 3D: light from the top, so the depth
 * shows on the right and bottom only. The back cover wraps around the pages
 * there (darker: in shadow), so the pages never touch the background.
 */
function notebook({ bg, bg2, cover, coverHi, back, pages = '#e3dccb', font = 'Avenir Next', weight = 800, frame = true, size = 1 }) {
  const w = 280 * size, h = 360 * size, r = 20;
  const x = 256 - w / 2 - 7, y = 256 - h / 2 - 8;
  const d = 13; // depth
  const sp = 11; // spine width
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></linearGradient>
    <linearGradient id="cv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${coverHi}"/><stop offset="1" stop-color="${cover}"/></linearGradient>
    <linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pages}"/><stop offset="1" stop-color="#c9c0ac"/></linearGradient>
    <linearGradient id="sp" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${back}"/><stop offset=".55" stop-color="${cover}"/><stop offset="1" stop-color="${coverHi}"/></linearGradient>
    <clipPath id="cc"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>
    <filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="12" stdDeviation="13" flood-color="#000" flood-opacity=".3"/></filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g filter="url(#sh)">
    <!-- back cover, wrapping around the pages at the right and bottom -->
    <rect x="${x}" y="${y}" width="${w + d}" height="${h + d}" rx="${r + 2}" fill="${back}"/>
    <!-- the pages' edges, in shadow -->
    <rect x="${x}" y="${y}" width="${w + d - 5}" height="${h + d - 5}" rx="${r}" fill="url(#pg)"/>
    <path d="M${x + w + 3} ${y + 30} V${y + h - 16} M${x + 30} ${y + h + 3} H${x + w - 16}" stroke="#b9b09b" stroke-width="1.5"/>
    <!-- front cover -->
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#cv)"/>
    <!-- spine: the cover wraps round the left edge, joining front and back
         (full height, front top to back bottom; rounder = lighter at the fold) -->
    <path d="M${x + sp} ${y} H${x + r} Q${x} ${y} ${x} ${y + r} V${y + h + d - r} Q${x} ${y + h + d} ${x + r} ${y + h + d} H${x + sp} Z" fill="url(#sp)"/>
    ${frame ? `<rect x="${x + 42}" y="${y + 20}" width="${w - 62}" height="${h - 40}" rx="10" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3"/>` : ''}
    ${(() => { // a checked box: white, with the check in the cover's green
      const b = 150 * size, cx = x + sp + (w - sp) / 2, cy = y + h / 2, bx = cx - b / 2, by = cy - b / 2;
      const rr = b * 0.2, k = b * 0.018; // corner radius; inner shadow offset (a few px)
      const round = (X, Y, W, H, R) => `M${X + R} ${Y} H${X + W - R} Q${X + W} ${Y} ${X + W} ${Y + R} V${Y + H - R} Q${X + W} ${Y + H} ${X + W - R} ${Y + H} H${X + R} Q${X} ${Y + H} ${X} ${Y + H - R} V${Y + R} Q${X} ${Y} ${X + R} ${Y} Z`;
      return `<rect x="${bx}" y="${by}" width="${b}" height="${b}" rx="${rr}" fill="#fff"/>
    <!-- inner shadow, top and left only: everything around the box shifted down-right, blurred, clipped to the box -->
    <clipPath id="bc"><rect x="${bx}" y="${by}" width="${b}" height="${b}" rx="${rr}"/></clipPath>
    <filter id="ib" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${k * 0.45}"/></filter>
    <g clip-path="url(#bc)"><path fill-rule="evenodd" fill="#000" fill-opacity=".42" filter="url(#ib)" d="M${bx - 40} ${by - 40} H${bx + b + 40} V${by + b + 40} H${bx - 40} Z ${round(bx + k, by + k, b + 20, b + 20, rr)}"/></g>
    <path d="M${bx + b * 0.24} ${by + b * 0.52} L${bx + b * 0.43} ${by + b * 0.71} L${bx + b * 0.77} ${by + b * 0.3}" fill="none" stroke="${cover}" stroke-width="${b * 0.13}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })()}
  </g>
</svg>`;
}

const em = { cover: '#0f7556', coverHi: '#18a074', back: '#0a5643' };
const svg = notebook({ bg: '#0b3d30', bg2: '#062a21', ...em, size: 1.15, frame: false });

// The SVG is the source (also the browser tab icon); PNGs for the manifest and iOS.
const dir = new URL('../public/icons/', import.meta.url).pathname;
writeFileSync(`${dir}icon.svg`, svg);
const sizes = { 'icon-192.png': 192, 'icon-512.png': 512, 'apple-touch-icon.png': 180 };
const browser = await chromium.launch();
for (const [name, size] of Object.entries(sizes)) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: dir + name });
  await page.close();
}
await browser.close();
console.log('wrote icon.svg,', Object.keys(sizes).join(', '));
