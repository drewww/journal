// "A new version is available": the installed app can stay open for days, so
// now and then (on start and when coming back to the app) we fetch the page
// and compare its main script with the one running. If it changed, the dock
// shows an "Update" button; it saves, then reloads. Never a silent swap
// mid-edit.

const MIN_INTERVAL_MS = 60_000;

/** The main script's path in a page's HTML (Vite names it /assets/index-<hash>.js). */
export function mainScript(html) {
  return html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1]
    ?? html.match(/<script[^>]+src="([^"]+)"[^>]+type="module"/)?.[1]
    ?? null;
}

/**
 * The app opens from the service worker's copy of the page (public/sw.js), so
 * have it fetch the new one before reloading. Gives up after 5 s.
 */
function refreshShell() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return Promise.resolve();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    sw.postMessage('refresh-shell', [channel.port2]);
    setTimeout(resolve, 5000);
  });
}

/**
 * @param button  the dock's Update button (hidden until there is one)
 * @param beforeReload  () => Promise: save before reloading
 */
export function watchForUpdates({ button, beforeReload, fetch = globalThis.fetch.bind(globalThis) }) {
  const running = document.querySelector('script[type=module][src]')?.getAttribute('src') ?? null;
  let last = 0;

  async function check() {
    if (!running || !button.hidden || Date.now() - last < MIN_INTERVAL_MS) return;
    last = Date.now();
    try {
      const res = await fetch('/', { cache: 'no-store' });
      const latest = res.ok ? mainScript(await res.text()) : null;
      if (latest && latest !== running) button.hidden = false;
    } catch {
      // offline: try again next time
    }
  }

  button.addEventListener('click', async () => {
    button.disabled = true;
    await beforeReload();
    await refreshShell();
    location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('focus', check);
  check();
  return { check };
}
