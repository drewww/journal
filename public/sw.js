// Service worker: keeps the app's own files (HTML, JS, CSS, icons) on the
// device so the installed app opens fast and opens at all on a bad
// connection. Data never comes from here: /api always goes to the network.
//
//   the page (/)        the device copy at once, refreshed from the network
//                       in the background (network only on the very first visit)
//   /assets, /icons     cache first (file names carry a content hash)
//
// Opening never waits for the network for the app itself, which matters on a
// phone. A new version is therefore picked up one start later — and the page
// offers "Update" as soon as it notices one (src/ui/update.js), which reloads
// into the refreshed copy.

const CACHE = 'journal-shell-v3';
const SHELL = '/';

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

// "Update" (src/ui/update.js): fetch the new page into the cache now, then
// answer, so the reload that follows opens the new version.
self.addEventListener('message', (e) => {
  if (e.data !== 'refresh-shell') return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(SHELL, { cache: 'no-store' });
      if (res.ok) await remember(cache, res, await cache.match(SHELL));
    } catch { /* offline: the reload gets the copy we have */ }
    e.ports[0]?.postMessage('done');
  })());
});

async function page(req, event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(SHELL);
  const network = fetch(req).then(async (res) => {
    if (res.ok && res.type === 'basic') await remember(cache, res.clone(), cached);
    return res;
  });
  if (!cached) return network;
  event.waitUntil(network.catch(() => {})); // offline: the copy is all there is
  return cached;
}

const assetsIn = (html) => html.match(/\/assets\/[^"'\s)]+/g) ?? [];

/**
 * Keep the new page, and drop cached files neither it nor the copy being
 * replaced uses. (The page running right now came from that copy and may
 * still be loading its files.)
 */
async function remember(cache, res, previous) {
  const html = await res.clone().text();
  const used = new Set([...assetsIn(html), ...assetsIn(previous ? await previous.clone().text() : '')]);
  await cache.put(SHELL, res);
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
