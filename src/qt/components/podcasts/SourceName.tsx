import { t } from '../../lib/i18n.ts';
import { otherTitle } from '../../lib/podcasts/episodes';
import { sourceLabel, sourceTarget } from '../../lib/sources/links';
import type { VideoCard } from '../../lib/types';
import { SourceLink } from '../SourceLink';

/**
 * The app that an episode is published with, when it is not Q-Tube: a small fact among the others,
 * which opens it there. `plain`: only its name, in a card that is itself a link.
 */
export function SourceName({
  v,
  plain,
}: {
  /** `sourceId`: the id of the episode there. */
  v: { name: string; source?: 'subwire'; sourceId?: string } | null;
  plain?: boolean;
}) {
  if (v?.source !== 'subwire') return null;
  const { name, source, sourceId } = v;
  return (
    <SourceLink
      className="pod-source"
      name={sourceLabel(source)}
      to={
        plain || !sourceId
          ? null
          : sourceTarget({ source, name, identifier: sourceId })
      }
    />
  );
}

/** What an episode is called there, where its video has another title. */
export function OtherTitle({ v }: { v: VideoCard }) {
  const title = otherTitle(v);
  return title ? (
    <span className="pod-other-title truncate" title={title}>
      {t('Also called “{title}”', { title })}
    </span>
  ) : null;
}
