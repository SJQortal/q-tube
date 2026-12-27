// The page Q-Tube runs in, for links that its host may not open (links.ts, webAddress).
import { webAddress } from './links.ts';

/** The web address of a `qortal://` link on a gateway or in a plain browser; null in Hub and GO. */
export const webAddressHere = (link: string): string | null =>
  webAddress(
    link,
    (window as Window & { _qdnContext?: string })._qdnContext,
    window.parent === window
  );
