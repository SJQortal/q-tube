import { otherTitle } from '../../lib/podcasts/episodes';
import type { VideoCard } from '../../lib/types';

/** The app that an episode is published with, when it is not Q-Tube: a small fact among the others. */
export function SourceName({
  v,
}: {
  /** `sourceId`: the id of the episode there. */
  v: { name: string; source?: 'subwire'; sourceId?: string } | null;
}) {
  return v?.source === 'subwire' ? (
    <span className="pod-source">SubWire</span>
  ) : null;
}

/** What an episode is called there, where its video has another title. */
export function OtherTitle({ v }: { v: VideoCard }) {
  const title = otherTitle(v);
  return title ? (
    <span className="pod-other-title truncate" title={title}>
      {`Also called “${title}”`}
    </span>
  ) : null;
}
