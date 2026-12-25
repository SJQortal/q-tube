import clsx from 'clsx';
import { X } from 'lucide-react';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  HEXAGON,
  hexArt,
  peersLine,
  peerWords,
  type Peer,
  type PeerWatch,
} from '../lib/peers.ts';
import { useLayer } from '../lib/store';
import '../styles/peers.css';

/** Where they sit round the middle, in percent of the frame: the first ones where there is most room. */
const PLACES = [
  [17, 36],
  [83, 36],
  [23, 72],
  [77, 72],
  [7, 57],
  [93, 57],
  [33, 19],
  [67, 19],
] as const;
/** From this one on there is no room in a narrow frame. */
const FAR = 6;
/** Neighbours, joined by a line as well. */
const NEIGHBOURS = [
  [0, 4],
  [4, 2],
  [1, 5],
  [5, 3],
  [0, 6],
  [1, 7],
  [6, 7],
  [2, 3],
] as const;

const tip = (p: Peer) => {
  const w = peerWords(p);
  return `${w.name} · ${w.state} · ${w.counts}`;
};

/** A peer's picture: a hexagon of triangles, drawn from its id. */
export function PeerHex({ id }: { id: string }) {
  const art = useMemo(() => hexArt(id), [id]);
  return (
    <svg
      className="peer-hex"
      viewBox="-2.1 -2.1 4.2 4.2"
      style={{ ['--hue' as string]: art.hue }}
      aria-hidden
    >
      <path className="ph-back" d={HEXAGON} />
      <path className="ph-light" d={art.light} />
      <path className="ph-strong" d={art.strong} />
      <path className="ph-edge" d={HEXAGON} />
    </svg>
  );
}

const seatStyle = (seat: number): CSSProperties => ({
  ['--x' as string]: PLACES[seat][0],
  ['--y' as string]: PLACES[seat][1],
  ['--n' as string]: seat,
});

/** Round the seconds: the peers, joined to the middle and to each other; pieces run in from those that send. */
export function PeerSwarm({
  watch,
  onOpen,
}: {
  watch: Pick<PeerWatch, 'peers' | 'seats'>;
  onOpen: () => void;
}) {
  // Those that were there already, when the screen goes over into the next one, do not come in again.
  const [early] = useState(() => new Set(watch.peers.map((p) => p.id)));
  const seated = watch.seats.flatMap((id, seat) => {
    const peer = id && watch.peers.find((p) => p.id === id);
    return peer ? [{ seat, peer }] : [];
  });
  const at = new Map(seated.map((s) => [s.seat, s.peer]));
  return (
    <div className="qdl-swarm">
      <svg className="sw-lines" aria-hidden>
        {seated.map(({ seat, peer }) => (
          <line
            key={peer.id}
            className={clsx(peer.isSending && 'on', seat >= FAR && 'far')}
            x1={`${PLACES[seat][0]}%`}
            y1={`${PLACES[seat][1]}%`}
            x2="50%"
            y2="50%"
          />
        ))}
        {NEIGHBOURS.filter(([a, b]) => at.has(a) && at.has(b)).map(([a, b]) => (
          <line
            key={`${a}-${b}`}
            className={clsx(b >= FAR && 'far')}
            x1={`${PLACES[a][0]}%`}
            y1={`${PLACES[a][1]}%`}
            x2={`${PLACES[b][0]}%`}
            y2={`${PLACES[b][1]}%`}
          />
        ))}
      </svg>
      {seated
        .filter(({ peer }) => peer.isSending)
        .map(({ seat, peer }) => (
          <span
            key={peer.id}
            className={clsx(
              'sw-flow',
              peer.speed === 'LOW' && 'slow',
              seat >= FAR && 'far'
            )}
            style={seatStyle(seat)}
            aria-hidden
          >
            <i />
            <i />
          </span>
        ))}
      {/* The button with their number says it all to a keyboard and a screen reader. */}
      {seated.map(({ seat, peer }) => (
        <button
          key={peer.id}
          type="button"
          className={clsx(
            'sw-peer',
            peer.isSending && 'on',
            early.has(peer.id) && 'still',
            seat >= FAR && 'far'
          )}
          style={seatStyle(seat)}
          tabIndex={-1}
          aria-hidden
          data-tip={tip(peer)}
          onClick={onOpen}
        >
          <PeerHex id={peer.id} />
        </button>
      ))}
    </div>
  );
}

/** All of them, one below the other. */
export function PeerPanel({
  peers,
  onClose,
}: {
  peers: Peer[];
  onClose: () => void;
}) {
  useLayer(true, onClose);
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
      aria-label="Peers that have this video"
    >
      <div className="pp-head">
        <b>{peersLine(peers)}</b>
        <button
          type="button"
          className="pp-close"
          onClick={onClose}
          aria-label="Close"
          autoFocus
        >
          <X />
        </button>
      </div>
      <div className="pp-scroll">
        <ul className="pp-list">
          {peers.map((p) => {
            const w = peerWords(p);
            return (
              <li key={p.id} className={p.isSending ? 'on' : undefined}>
                <PeerHex id={p.id} />
                <span className="pp-who">
                  <b>{w.name}</b>
                  <small>{w.way}</small>
                </span>
                <span className="pp-what">
                  <b>{w.state}</b>
                  <small>{w.counts}</small>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="pp-note">
          A peer is another Qortal node. Its picture is drawn from its ID:
          nobody can see whose node it is.
        </p>
      </div>
    </div>
  );
}
