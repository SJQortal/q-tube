import { X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { t } from '../lib/i18n.ts';
import { missingNow, peersLine, peerWords, type Peer } from '../lib/peers.ts';
import { useLayer } from '../lib/store';
import { useMissing } from '../lib/useStartWait.ts';
import '../styles/peers.css';

/** The peers that a video comes from, one below the other, with how much each has of what is missing. */
export function PeerPanel({
  src,
  peers,
  sound,
  onClose,
}: {
  /** The address of the video. */
  src: string | null;
  peers: Peer[];
  /** It is an episode of only sound. */
  sound: boolean;
  onClose: () => void;
}) {
  useLayer(true, onClose);
  const missing = missingNow(peers, useMissing(src));
  const panel = useRef<HTMLDivElement>(null);
  // The keyboard goes on where it was: at the number, or in the player if the video starts
  useLayoutEffect(() => {
    const el = panel.current;
    const player = el?.closest<HTMLElement>('.qplayer');
    return () => {
      if (!el?.contains(document.activeElement)) return;
      queueMicrotask(() =>
        (player?.querySelector<HTMLElement>('.qdl-peers') ?? player)?.focus({
          preventScroll: true,
        })
      );
    };
  }, []);
  return (
    <div
      ref={panel}
      className="qdl-panel"
      role="dialog"
      aria-label={
        sound
          ? t('Peers that have this episode')
          : t('Peers that have this video')
      }
    >
      <div className="pp-head">
        <b>{peersLine(peers)}</b>
        <button
          type="button"
          className="pp-close"
          onClick={onClose}
          aria-label={t('Close')}
          autoFocus
        >
          <X />
        </button>
      </div>
      <div className="pp-scroll">
        <ul className="pp-list">
          {peers.map((p) => {
            const w = peerWords(p, missing);
            return (
              <li key={p.id} className={p.isSending ? 'on' : undefined}>
                <span className="pp-who">
                  <b>{w.name}</b>
                  <small>{w.way}</small>
                </span>
                <span className="pp-what">
                  <b>{w.has}</b>
                  <small>{w.state}</small>
                </span>
                {w.share != null && (
                  <span className="pp-share" aria-hidden>
                    <i style={{ width: `${w.share * 100}%` }} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="pp-note">
          {t('A peer is another Qortal node. Nobody can see whose node it is.')}
        </p>
      </div>
    </div>
  );
}
