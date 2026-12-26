import { listVideos } from '../../lib/music/videoList';
import { around } from '../../lib/podcasts/library';
import type { PodcastEpisode } from '../../lib/podcasts/queries';

/** `opened` is opened from these: they are its queue (of a long list, those next to it). */
export const listEpisodes = (
  title: string,
  to: string | null,
  episodes: readonly PodcastEpisode[],
  opened: PodcastEpisode
): void =>
  listVideos(
    title,
    to,
    around(episodes, episodes.indexOf(opened)).map((e) => e.row)
  );
