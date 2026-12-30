// Says which chosen files Hub or GO may not play (MKV, H.265, AC-3 sound…) and how to fix them
// (Subscreen PlaybackWarning). Publishing still works: the warning only says what viewers would get.
import { AlertTriangle } from 'lucide-react';
import { t, tn } from '../../../lib/i18n.ts';
import type { PlaybackProblem } from '../../../lib/subscreen/utils/videoFormat';
import type { TitlePort } from './port';

const SHOWN = 4;

type Noun = 'file' | 'episode' | 'trailer';

function oneFile(noun: Noun, silent: boolean): string {
  if (noun === 'episode') return silent ? t('This episode will be silent in Hub') : t('This episode won’t play in Hub');
  if (noun === 'trailer') return silent ? t('This trailer will be silent in Hub') : t('This trailer won’t play in Hub');
  return silent ? t('This file will be silent in Hub') : t('This file won’t play in Hub');
}

/** Only episodes come in numbers: a title has one file and one trailer. */
function someEpisodes(count: number, total: number, silent: boolean): string {
  if (count === total)
    return silent
      ? tn(total, '{n} episode will be silent in Hub', '{n} episodes will be silent in Hub')
      : tn(total, '{n} episode won’t play in Hub', '{n} episodes won’t play in Hub');
  return silent
    ? tn(total, '{count} of {n} episode will be silent in Hub', '{count} of {n} episodes will be silent in Hub', { count })
    : tn(total, '{count} of {n} episode won’t play in Hub', '{count} of {n} episodes won’t play in Hub', { count });
}

export function PlaybackWarning({
  port,
  files,
  total = files.length,
  noun = 'file',
}: {
  port: TitlePort;
  files: Array<{ name: string; problems: PlaybackProblem[] }>;
  /** How many files were checked, for "2 of 8 episodes". */
  total?: number;
  noun?: Noun;
}) {
  if (!files.length) return null;
  const f = port.format;
  const silent = files.every((item) => f.onlySoundProblems(item.problems));
  const fix =
    files.length === 1
      ? t('Convert it to MP4 with AV1 video and Opus sound before publishing.')
      : t('Convert them to MP4 with AV1 video and Opus sound before publishing.');
  const single = files.length === 1 && total === 1;
  const heading = single ? oneFile(noun, silent) : someEpisodes(files.length, total, silent);

  return (
    <div className="pub-note warning pt-playback" role="status">
      <AlertTriangle aria-hidden="true" />
      <div>
        <strong>{heading}</strong>
        {single ? (
          <p>{`${f.describePlaybackProblems(files[0].problems)} ${fix}`}</p>
        ) : (
          <>
            <ul>
              {files.slice(0, SHOWN).map((item) => (
                <li key={item.name}>{`${item.name}: ${f.shortPlaybackProblems(item.problems)}`}</li>
              ))}
              {files.length > SHOWN && <li>{tn(files.length - SHOWN, 'and {n} more', 'and {n} more')}</li>}
            </ul>
            <p>{fix}</p>
          </>
        )}
      </div>
    </div>
  );
}
