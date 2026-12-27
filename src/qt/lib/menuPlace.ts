// Where a menu opens (Menu in components/ui.tsx): beside its button, with all of it on the page.
// Pure, so that it can be tested on its own (scripts/test-menu-place.mjs).

interface Sides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Size {
  width: number;
  height: number;
}

/** Between a menu and its button, and between it and the edge of the page. */
const GAP = 8;

export interface MenuPlace {
  left: number;
  top: number;
  /** Only for a menu that is higher than the page has room for: it scrolls. */
  maxHeight?: number;
}

/**
 * Below the button, or above it when there is more room there; with `beside` at its left, where
 * that fits. `menu`: its size with all of its entries. `hostTop`: how much of the page the host's
 * bar covers.
 */
export function placeMenu({
  button,
  menu,
  page,
  hostTop,
  align,
  up,
  beside,
}: {
  button: Sides;
  menu: Size;
  page: Size;
  hostTop: number;
  align: 'left' | 'right' | 'center';
  up?: boolean;
  beside?: boolean;
}): MenuPlace {
  const edge = GAP + hostTop;
  const room = Math.max(0, page.height - edge - GAP);
  const height = Math.min(menu.height, room);
  const limit = menu.height > room ? { maxHeight: room } : {};
  if (beside && button.left - GAP - menu.width >= GAP) {
    const middle = (button.top + button.bottom - height) / 2;
    return {
      left: button.left - GAP - menu.width,
      top: Math.max(edge, Math.min(middle, page.height - height - GAP)),
      ...limit,
    };
  }
  const below = page.height - button.bottom - GAP;
  const above = button.top - edge;
  const goUp = up
    ? above >= height || above > below
    : below < height + GAP && above > below;
  const top = goUp
    ? Math.max(edge, button.top - GAP - height)
    : Math.min(button.bottom + GAP, page.height - height - GAP);
  const at =
    align === 'right'
      ? button.right - menu.width
      : align === 'center'
        ? (button.left + button.right - menu.width) / 2
        : button.left;
  const left = Math.min(Math.max(GAP, at), page.width - menu.width - GAP);
  return { left, top, ...limit };
}

/** How far a menu that scrolls has to go to show an entry in full; 0 when it shows. */
export function scrollToEntry(
  entry: Pick<Sides, 'top' | 'bottom'>,
  menu: Pick<Sides, 'top' | 'bottom'>
): number {
  if (entry.top < menu.top + GAP) return entry.top - menu.top - GAP;
  return Math.max(0, entry.bottom - menu.bottom + GAP);
}
