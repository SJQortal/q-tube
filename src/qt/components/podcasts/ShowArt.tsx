import clsx from 'clsx';
import { memo } from 'react';
import { showPath } from '../../lib/podcasts/paths';
import type { PodcastShow } from '../../lib/podcasts/queries';
import { usePoster } from '../../lib/queries';
import { Link } from '../../lib/router';
import { Ago } from '../Ago';
import { T } from '../T';
import { Avatar } from '../ui';
import { useVisible } from '../VideoCard';

/** The picture of its newest episode: a channel with several shows has only one of its own. */
function EpisodeArt({
  show,
  visible,
}: {
  show: PodcastShow;
  visible: boolean;
}) {
  const { name, metadataId } = show.episodes[0].row.v;
  const { data: src } = usePoster(name, metadataId, visible);
  return src ? <img src={src} alt="" draggable={false} /> : null;
}

/** A show's picture, square: its channel's, or its newest episode's. `size`: of the letters, when there is no picture. */
export function ShowArt({
  show,
  size = 48,
  visible = true,
  className,
}: {
  show: PodcastShow;
  size?: number;
  visible?: boolean;
  className?: string;
}) {
  return (
    <span className={clsx('pod-art', className)} aria-hidden="true">
      <Avatar name={show.channel} size={size} ring={false} />
      {show.part && <EpisodeArt show={show} visible={visible} />}
    </span>
  );
}

export const ShowCard = memo(function ShowCard({
  show,
}: {
  show: PodcastShow;
}) {
  const [ref, visible] = useVisible<HTMLAnchorElement>();
  const { episodes, title } = show;
  return (
    <Link ref={ref} to={showPath(show)} className="pod-show" title={title}>
      <ShowArt show={show} size={168} visible={visible} />
      <b className="clamp-2">{title}</b>
      <span className="truncate">
        {/* (How many there are is known on its own page: the list has only some of a daily show's.) */}
        <T
          text="Newest {when}"
          vars={{ when: <Ago at={episodes[0].row.v.created} /> }}
        />
      </span>
    </Link>
  );
});
