// The app icon: a big white checked box on an emerald gradient.
// Writes public/icons/icon.svg and the PNG sizes.   node tools/icon.mjs
// Add --preview to also write /tmp/icon-preview.png (masked as on iOS, at a few sizes).
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

// Full-bleed square: iOS applies its own (large) corner mask, so nothing
// important goes near the edges, and the box is centred.
const B = 296;                    // box size (of 512)
const R = B * 0.24;               // box corner radius
const X = (512 - B) / 2, Y = X;   // box position
const check = `M${X + B * 0.25} ${Y + B * 0.52} L${X + B * 0.43} ${Y + B * 0.7} L${X + B * 0.76} ${Y + B * 0.31}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1fb07c"/><stop offset="1" stop-color="#056c4c"/></linearGradient>
    <linearGradient id="box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#cef2df"/></linearGradient>
    <linearGradient id="ck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#11986b"/><stop offset="1" stop-color="#067352"/></linearGradient>
    <filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="14" flood-color="#00261a" flood-opacity=".35"/></filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <rect x="${X}" y="${Y}" width="${B}" height="${B}" rx="${R}" fill="url(#box)" filter="url(#sh)"/>
  <path d="${check}" fill="none" stroke="url(#ck)" stroke-width="${B * 0.12}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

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
if (process.argv.includes('--preview')) {
  const page = await browser.newPage({ viewport: { width: 760, height: 300 } });
  const tile = (s) => `<div style="width:${s}px;height:${s}px;border-radius:${s * 0.24}px;overflow:hidden">${svg.replace('<svg ', `<svg width="${s}" height="${s}" `)}</div>`;
  await page.setContent(`<body style="margin:0;display:flex;gap:28px;align-items:center;padding:24px;background:linear-gradient(#5a6b8c,#2d3550);height:252px">${[240, 120, 64, 40].map(tile).join('')}</body>`);
  await page.screenshot({ path: '/tmp/icon-preview.png' });
}
await browser.close();
console.log('wrote icon.svg,', Object.keys(sizes).join(', '));
