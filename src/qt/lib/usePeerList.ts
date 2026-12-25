import { useState } from 'react';
import { usePeers } from './queries';

/** The peers of the video at this address, as long as `on`, and whether their list is open. */
export function usePeerList(src: string | null, on: boolean) {
  const { data: peers, isError } = usePeers(src, on);
  const [isOpen, setOpen] = useState(false);
  const list = on && !isError && peers?.length ? peers : null;
  // Gone with them: it does not open again by itself
  if (!list && isOpen) setOpen(false);
  return {
    list,
    isOpen: list != null && isOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
  };
}
