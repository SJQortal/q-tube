import { memo } from 'react';
import { musicVideoPath } from '../../lib/music/paths';
import type { VideoCard as Video } from '../../lib/types';
import { VideoCard } from '../VideoCard';

/** A music video in Music: it opens in the display for music. `onOpen`: says which list it is of. */
export const MusicVideoCard = memo(function MusicVideoCard({
  v,
  delay,
  onOpen,
}: {
  v: Video;
  delay?: number;
  onOpen: () => void;
}) {
  return (
    <VideoCard
      v={v}
      delay={delay}
      to={musicVideoPath(v.name, v.metadataId)}
      onClick={onOpen}
    />
  );
});
