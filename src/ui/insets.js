// The page has no top bar: content starts at the top. The only thing covering
// it is the dock pinned to the bottom of the window (status, ?, menu; plus the
// toolbar on touch devices, where the dock rides above the on-screen keyboard).
// Anything scrolled "into view" must stop above the dock, so we measure it and
// expose the covered edges:
//   - as --scroll-inset-bottom, used by CSS
//     scroll-padding (browser scrolling: scrollIntoView, arrow-key caret moves)
//   - as scrollInsets(), used by ProseMirror's scrollMargin (scrolling to the
//     cursor after edits and our own selection changes)

const GAP = 12; // breathing room

/** Height of the on-screen keyboard (or anything else hiding the window's bottom), from visualViewport. */
export function keyboardInset(win = window) {
  const vv = win.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop));
}

export function trackDock(dock) {
  const root = document.documentElement;

  function scrollInsets() {
    const r = dock.getBoundingClientRect();
    return { top: GAP, bottom: Math.ceil(innerHeight - r.top) + GAP };
  }
  const update = () => {
    const { bottom } = scrollInsets();
    root.style.setProperty('--scroll-inset-bottom', `${bottom}px`);
  };

  // Keep the dock above the on-screen keyboard (iOS leaves fixed elements at
  // the bottom of the layout viewport, i.e. behind the keyboard).
  const place = () => {
    const kb = keyboardInset();
    root.style.setProperty('--keyboard-inset', `${kb}px`);
    document.body.classList.toggle('keyboard-up', kb > 0);
    update();
  };
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
  new ResizeObserver(update).observe(dock);
  place();
  return scrollInsets;
}
