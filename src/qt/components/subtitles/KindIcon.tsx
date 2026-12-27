import { Bot, Captions, Ear, Languages, MessageSquareQuote, MicVocal } from 'lucide-react';
import { t, tc } from '../../lib/i18n.ts';
import type { AutoKind } from '../../lib/subtitles/describe';
import type { SubKind } from '../../lib/subtitles/find';
import { trackName } from '../../lib/subtitles/languages';

export interface KindInfo {
  /** The short word on the pill; none for normal subtitles. */
  pill: string;
  /** What it means, for the tooltip and screen readers. */
  help: string;
  /** For the row's aria-label ("for deaf and hard of hearing"). */
  spoken: string;
}

/** What a track's kind means. Auto tracks are named by how they were made. */
export function kindInfo(kind: SubKind, auto?: AutoKind, from?: string | null): KindInfo {
  if (auto === 'translated') {
    const language = from ? trackName(from).name : '';
    return {
      pill: tc('subtitles', 'Translated'),
      help: language ? t('Translated by a program from {language}', { language }) : t('Translated by a program'),
      spoken: language ? t('translated by a program from {language}', { language }) : t('translated by a program'),
    };
  }
  if (auto === 'transcribed') return { pill: tc('subtitles made by a program', 'Auto'), help: t('Made by a program; may have mistakes'), spoken: t('made by a program') };
  switch (kind) {
    case 'sdh':
      return { pill: 'CC', help: t('For deaf and hard of hearing: includes sounds and who is speaking'), spoken: t('for deaf and hard of hearing') };
    case 'forced':
      return { pill: tc('subtitles', 'Forced'), help: t('Only signs and lines in other languages'), spoken: t('forced: only signs and lines in other languages') };
    case 'commentary':
      return { pill: tc('subtitles', 'Commentary'), help: t('Someone talking about the video'), spoken: tc('subtitles', 'commentary') };
    default:
      return { pill: '', help: t('Subtitles: what is said'), spoken: '' };
  }
}

/** The 20 px icon every track row has, so normal tracks have one too. */
export function KindIcon({ kind, auto, size = 18 }: { kind: SubKind; auto?: AutoKind; size?: number }) {
  const props = { size, 'aria-hidden': true as const, className: 'qp-subs-kind' };
  if (auto === 'translated') return <Languages {...props} />;
  if (auto === 'transcribed') return <Bot {...props} />;
  if (kind === 'sdh') return <Ear {...props} />;
  if (kind === 'forced') return <MessageSquareQuote {...props} />;
  if (kind === 'commentary') return <MicVocal {...props} />;
  return <Captions {...props} />;
}
