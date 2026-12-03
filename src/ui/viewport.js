// Keep the app shell exactly covering the *visible* area.
//
// When the iOS keyboard opens, the visual viewport shrinks and may be panned
// (offsetTop > 0) while the layout viewport doesn't change, which is what made
// fixed toolbars float around. The shell is position:fixed and sized/offset to
// the visual viewport, and the page itself never scrolls — only the day list
// inside it does. So the top bar stays put and the list ends at the keyboard.

export function fitToVisualViewport(app) {
  const vv = window.visualViewport;
  if (!vv) return;
  const fit = () => {
    app.style.height = `${vv.height}px`;
    app.style.transform = `translateY(${vv.offsetTop}px)`;
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
}
