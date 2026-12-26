/** Space presses these when the keyboard reached them; anywhere else it plays or pauses (a link is not pressed by Space). */
const PRESSABLE = 'button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], summary';

// Whether the focus came with the keyboard (Tab) or with a click. :focus-visible cannot tell in a
// key's own event: Chromium turns it on for any key pressed. Three listeners for the whole app.
export let keyed = false;
let focusByKey = false;
let focusWatched = false;
export function watchFocus(): void {
  if (focusWatched) return;
  focusWatched = true;
  const opts = { capture: true, passive: true };
  window.addEventListener('keydown', () => (keyed = true), opts);
  window.addEventListener(
    'pointerdown',
    (e) => {
      keyed = false;
      // A click on what has the focus: Space is no longer its key.
      if (e.target instanceof Node && document.activeElement?.contains(e.target)) focusByKey = false;
    },
    opts,
  );
  window.addEventListener('focusin', () => (focusByKey = keyed), opts);
}

/** Space presses a button reached with the keyboard. After a click on it, Space is the player's. */
export const spacePresses = (target: Element | null | undefined): boolean =>
  focusByKey && Boolean(target?.closest?.(PRESSABLE));
