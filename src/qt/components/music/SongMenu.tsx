import {
  Copy,
  EyeOff,
  Heart,
  ListEnd,
  ListStart,
  MicVocal,
  MoreHorizontal,
  User,
  X,
} from 'lucide-react';
import { APP_NAME } from '../../lib/appName';
import { copyAndSay } from '../../lib/clipboard';
import { hideChannel } from '../../lib/hidden';
import { toggleLiked, useIsLiked } from '../../lib/music/kept';
import { artistPath, songPath } from '../../lib/music/paths';
import { addToQueue, playNext } from '../../lib/music/player';
import type { Song } from '../../lib/music/types';
import { channelPath, navigate } from '../../lib/router';
import { isMine } from '../../lib/service';
import { songTarget } from '../../lib/sources/links';
import { toast } from '../../lib/store';
import { OpenInSourceItem } from '../SourceLink';
import { IconButton, Menu, MenuItem } from '../ui';

const songLink = (song: Song) =>
  `qortal://APP/${encodeURIComponent(APP_NAME)}${songPath(song)}`;

/** What can be done with one song. `playing`: it is the one in the player. `onRemove`: it is in a list it can be taken out of. */
export function SongMenu({
  song,
  playing,
  onRemove,
  removeLabel,
  up,
}: {
  song: Song;
  playing?: boolean;
  onRemove?: () => void;
  /** What its removal is called; without it, from the queue. */
  removeLabel?: string;
  up?: boolean;
}) {
  return (
    <Menu
      up={up}
      label={`Actions for ${song.title}`}
      trigger={(open) => (
        <IconButton
          label={`More about “${song.title}”`}
          data-tip="More"
          size="sm"
          className="song-more"
          onClick={open}
        >
          <MoreHorizontal />
        </IconButton>
      )}
    >
      {(close) => (
        <SongActions
          song={song}
          playing={playing}
          onRemove={onRemove}
          removeLabel={removeLabel}
          close={close}
        />
      )}
    </Menu>
  );
}

function SongActions({
  song,
  playing,
  onRemove,
  removeLabel = 'Remove from the queue',
  close,
}: {
  song: Song;
  playing?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  close: () => void;
}) {
  const liked = useIsLiked(song.key);
  const act = (what: () => void) => () => {
    close();
    what();
  };
  return (
    <>
      {!playing && (
        <>
          <MenuItem icon={<ListStart />} onClick={act(() => playNext(song))}>
            Play next
          </MenuItem>
          <MenuItem icon={<ListEnd />} onClick={act(() => addToQueue(song))}>
            Add to queue
          </MenuItem>
        </>
      )}
      <MenuItem
        icon={<Heart fill={liked ? 'currentColor' : 'none'} />}
        onClick={act(() => toggleLiked(song))}
      >
        {liked ? 'Remove from Liked songs' : 'Like'}
      </MenuItem>
      {onRemove && (
        <MenuItem icon={<X />} onClick={act(onRemove)}>
          {removeLabel}
        </MenuItem>
      )}
      <div className="menu-sep" role="separator" />
      {song.artist && (
        <MenuItem
          icon={<MicVocal />}
          onClick={act(() => navigate(artistPath(song.artist!)))}
        >
          Go to artist
        </MenuItem>
      )}
      <MenuItem
        icon={<User />}
        onClick={act(() => navigate(channelPath(song.name)))}
      >
        Go to {song.name}’s channel
      </MenuItem>
      <MenuItem
        icon={<Copy />}
        onClick={act(() =>
          copyAndSay(songLink(song), () => toast.success('Song link copied'))
        )}
      >
        Copy link
      </MenuItem>
      <OpenInSourceItem to={songTarget(song)} close={close} />
      {!isMine(song.name) && (
        <MenuItem icon={<EyeOff />} onClick={act(() => hideChannel(song.name))}>
          Hide {song.name}
        </MenuItem>
      )}
    </>
  );
}
