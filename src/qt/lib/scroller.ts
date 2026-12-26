/** What scrolls `el`. */
export function scrollerOf(el: HTMLElement): HTMLElement {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement)
    if (/auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
  return document.documentElement;
}
