import * as svc from '../../lib/service';
import type { PlaylistCard } from '../../lib/types';

/** Your playlists for "Add to a playlist": pages of 100 (five at most), newest first. */
export async function ownPlaylists(name: string): Promise<PlaylistCard[]> {
  const out: PlaylistCard[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < 5; page++) {
    const rows = await svc.playlists({ names: [name], limit: 100, offset: page * 100 });
    for (const r of rows)
      if (!seen.has(r.identifier)) {
        seen.add(r.identifier);
        out.push(r);
      }
    // Removed playlists are left out of a page: a short one is not the last one.
    if (!rows.length) break;
  }
  return out;
}
