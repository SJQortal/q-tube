import type { ReactNode } from 'react';
import type { Chapter } from '../lib/format';
import type { VideoCard, VideoDetail } from '../lib/types';

/** What the parts of a display are given; `nav` is the display itself, with what its own parts need. */
export interface PartProps<Nav = WatchDisplay> {
  nav: Nav;
  video: VideoDetail;
}
export interface HeadProps<Nav = WatchDisplay> extends PartProps<Nav> {
  actions: ReactNode;
  subscribe: ReactNode;
  chapters: readonly Chapter[];
  /** Goes to a moment of the video. */
  seek: (seconds: number) => void;
}

/**
 * The Watch page with a look of its own, and what plays after the video in it: Music and Podcasts
 * have one each. Its parts come with it, so that the Watch page of other videos has nothing of them.
 */
export interface WatchDisplay {
  /** The class of the page. */
  look: string;
  /** What opens in it is listened to: Home has it under Continue listening. */
  podcast?: boolean;
  /** Where a video opens in this display. */
  pathOf: (name: string, identifier: string) => string;
  /** One of its list is another video now (their videoKey): that one plays in its place. */
  onMoved?: (from: string, to: string) => void;
  next: VideoCard | null;
  previous: VideoCard | null;
  /** The picture of a video that has none of its own. */
  cover?: string | null;
  // (Written as methods: a part may ask for more of its own `nav`.)
  ui: {
    Backdrop(props: { poster?: string | null }): ReactNode;
    /** The title, who published it, and the buttons. */
    Head(props: HeadProps): ReactNode;
    /** Under the description. */
    More(props: PartProps): ReactNode;
    Queue(props: { nav: WatchDisplay }): ReactNode;
  };
}
