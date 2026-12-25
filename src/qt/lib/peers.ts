// The peers that a video comes from, for the loading screen (components/PeerSwarm.tsx). A node knows
// another node by its id only: nothing in the network says whose it is, so there is no name and no
// picture of a person. The picture is drawn from the id. Pure, so it can be tested on its own.

/** As the node lists them (GET /arbitrary/resource/request/peers/…). */
export interface PeerAnswer {
  /** The last ten characters of its id. */
  id: string;
  speed: 'HIGH' | 'LOW' | 'IDLE';
  /** It has the pieces itself; others pass them on. */
  isDirect: boolean;
  /** Pieces that it has and this node still needs. */
  chunksAvailable: number;
  /** Pieces that it sent. Missing on a Core that does not count them. */
  chunksReceived?: number;
}

export interface Peer extends PeerAnswer {
  /** Pieces come from it now. */
  isSending: boolean;
}

/** Peers drawn round the middle; the list has all of them. */
export const SEATS = 8;
/** A piece at least this often: it is sending (ms). */
const SENDING = 7000;

/** What is known of the peers of one video, from every answer of the node. */
export class PeerWatch {
  private sent = new Map<string, { pieces: number; at: number }>();
  private notedAt = -Infinity;
  peers: Peer[] = [];
  /** Who sits where round the middle: each stays in its place as long as it can. */
  seats: (string | null)[] = Array<string | null>(SEATS).fill(null);

  note(answer: PeerAnswer[], now: number) {
    // Pieces from before we looked: nobody knows when they came
    const isFirst = now - this.notedAt > SENDING;
    this.notedAt = now;
    const ids = new Set<string>();
    const known = answer.filter((p) => !ids.has(p.id) && ids.add(p.id));
    this.peers = known
      .map((p) => ({ ...p, isSending: this.isSending(p, now, isFirst) }))
      .sort(
        (a, b) =>
          (b.chunksReceived ?? 0) - (a.chunksReceived ?? 0) ||
          Number(b.isSending) - Number(a.isSending) ||
          b.chunksAvailable - a.chunksAvailable ||
          (a.id < b.id ? -1 : 1)
      );
    const shown = new Set(this.peers.slice(0, SEATS).map((p) => p.id));
    const seats = this.seats.map((id) => (id && shown.has(id) ? id : null));
    for (const id of shown) {
      if (!seats.includes(id)) seats[seats.indexOf(null)] = id;
    }
    this.seats = seats;
  }

  private isSending(p: PeerAnswer, now: number, isFirst: boolean) {
    const pieces = p.chunksReceived;
    if (pieces === undefined) return p.speed !== 'IDLE';
    let last = this.sent.get(p.id);
    if (pieces !== last?.pieces) {
      // Fewer than before: the download has begun anew
      const isMore = !isFirst && pieces > (last?.pieces ?? 0);
      last = { pieces, at: isMore ? now : -Infinity };
      this.sent.set(p.id, last);
    }
    return now - last.at < SENDING;
  }
}

/** "From 3 peers", or how many have it while none sent anything (or it is not known). */
export function peersLine(peers: Peer[]): string {
  const senders = peers.filter((p) => p.chunksReceived).length;
  const n = senders || peers.length;
  const some = n === 1 ? '1 peer' : `${n} peers`;
  if (senders) return `From ${some}`;
  return `${some} ${n === 1 ? 'has' : 'have'} it`;
}

const pieces = (n: number) => (n === 1 ? '1 piece' : `${n} pieces`);

/** What is known of a peer, in words. */
export function peerWords(p: Peer): {
  name: string;
  state: string;
  way: string;
  counts: string;
} {
  const has = `has ${p.chunksAvailable} more`;
  return {
    name: `Peer ${p.id}`,
    state: p.isSending
      ? p.speed === 'LOW'
        ? 'Sending, slowly'
        : 'Sending'
      : 'Waiting',
    way: p.isDirect ? 'Has it itself' : 'Passes it on from others',
    counts: p.chunksReceived
      ? `Sent ${pieces(p.chunksReceived)}${p.chunksAvailable ? `, ${has}` : ''}`
      : `Has ${pieces(p.chunksAvailable)}`,
  };
}

// ---------------------------------------------------------------- the picture

const ROOT3 = Math.sqrt(3);
/** The corners of a hexagon that stands on its tip, 2 from the middle to a corner. */
export const HEXAGON = `M0 -2L${ROOT3.toFixed(3)} -1V1L0 2L${(-ROOT3).toFixed(3)} 1V-1Z`;

/** The left half's twelve triangles, each with its mirror image on the right. */
const TRIANGLES: string[] = (() => {
  const found: string[] = [];
  // Columns of triangles, each half of √3 wide; a triangle points left or right.
  const half = ROOT3 / 2;
  const isIn = (x: number, y: number) =>
    Math.abs(x) <= ROOT3 + 1e-6 &&
    Math.abs(y) + Math.abs(x) / ROOT3 <= 2 + 1e-6;
  for (const left of [-2, -1]) {
    for (let k = -4; k <= 4; k++) {
      const y = k / 2;
      const isOdd = (((left + k) % 2) + 2) % 2 === 1;
      const [flat, tip] = isOdd ? [left, left + 1] : [left + 1, left];
      const corners = [
        [flat * half, y - 0.5],
        [flat * half, y + 0.5],
        [tip * half, y],
      ];
      if (!corners.every(([x, cy]) => isIn(x, cy))) continue;
      const path = (side: 1 | -1) =>
        `M${corners.map(([x, cy]) => `${(side * x).toFixed(3)} ${cy.toFixed(3)}`).join('L')}Z`;
      found.push(path(1) + path(-1));
    }
  }
  return found;
})();

export interface HexArt {
  /** 0-359 */
  hue: number;
  /** The triangles in the strong and in the light tone. */
  strong: string;
  light: string;
}

/** The same picture for the same id, everywhere. */
export function hexArt(id: string): HexArt {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++)
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
  const hue = next() % 360;
  const strong: string[] = [];
  const light: string[] = [];
  TRIANGLES.forEach((t, i) => {
    const pick = next() % 5;
    // Some of each, whatever comes out
    if (i === 5 || (pick === 2 && i !== 3)) light.push(t);
    else if (i === 3 || pick < 2) strong.push(t);
  });
  return { hue, strong: strong.join(''), light: light.join('') };
}

export const triangleCount = TRIANGLES.length;
