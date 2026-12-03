// The sticky top bar covers the top of the page, so anything scrolled "into
// view" must stop below it, not at the window's edge. We measure the bar (its
// height differs on desktop and phones, and with the toolbar) and expose it:
//   - as --scroll-inset-top, used by CSS scroll-padding-top (browser scrolling:
//     scrollIntoView, the caret moving with arrow keys)
//   - as scrollInsetTop(), used by ProseMirror's scrollMargin (scrolling to
//     the cursor after edits and our own selection changes)

const GAP = 12; // breathing room below the bar

export function trackTopbar(topbar) {
  const update = () => {
    document.documentElement.style.setProperty('--scroll-inset-top', `${scrollInsetTop()}px`);
  };
  new ResizeObserver(update).observe(topbar);
  update();

  function scrollInsetTop() {
    return Math.ceil(topbar.getBoundingClientRect().height) + GAP;
  }
  return scrollInsetTop;
}
