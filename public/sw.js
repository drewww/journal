// Service worker: keeps the app's own files (HTML, JS, CSS, icons) on the
// device so the installed app opens fast and opens at all on a bad
// connection. Data never comes from here: /api always goes to the network.
//
//   the page (/)        network first; the cached copy if the network fails
//                       or takes over 3 s
//   /assets, /icons     cache first (file names carry a content hash)
//
// A new version never swaps under a running page: it's picked up on the next
// load, and the page offers "Update" when it notices one (src/ui/update.js).

const CACHE = 'journal-shell-v2';
const SHELL = '/';
const NETWORK_WAIT_MS = 3000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') e.respondWith(page(req, e));
  else if (/^\/(assets|icons)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest') e.respondWith(file(req));
});

async function page(req, event) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') event.waitUntil(remember(cache, res.clone()));
    return res;
  });
  try {
    const res = await Promise.race([network, new Promise((r) => setTimeout(r, NETWORK_WAIT_MS))]);
    if (res) return res;
  } catch {
    // offline: fall through to the cached copy
  }
  return (await cache.match(SHELL)) ?? network;
}

/** Keep the new page, and drop cached files it no longer uses. */
async function remember(cache, res) {
  const html = await res.clone().text();
  await cache.put(SHELL, res);
  const used = new Set(html.match(/\/assets\/[^"'\s)]+/g) ?? []);
  for (const key of await cache.keys()) {
    const path = new URL(key.url).pathname;
    if (path.startsWith('/assets/') && !used.has(path)) await cache.delete(key);
  }
}

async function file(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}
