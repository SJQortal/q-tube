// Messages at the bottom go above the bar of what plays (the mini player, the music) instead of over
// it (styles/player-host.css): its top edge, as the distance from the bottom of the window, in
// --qt-mini-clear. Where it sits depends on the screen and the look; its own movements (a swipe,
// its entry) do not count.

/** The bar on screen now: one takes the place of the other. */
let bar: HTMLElement | null = null;

export function keepMessagesClear(el: HTMLElement): () => void {
  const root = document.documentElement;
  const place = () => {
    if (bar === el)
      root.style.setProperty(
        '--qt-mini-clear',
        `${Math.max(0, Math.round(window.innerHeight - el.offsetTop))}px`
      );
  };
  bar = el;
  place();
  root.setAttribute('data-mini', '');
  const sized = new ResizeObserver(place);
  sized.observe(el);
  // The look changes the bar's place (lite sits lower).
  const looks = new MutationObserver(place);
  looks.observe(root, { attributes: true, attributeFilter: ['data-ui-theme'] });
  window.addEventListener('resize', place);
  return () => {
    sized.disconnect();
    looks.disconnect();
    window.removeEventListener('resize', place);
    if (bar !== el) return;
    bar = null;
    root.removeAttribute('data-mini');
    root.style.removeProperty('--qt-mini-clear');
  };
}
