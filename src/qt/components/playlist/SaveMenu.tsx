// "Save to…" for one video: Watch later, your lists on this device, and your published playlists
// (each tick publishes that playlist again with the video added or taken out). For a song, which
// the lists on this device do not take, only the playlists. A popover beside
// the button on computers, a sheet from the bottom on phones. Loaded on demand.
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Clock, ListPlus, ListVideo, Search } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { HOST } from '../../lib/core';
import { qort } from '../../lib/format';
import { MOVIES, SERIES } from '../../lib/genres';
import { hostTop } from '../../lib/hostBars';
import { t, tn } from '../../lib/i18n.ts';
import type { Song } from '../../lib/music/types.ts';
import { playlistCount } from '../../lib/playlistSongs.ts';
import { unitFee } from '../../lib/publishVideo';
import { useMyPlaylists, useSavedLists, useSession, useToggleSaved } from '../../lib/queries';
import { WATCH_LATER } from '../../lib/service';
import { isSubwireEpisode } from '../../lib/sources/subwire.ts';
import { useLayer } from '../../lib/store';
import type { PlaylistCard } from '../../lib/types';
import { Modal, Skeleton, Spinner, useLayerRoot } from '../ui';
import { useVisible } from '../VideoCard';
import { openPlaylistEditor } from './actions';
import { isListed, setInPlaylist, usePlaylistContents, useRunningChange, type Listable } from './changes';
import { LoadError } from './LoadError';
import '../../styles/playlist.css';

export interface SaveTarget {
  name: string;
  identifier: string;
  metadataId: string;
  title: string;
  created?: number | null;
}

export interface SaveMenuProps {
  save: SaveTarget | { song: Song };
  /** The button it opened from (the popover sits beside it; focus goes back to it). */
  anchor: HTMLElement;
  onClose(): void;
}

/** Playlists that are a series or a collection of movies: songs have no place there. */
const isScreen = (p: PlaylistCard) => p.category === MOVIES || p.category === SERIES;

const PHONE = '(max-width: 760px)';
/** Playlists listed before "Show all". */
const FIRST = 8;

function Check({ checked, busy }: { checked: boolean; busy?: boolean }) {
  return busy ? <Spinner /> : <input type="checkbox" className="check" checked={checked} readOnly tabIndex={-1} aria-hidden="true" />;
}

function Row({ ref, checked, busy, disabled, onToggle, icon, children, sub }: { ref?: Ref<HTMLButtonElement>; checked: boolean; busy?: boolean; disabled?: boolean; onToggle(): void; icon?: ReactNode; children: ReactNode; sub?: ReactNode }) {
  return (
    <button ref={ref} type="button" role="menuitemcheckbox" aria-checked={checked} className={clsx('menu-item', 'svm-row', checked && 'on')} disabled={disabled || busy} aria-busy={busy || undefined} onClick={onToggle}>
      <Check checked={checked} busy={busy} />
      {icon}
      <span className="grow svm-label">
        <span className="truncate">{children}</span>
        {sub && <span className="faint truncate svm-sub">{sub}</span>}
      </span>
    </button>
  );
}

/**
 * One of your playlists, with whether it lists the video or song (read once the row is in view). It can
 * be ticked before that: the tick reads the playlist again, and publishes nothing when it is already in.
 */
function PlaylistRow({ p, save, showOwner }: { p: PlaylistCard; save: Listable; showOwner: boolean }) {
  const [ref, visible] = useVisible<HTMLButtonElement>('0px');
  const now = usePlaylistContents(p, visible).data;
  const change = useRunningChange(p, save);
  const listed = change.to ?? isListed(now, save);
  const title = now?.title || p.title;
  // The count tells apart playlists with the same title (one per season, say).
  const count = now && !now.removed ? playlistCount(now.videos, now.songs) : null;
  const sub = [showOwner ? p.name : null, now?.removed ? t('Deleted') : count, change.others ? t('publishing another change') : null].filter(Boolean).join(' · ');
  return (
    <Row ref={ref} checked={listed} busy={change.to !== undefined} disabled={now?.removed} onToggle={() => void setInPlaylist({ name: p.name, identifier: p.identifier, title }, save, !listed)} icon={<ListVideo />} sub={sub || undefined}>
      {title}
    </Row>
  );
}

/** Watch later and your lists on this device. */
function OnDevice({ video }: { video: SaveTarget }) {
  const saved = useSavedLists();
  const toggle = useToggleSaved();
  const has = (videos: { name: string; metadataId: string }[]) => videos.some((v) => v.name === video.name && v.metadataId === video.metadataId);
  const lib = saved.data ?? [];
  const setList = (listId: string, on: boolean) => toggle.mutate({ listId, video: { name: video.name, identifier: video.identifier, metadataId: video.metadataId, title: video.title, created: video.created }, on });
  return (
    <div className="svm-group" role="group" aria-label={t('On this device')}>
      {saved.isLoading ? (
        <Skeletons n={1} />
      ) : (
        <>
          <Row checked={has(lib.find((l) => l.id === WATCH_LATER)?.videos ?? [])} onToggle={() => setList(WATCH_LATER, !has(lib.find((l) => l.id === WATCH_LATER)?.videos ?? []))} icon={<Clock />}>
            {t('Watch later')}
          </Row>
          {lib
            .filter((l) => l.id !== WATCH_LATER)
            .map((l) => (
              <Row key={l.id} checked={has(l.videos)} onToggle={() => setList(l.id, !has(l.videos))} icon={<ListVideo />}>
                {l.title}
              </Row>
            ))}
        </>
      )}
    </div>
  );
}

function Content({ save, onClose }: { save: SaveTarget | { song: Song }; onClose(): void }) {
  const session = useSession();
  const mine = useMyPlaylists(Boolean(session));
  const fee = useQuery({ queryKey: ['unit-fee'], queryFn: unitFee, staleTime: 30 * 60_000 }).data ?? 0.01;
  const [filter, setFilter] = useState('');
  const [all, setAll] = useState(false);
  const key = (p: { name: string; identifier: string }) => `${p.name.toLowerCase()}/${p.identifier}`;
  const isSong = 'song' in save;
  const lists = useMemo(() => mine.data?.filter((p) => !isSong || !isScreen(p)), [mine.data, isSong]);
  const pls = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (lists ?? []).filter((p) => !f || p.title.toLowerCase().includes(f) || p.name.toLowerCase().includes(f));
  }, [lists, filter]);
  const shown = all || filter ? pls : pls.slice(0, FIRST);
  const owners = new Set((lists ?? []).map((p) => p.name.toLowerCase())).size;
  // A playlist is read by other apps, too: they know only videos.
  if (!isSong && isSubwireEpisode(save.metadataId))
    return (
      <div className="svm">
        <OnDevice video={save} />
      </div>
    );
  return (
    <div className="svm">
      {!isSong && (
        <>
          <OnDevice video={save} />
          <div className="menu-sep" />
        </>
      )}
      <div className="svm-head">{t('Your playlists')}</div>
      {session && <div className="faint svm-fee">{t('Each change publishes the playlist')} · {qort(fee, 2)}</div>}
      {!session ? (
        <p className="faint svm-note">{isSong ? t('Sign in with {host} to add songs to your playlists.', { host: HOST }) : t('Sign in with {host} to add videos to your playlists.', { host: HOST })}</p>
      ) : mine.isLoading ? (
        <Skeletons n={3} />
      ) : mine.isError && !lists ? (
        <div className="svm-error">
          <LoadError what={t('Your playlists could not be loaded.')} error={mine.error} retry={() => void mine.refetch()} />
        </div>
      ) : !lists?.length ? (
        <p className="faint svm-note">{t('You have no published playlists yet.')}</p>
      ) : (
        <div className="svm-group svm-scroll" role="group" aria-label={t('Your playlists')}>
          {(lists.length > FIRST || filter) && (
            <div className="input-wrap svm-filter">
              <Search />
              <input className="input" placeholder={tn(lists.length, 'Filter {n} playlist…', 'Filter {n} playlists…')} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('Filter your playlists')} />
            </div>
          )}
          {shown.map((p) => (
            <PlaylistRow key={key(p)} p={p} save={save} showOwner={owners > 1} />
          ))}
          {!shown.length && <p className="faint svm-note">{t('No playlist matches.')}</p>}
          {!all && !filter && pls.length > FIRST && (
            <button type="button" className="menu-item svm-more" onClick={() => setAll(true)}>
              <span className="grow">{tn(pls.length, 'Show all {n}', 'Show all {n}')}</span>
            </button>
          )}
        </div>
      )}
      <div className="menu-sep" />
      <button
        type="button"
        role="menuitem"
        className="menu-item"
        disabled={!session}
        onClick={() => {
          onClose();
          openPlaylistEditor(isSong ? { mode: 'new', start: { songs: [save.song] } } : { mode: 'new', addVideo: { name: save.name, metadataId: save.metadataId } });
        }}
      >
        <ListPlus />
        <span className="grow">{t('New playlist…')}</span>
      </button>
    </div>
  );
}

function Skeletons({ n }: { n: number }) {
  return (
    <div className="col gap-6 svm-skel" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} h={30} r={9} />
      ))}
    </div>
  );
}

/** The popover (computers) or sheet (phones). */
export default function SaveMenu({ save, anchor, onClose }: SaveMenuProps) {
  const [phone] = useState(() => matchMedia(PHONE).matches);
  const root = useLayerRoot();
  const boxRef = useRef<HTMLDivElement>(null);
  const tallest = useRef(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [tick, setTick] = useState(0);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const close = () => {
    anchor.focus({ preventScroll: true });
    onClose();
  };
  useLayer(!phone, close);

  // Placed under the button, or above it when there is more room there; kept beside it on scroll.
  useLayoutEffect(() => {
    if (phone) return;
    const a = anchor.getBoundingClientRect();
    const el = boxRef.current;
    if (!el) return;
    // Layout size, not getBoundingClientRect: the pop-in animation scales the menu while it opens.
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    // The side is picked for the tallest the menu has been: a filter that shrinks the list does not flip it.
    tallest.current = Math.max(tallest.current, h);
    const below = window.innerHeight - a.bottom - 8;
    const edge = 8 + hostTop();
    const above = a.top - edge;
    const up = below < tallest.current + 8 && above > below;
    const top = up ? Math.max(edge, a.top - 8 - h) : Math.min(a.bottom + 8, Math.max(edge, window.innerHeight - h - 8));
    // By the button's right edge, or by its left one where that would cover the side panel.
    const page = document.querySelector('.main')?.getBoundingClientRect().left ?? 0;
    const wish = a.right - w < page + 8 ? a.left : a.right - w;
    const left = Math.min(Math.max(8, wish), window.innerWidth - w - 8);
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
  }, [phone, anchor, tick]);

  useEffect(() => {
    if (phone) return;
    const width = window.innerWidth;
    let raf = 0;
    const onDown = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!boxRef.current?.contains(at) && !anchor.contains(at)) onCloseRef.current();
    };
    const follow = (e: Event) => {
      if (e.type === 'scroll' && boxRef.current?.contains(e.target as Node)) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const a = anchor.getBoundingClientRect();
        if (!anchor.isConnected || window.innerWidth !== width || a.bottom < 0 || a.top > window.innerHeight) onCloseRef.current();
        else setTick((n) => n + 1);
      });
    };
    // A size change of the list (playlists arriving) places it again.
    const ro = new ResizeObserver(() => setTick((n) => n + 1));
    if (boxRef.current) ro.observe(boxRef.current);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [phone, anchor]);

  // Focus moves into the menu once it is placed (the first placement only).
  const placed = pos !== null;
  useEffect(() => {
    if (!phone && placed) boxRef.current?.querySelector<HTMLElement>('[role^="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, [phone, placed]);

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') return close();
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(boxRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? []);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    items[e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length : i) - 1].focus({ preventScroll: true });
  };

  // Clicks inside must not reach the card or link the button sits in (React passes them up through the portal).
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  if (phone)
    return (
      <div onClick={stop} onPointerDown={stop}>
        <Modal open onClose={onClose} title={t('Save to…')} icon={<ListPlus />}>
          <Content save={save} onClose={onClose} />
        </Modal>
      </div>
    );
  return createPortal(
    <div
      ref={boxRef}
      className="menu floating svm-pop"
      role="menu"
      aria-label={t('Save “{title}” to', { title: 'song' in save ? save.song.title : save.title })}
      onKeyDown={onKey}
      onClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0, visibility: 'hidden' }}
    >
      <div className="svm-title">{t('Save to…')}</div>
      <Content save={save} onClose={onClose} />
    </div>,
    root,
  );
}
