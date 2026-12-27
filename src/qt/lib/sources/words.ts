// What a link to another Q-App says (components/SourceLink.tsx): always what really opens, which is
// not always the very thing it stands beside. One whole sentence each. Pure, so that it can be
// tested on its own.
import type { SourceTarget } from './links.ts';

/** What a press on the app's name opens. */
export function opensText({ app, opens }: SourceTarget): string {
  switch (opens) {
    case 'song':
      return `Open this song in ${app}`;
    case 'artist':
      return `Open the songs of this artist in ${app}`;
    case 'publisher':
      return `Open the songs of this publisher in ${app}`;
    case 'album':
      return `Open this album in ${app}`;
    case 'title':
      return `Open this title in ${app}`;
    case 'person':
      return `Open this person in ${app}`;
    case 'episode':
      return `Open this episode in ${app}`;
    case 'comment':
      return `Open this comment in ${app}`;
  }
}

/** The same, short, for a menu or a button. One that opens a list or an album says so. */
export function entryText({ app, opens }: SourceTarget): string {
  switch (opens) {
    case 'artist':
      return `Open the artist in ${app}`;
    case 'publisher':
      return `Open the publisher in ${app}`;
    case 'album':
      return `Open the album in ${app}`;
    default:
      return `Open in ${app}`;
  }
}

/** On the name of the app a comment was written in (`app`: as the comment has it). */
export function writtenText(app: string, { opens }: SourceTarget): string {
  switch (opens) {
    case 'title':
      return `Written in ${app}. Open this title there.`;
    case 'episode':
      return `Written in ${app}. Open this episode there.`;
    default:
      return `Written in ${app}. Open this comment there.`;
  }
}
