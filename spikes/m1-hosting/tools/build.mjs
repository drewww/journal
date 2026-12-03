// Build both spike variants from web/ into cf/public and dbx/public,
// each with its own config, manifest name and icon color.
import { cpSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dropboxAppKey = existsSync(join(root, 'dbx/app-key.txt'))
  ? readFileSync(join(root, 'dbx/app-key.txt'), 'utf8').trim()
  : '';

const variants = {
  cf: { backend: 'cf', label: 'Notepad · CF', short: 'NP CF' },
  dbx: { backend: 'dropbox', label: 'Notepad · DBX', short: 'NP DBX', dropboxAppKey },
};

for (const [dir, v] of Object.entries(variants)) {
  const out = join(root, dir, 'public');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(join(root, 'web'), out, { recursive: true, filter: (src) => !src.includes('/icons') });
  cpSync(join(root, 'web/icons', dir), out, { recursive: true });
  writeFileSync(join(out, 'config.js'), `window.SPIKE_CONFIG = ${JSON.stringify(v)};\n`);
  writeFileSync(join(out, 'manifest.webmanifest'), JSON.stringify({
    name: v.label,
    short_name: v.short,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#fbfaf7',
    theme_color: '#fbfaf7',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }, null, 2));
  console.log(`built ${dir}/public${dir === 'dbx' && !dropboxAppKey ? '  (no Dropbox app key yet: put it in dbx/app-key.txt)' : ''}`);
}
