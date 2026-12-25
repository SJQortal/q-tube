import { useState } from 'react';
import { usePeers } from './queries';

/** The peers of the video at this address, as long as `on`, and whether their list is open. */
export function useSwarm(src: string | null, on: boolean) {
  const { data, isError } = usePeers(src, on);
  const [isOpen, setOpen] = useState(false);
  const watch = on && !isError && data?.peers.length ? data : null;
  // Gone with them: it does not open again by itself
  if (!watch && isOpen) setOpen(false);
  return {
    watch,
    isOpen: watch != null && isOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
  };
}
