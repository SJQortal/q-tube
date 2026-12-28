import {
  Copy,
  EyeOff,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  MicVocal,
  MoreHorizontal,
  PlaySquare,
  User,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { APP_NAME } from '../../lib/appName';
import { copyAndSay } from '../../lib/clipboard';
import { hideChannel } from '../../lib/hidden';
import { t, tc } from '../../lib/i18n.ts';
import { toggleLiked, useIsLiked } from '../../lib/music/kept';
import { songPath } from '../../lib/music/paths';
import { addToQueue, playNext, watchVideo } from '../../lib/music/player';
import { pageOfArtist } from '../../lib/music/queries';
import type { Song } from '../../lib/music/types';
import { isVideoSong, videoOfSong } from '../../lib/music/videoSong';
import { channelPath, navigate } from '../../lib/router';
import { isMine, videoIdOf } from '../../lib/service';
import { songTarget } from '../../lib/sources/links';
import { videoLink } from '../../lib/startAt';
import { toast } from '../../lib/store';
import { SaveMenuLazy } from '../playlist/lazy';
import { OpenInSourceItem } from '../SourceLink';
import { IconButton, Menu, MenuItem } from '../ui';

const songLink = (song: Song) =>
  `qortal://APP/${encodeURIComponent(APP_NAME)}${songPath(song)}`;

/** What "Save to playlist" saves: a music video goes there as the video it is. */
function toSave(song: Song) {
  if (!isVideoSong(song)) return { song };
  const video = videoOfSong(song);
  const { title, artist, created } = song;
  return {
    ...video,
    identifier: videoIdOf(video.metadataId),
    title: artist ? `${artist} - ${title}` : title,
    created: created || null,
  };
}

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
  const [button, setButton] = useState<HTMLElement | null>(null);
  /** The one that was there when it was pressed: in the player the next one can start meanwhile. */
  const [saving, setSaving] = useState<Song | null>(null);
  return (
    <>
      <Menu
        up={up}
        label={t('Actions for {title}', { title: song.title })}
        trigger={(open) => (
          <IconButton
            label={t('More about “{title}”', { title: song.title })}
            data-tip={tc('more actions', 'More')}
            size="sm"
            className="song-more"
            onClick={(e) => {
              setButton(e.currentTarget);
              open();
            }}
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
            onSave={() => setSaving(song)}
            close={close}
          />
        )}
      </Menu>
      {saving && button && (
        <SaveMenuLazy
          save={toSave(saving)}
          anchor={button}
          onClose={() => setSaving(null)}
        />
      )}
    </>
  );
}

function SongActions({
  song,
  playing,
  onRemove,
  removeLabel,
  onSave,
  close,
}: {
  song: Song;
  playing?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  onSave: () => void;
  close: () => void;
}) {
  const liked = useIsLiked(song.key);
  const video = isVideoSong(song);
  const act = (what: () => void) => () => {
    close();
    what();
  };
  return (
    <>
      {!playing && (
        <>
          <MenuItem icon={<ListStart />} onClick={act(() => playNext(song))}>
            {t('Play next')}
          </MenuItem>
          <MenuItem icon={<ListEnd />} onClick={act(() => addToQueue(song))}>
            {t('Add to queue')}
          </MenuItem>
        </>
      )}
      <MenuItem
        icon={<Heart fill={liked ? 'currentColor' : 'none'} />}
        onClick={act(() => toggleLiked(song))}
      >
        {liked ? t('Remove from Liked songs') : tc('verb', 'Like')}
      </MenuItem>
      <MenuItem icon={<ListPlus />} onClick={act(onSave)}>
        {t('Save to playlist…')}
      </MenuItem>
      {onRemove && (
        <MenuItem icon={<X />} onClick={act(onRemove)}>
          {removeLabel ?? t('Remove from the queue')}
        </MenuItem>
      )}
      <div className="menu-sep" role="separator" />
      {video && (
        <MenuItem icon={<PlaySquare />} onClick={act(() => watchVideo(song))}>
          {t('Watch the video')}
        </MenuItem>
      )}
      {song.artist && (
        <MenuItem
          icon={<MicVocal />}
          onClick={act(() => navigate(pageOfArtist(song, song.artist!)))}
        >
          {t('Go to artist')}
        </MenuItem>
      )}
      <MenuItem
        icon={<User />}
        onClick={act(() => navigate(channelPath(song.name)))}
      >
        {t('Go to {name}’s channel', { name: song.name })}
      </MenuItem>
      <MenuItem
        icon={<Copy />}
        onClick={act(() =>
          video
            ? copyAndSay(videoLink(song.name, song.identifier), () =>
                toast.success(t('Link copied'))
              )
            : copyAndSay(songLink(song), () =>
                toast.success(t('Song link copied'))
              )
        )}
      >
        {t('Copy link')}
      </MenuItem>
      <OpenInSourceItem to={songTarget(song)} close={close} />
      {!isMine(song.name) && (
        <MenuItem icon={<EyeOff />} onClick={act(() => hideChannel(song.name))}>
          {t('Hide {name}', { name: song.name })}
        </MenuItem>
      )}
    </>
  );
}
