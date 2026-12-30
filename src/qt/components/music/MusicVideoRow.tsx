import { PlaySquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { tp, type Phrase } from '../../lib/i18n.ts';
import type { MusicVideo } from '../../lib/music/types';
import { listVideos } from '../../lib/music/videoList';
import { videoKeyOf } from '../../lib/music/videoQueue';
import { ShelfRow } from '../ShelfRow';
import { MusicVideoCard } from './MusicVideoCard';

/** So many cards of a longer list; its page has them all. */
const IN_ROW = 16;

/** Music videos in a sideways row. The one that is opened goes on with the others of `videos`. */
export function MusicVideoRow({
  title,
  to,
  videos,
  action,
  loading,
}: {
  title: Phrase;
  to: string;
  videos: readonly MusicVideo[];
  action?: ReactNode;
  loading?: boolean;
}) {
  const row = videos.slice(0, IN_ROW);
  if (!row.length && !loading) return null;
  return (
    <ShelfRow
      title={tp(title)}
      to={to}
      icon={<PlaySquare />}
      action={action}
      count={row.length}
      first={row[0] && videoKeyOf(row[0].v)}
    >
      {loading
        ? Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="shelf-item skeleton-card" />
          ))
        : row.map((x, i) => (
            <div key={videoKeyOf(x.v)} className="shelf-item">
              <MusicVideoCard
                v={x.v}
                delay={i}
                onOpen={() => listVideos(title, to, videos)}
              />
            </div>
          ))}
    </ShelfRow>
  );
}
