// No top bar on desktop: content starts at the top, and a small dock sits at
// the bottom right (status, ?, menu). On touch devices the dock is instead a
// full-width bar stuck to the top (toolbar, status, menu), which behaves well
// with the iOS keyboard.
//
// Anything scrolled "into view" must stop clear of the dock, so we measure it
// and expose the covered edges:
//   - as --scroll-inset-top / --scroll-inset-bottom, used by CSS
//     scroll-padding (browser scrolling: scrollIntoView, arrow-key caret moves)
//   - as scrollInsets(), used by ProseMirror's scrollMargin (scrolling to the
//     cursor after edits and our own selection changes)

const GAP = 12; // breathing room

export function trackDock(dock) {
  const root = document.documentElement;

  function scrollInsets() {
    const r = dock.getBoundingClientRect();
    const atTop = r.top < innerHeight / 2;
    return atTop
      ? { top: Math.ceil(r.bottom) + GAP, bottom: 2 * GAP }
      : { top: GAP, bottom: Math.ceil(innerHeight - r.top) + GAP };
  }
  const update = () => {
    const { top, bottom } = scrollInsets();
    root.style.setProperty('--scroll-inset-top', `${top}px`);
    root.style.setProperty('--scroll-inset-bottom', `${bottom}px`);
  };
  new ResizeObserver(update).observe(dock);
  addEventListener('resize', update);
  update();
  return Object.assign(scrollInsets, { update });
}
