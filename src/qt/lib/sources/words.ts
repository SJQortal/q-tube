// What a link to another Q-App says (components/SourceLink.tsx): always what really opens, which is
// not always the very thing it stands beside. One whole sentence each. Pure, so that it can be
// tested on its own.
import { t } from '../i18n.ts';
import type { SourceTarget } from './links.ts';

/** What a press on the app's name opens. */
export function opensText({ app, opens }: SourceTarget): string {
  switch (opens) {
    case 'song':
      return t('Open this song in {app}', { app });
    case 'artist':
      return t('Open the songs of this artist in {app}', { app });
    case 'publisher':
      return t('Open the songs of this publisher in {app}', { app });
    case 'album':
      return t('Open this album in {app}', { app });
    case 'collection':
      return t('Open this collection in {app}', { app });
    case 'title':
      return t('Open this title in {app}', { app });
    case 'person':
      return t('Open this person in {app}', { app });
    case 'episode':
      return t('Open this episode in {app}', { app });
    case 'comment':
      return t('Open this comment in {app}', { app });
  }
}

/** The same, short, for a menu or a button. One that opens a list or an album says so. */
export function entryText({ app, opens }: SourceTarget): string {
  switch (opens) {
    case 'artist':
      return t('Open the artist in {app}', { app });
    case 'publisher':
      return t('Open the publisher in {app}', { app });
    case 'album':
      return t('Open the album in {app}', { app });
    default:
      return t('Open in {app}', { app });
  }
}

/** On the name of the app a comment was written in (`app`: as the comment has it). */
export function writtenText(app: string, { opens }: SourceTarget): string {
  switch (opens) {
    case 'title':
      return t('Written in {app}. Open this title there.', { app });
    case 'episode':
      return t('Written in {app}. Open this episode there.', { app });
    default:
      return t('Written in {app}. Open this comment there.', { app });
  }
}
