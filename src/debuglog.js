// A tiny in-memory event log, shown in the debug panel. For diagnosing
// device-only behavior (e.g. iOS tap handling) where there's no console.

const entries = [];
const listeners = new Set();
const t0 = performance.now();

export function log(...parts) {
  const ms = (performance.now() - t0).toFixed(0).padStart(6);
  entries.push(`${ms}  ${parts.join(' ')}`);
  if (entries.length > 60) entries.shift();
  for (const fn of listeners) fn(entries);
}

export function onLog(fn) {
  listeners.add(fn);
  fn(entries);
}
