// A playlist's own actions: Save (on this device, as the original app saves playlists) and Copy link
// for everyone; Edit and Delete for its owner. Used on playlist cards and in the playlist header.
import clsx from 'clsx';
import { Bookmark, BookmarkCheck, Copy, MoreVertical, PenLine, Trash2 } from 'lucide-react';
import { copyAndSay } from '../../lib/clipboard';
import { t } from '../../lib/i18n.ts';
import { deletePlaylistFlow, useSession } from '../../lib/queries';
import { isMine } from '../../lib/service';
import { toast } from '../../lib/store';
import { Button, IconButton, Menu, MenuItem } from '../ui';
import { openPlaylistEditor, playlistLink, useSavedPlaylist, type PlaylistRef } from './actions';
import '../../styles/playlist.css';

/** "Save" / "Saved" for a playlist (the playlist header). */
export function SavePlaylistButton({ p, size = 'sm' }: { p: PlaylistRef; size?: 'sm' | 'md' }) {
  const s = useSavedPlaylist(p);
  return (
    <Button size={size} icon={s.saved ? <BookmarkCheck /> : <Bookmark />} className={clsx('pl-save', s.saved && 'on')} disabled={s.busy} onClick={s.toggle} data-tip={s.saved ? t('Remove from Saved') : t('Save this playlist')}>
      {s.saved ? t('Saved') : t('Save')}
    </Button>
  );
}

/** The ⋯ menu of a playlist card (`songs`: how many it has beside its videos). Clicks stay in the menu (the card around it is a link). */
export function PlaylistCardMenu({ p, songs, className }: { p: PlaylistRef; songs?: number; className?: string }) {
  const session = useSession();
  const own = Boolean(session) && isMine(p.name);
  const s = useSavedPlaylist(p);
  const keep = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <span className={clsx('plc-menu', className)} onClick={keep} onPointerDown={(e) => e.stopPropagation()}>
      <Menu
        trigger={(open) => (
          <IconButton label={t('Playlist actions')} size="sm" onClick={open}>
            <MoreVertical />
          </IconButton>
        )}
      >
        {(close) => (
          <>
            <MenuItem
              icon={s.saved ? <BookmarkCheck /> : <Bookmark />}
              onClick={() => {
                close();
                s.toggle();
              }}
            >
              {s.saved ? t('Remove from Saved') : t('Save playlist')}
            </MenuItem>
            <MenuItem
              icon={<Copy />}
              onClick={() => {
                close();
                copyAndSay(playlistLink(p, songs), () => toast.success(t('Playlist link copied'), t('Paste it in Q-Chat, a Q-App or a message.')));
              }}
            >
              {t('Copy link')}
            </MenuItem>
            {own && (
              <>
                <div className="menu-sep" />
                <MenuItem
                  icon={<PenLine />}
                  onClick={() => {
                    close();
                    openPlaylistEditor({ mode: 'edit', name: p.name, identifier: p.identifier });
                  }}
                >
                  {t('Edit playlist')}
                </MenuItem>
                <MenuItem
                  icon={<Trash2 />}
                  danger
                  onClick={() => {
                    close();
                    void deletePlaylistFlow(p);
                  }}
                >
                  {t('Delete playlist')}
                </MenuItem>
              </>
            )}
          </>
        )}
      </Menu>
    </span>
  );
}
