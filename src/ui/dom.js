// Small DOM helpers shared by the app and its panels.

/** An element with an optional class and text. */
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/**
 * Teardown done all at once (on destroy): listen() adds an event listener
 * that's removed then, add() any other cleanup, runAll() does them all.
 */
export function cleanupList() {
  const fns = [];
  return {
    listen(target, type, fn, opts) {
      target.addEventListener(type, fn, opts);
      fns.push(() => target.removeEventListener(type, fn, opts));
    },
    add(fn) {
      fns.push(fn);
    },
    runAll() {
      fns.splice(0).forEach((fn) => fn());
    },
  };
}
