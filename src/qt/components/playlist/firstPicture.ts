// The picture of a playlist that lists songs: that of the first song or video that has one. A
// song's cover may take a while to come to the node, or not exist, so the first few are asked for
// at once and none is waited for long.
import { useQuery } from '@tanstack/react-query';
import { coverCame } from '../../lib/music/covers';
import { queryClient } from '../../lib/queries';
import { loadMeta } from '../../lib/service';
import { shrinkPicture } from '../publish/media';
import type { DraftEntry } from './playlistDoc';

const LOOK_AT = 8;
const PATIENCE = 7000;
/** Older versions show it on their cards too: small, as it is in the playlist's body. */
const SMALL = { maxWidth: 480, maxHeight: 480, quality: 0.8 };

async function pictureOf(e: DraftEntry): Promise<string | null> {
  if (!e.song) return (await loadMeta(e.name, e.metadataId))?.poster ?? null;
  const url = e.song.cover && (await coverCame(e.song.cover, PATIENCE));
  return url ? shrinkPicture(url, SMALL) : null;
}

const query = (entries: readonly DraftEntry[]) => {
  const few = entries.slice(0, LOOK_AT);
  return {
    queryKey: ['first-picture', ...few.map((e) => `${e.name}/${e.metadataId}`)],
    queryFn: async () => {
      const asked = few.map((e) => pictureOf(e).catch(() => null));
      for (const a of asked) {
        const picture = await a;
        if (picture) return picture;
      }
      return null;
    },
    staleTime: Infinity,
    gcTime: 60_000,
  };
};

/** As a data: address, to publish it. */
export const firstPicture = (
  entries: readonly DraftEntry[]
): Promise<string | null> => queryClient.fetchQuery(query(entries));

export const useFirstPicture = (
  entries: readonly DraftEntry[],
  enabled: boolean
) => useQuery({ ...query(entries), enabled: enabled && entries.length > 0 });
