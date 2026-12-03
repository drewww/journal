// Show uncaught errors on screen: on a phone there's no console to look at.
// Imported first by main.js so it catches errors from everything after it.

function show(message) {
  let banner = document.querySelector('.error-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.className = 'error-banner';
    banner.addEventListener('click', () => banner.remove());
    document.body.append(banner);
  }
  const line = document.createElement('div');
  line.textContent = message;
  banner.append(line);
}

window.addEventListener('error', (e) => show(`Error: ${e.message} (${e.filename?.split('/').pop()}:${e.lineno})`));
window.addEventListener('unhandledrejection', (e) => show(`Unhandled: ${e.reason?.message ?? e.reason}`));
