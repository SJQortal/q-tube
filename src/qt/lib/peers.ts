// The peers that a video comes from, for the loading screen (components/PeerPanel.tsx). A node knows
// another node by its id only: nothing in the network says whose it is, so there are no names and
// no pictures. Pure, so it can be tested on its own.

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

/** A piece at least this often: it is sending (ms). */
const SENDING = 7000;

/** What is known of the peers of one video, from every answer of the node. */
export class PeerWatch {
  private sent = new Map<string, { pieces: number; at: number }>();
  private notedAt = -Infinity;
  peers: Peer[] = [];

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

/**
 * How many pieces are missing, to count the peers' own against. The node tells the two in answers
 * of their own, and pieces arrive in between. So when the peer with the most lacks only a few, it
 * has all of them.
 */
export function missingNow(peers: Peer[], missing: number | null) {
  if (!missing) return null;
  const most = Math.max(0, ...peers.map((p) => p.chunksAvailable));
  const few = Math.min(20, Math.ceil(missing / 20));
  return most && missing - most <= few ? most : missing;
}

const count = (n: number) => n.toLocaleString();
const pieces = (n: number) => (n === 1 ? '1 piece' : `${count(n)} pieces`);

/** What is known of a peer, in words. `missing`: see `missingNow`. */
export function peerWords(
  p: Peer,
  missing: number | null
): {
  name: string;
  way: string;
  has: string;
  state: string;
  /** How much it has of what is missing, 0-1; null when that is not known. */
  share: number | null;
} {
  const it = p.chunksAvailable;
  const state = p.isSending
    ? p.speed === 'LOW'
      ? 'Sending, slowly'
      : 'Sending'
    : 'Waiting';
  return {
    name: `Peer ${p.id}`,
    way: p.isDirect ? 'Has them itself' : 'Passes them on from others',
    has: !missing
      ? `Has ${pieces(it)}`
      : it < missing
        ? `Has ${count(it)} of ${count(missing)} missing pieces`
        : missing === 1
          ? 'Has the missing piece'
          : `Has all ${count(missing)} missing pieces`,
    state: p.chunksReceived
      ? `${state} · sent ${pieces(p.chunksReceived)}`
      : state,
    share: missing ? it / missing : null,
  };
}
