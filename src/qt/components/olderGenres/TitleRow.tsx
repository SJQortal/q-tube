// One older title on the page that gives them new genres (pages/OlderGenres.tsx): what it is, the
// genre it had, and what to pick from.
import clsx from 'clsx';
import { AlertTriangle, Clock, Lightbulb } from 'lucide-react';
import { memo, useMemo } from 'react';
import { HOST } from '../../lib/core';
import { filedAs, genreName, MUSIC, shownGenre } from '../../lib/genres';
import { t, tn, tr } from '../../lib/i18n.ts';
import { genreSaid } from '../../lib/olderGenres/hint';
import { isKindOfMusic } from '../../lib/olderGenres/picks';
import type { OlderTitle } from '../../lib/olderGenres/titles';
import { useCard, usePlaylistSummary } from '../../lib/queries';
import { Link, watchPath } from '../../lib/router';
import {
  playlistTitleRef,
  screenTitlePath,
  videoTitleRef,
} from '../../lib/subscreen';
import { PlaylistPicture } from '../playlist/PlaylistPicture';
import { Thumb, useVisible } from '../VideoCard';
import { GenreChoice } from './GenreChoice';

/** A series is published again through its playlists, or episode by episode without one. */
function partsNote({ playlist, parts, kind }: OlderTitle): string {
  if (kind !== 'series' || (playlist && parts.length === 1)) return '';
  if (playlist)
    return tn(
      parts.length,
      '{n} playlist, a fee for each',
      '{n} playlists, a fee for each'
    );
  return parts.length === 1
    ? t('1 episode without a playlist')
    : tn(
        parts.length,
        '{n} episode without a playlist, a fee for each',
        '{n} episodes without a playlist, a fee for each'
      );
}

export const TitleRow = memo(function TitleRow({
  name,
  title: older,
  music,
  picks,
  taken,
  asked,
  problem,
  disabled,
  onPick,
}: {
  name: string;
  title: OlderTitle;
  /** Its kinds of music are what to pick. */
  music?: boolean;
  picks: readonly number[];
  /** A Stop in GO deleted what was sent of it. */
  taken: boolean;
  /** Hub may still send it, from before the page was closed. */
  asked: boolean;
  /** Why it was not published. */
  problem?: string;
  disabled: boolean;
  onPick: (t: OlderTitle, genres: readonly number[]) => void;
}) {
  const [ref, visible] = useVisible<HTMLAnchorElement>('300px');
  const { playlist } = older;
  const [part] = older.parts;
  const card = useCard(name, part.identifier, visible && !playlist);
  const list = usePlaylistSummary(
    playlist ? { name, ...playlist } : null,
    visible
  );
  // QDN lists a title cut short.
  const full = older.kind === 'series' ? list.data?.title : card.data?.title;
  const title = full || older.title;
  const said = useMemo(
    () => genreSaid(older.halves, older.title, older.text),
    [older]
  );
  const about = [
    older.old
      ? t('Until now: {genre}', { genre: shownGenre(older.old) })
      : older.kind === 'video'
        ? t('No category so far')
        : t('No genre so far'),
    older.kind === 'movie' && card.data?.year,
    partsNote(older),
    picks.length > 1 && t('Main one: {genre}', { genre: genreName(picks[0]) }),
  ].filter(Boolean);
  const to =
    older.kind === 'video'
      ? watchPath(name, part.identifier)
      : screenTitlePath(
          playlist
            ? playlistTitleRef(name, playlist.identifier)
            : videoTitleRef(name, part.identifier)
        );
  // Rock says that it is music too.
  const without = (list: readonly number[]) => list.filter((g) => g !== MUSIC);
  const likely = older.halves.length ? older.halves : older.has;
  const note = problem
    ? t('Not published: {reason}', { reason: tr(problem) })
    : taken &&
      t(
        'The Stop in {host} deleted what was sent of it, so it does not open until you publish it again.',
        { host: HOST }
      );
  return (
    <li
      className={clsx(
        'og-row',
        picks !== older.has && picks.length > 0 && 'picked'
      )}
    >
      <Link
        ref={ref}
        to={to}
        className="og-pic"
        tabIndex={-1}
        aria-hidden="true"
      >
        {playlist ? (
          <PlaylistPicture image={list.data?.image} waiting={!list.isFetched} />
        ) : (
          <Thumb
            name={name}
            metadataId={part.identifier}
            durationSec={older.kind === 'series' ? null : card.data?.duration}
            visible={visible}
            hoverable={false}
            progress={0}
          />
        )}
      </Link>
      <div className="og-about">
        <Link to={to} className="og-title clamp-2">
          {title}
        </Link>
        <p className="og-was">{about.join(' · ')}</p>
        {said && (
          <p className="og-hint">
            <Lightbulb aria-hidden="true" />
            <span>
              {said.where === 'title'
                ? t('Its title says “{words}”', { words: said.words })
                : t('Its description says “{words}”', { words: said.words })}
            </span>
          </p>
        )}
        {asked && (
          <p className="og-hint og-asked">
            <Clock aria-hidden="true" />
            <span>
              {t('{host} was asked about it and may still send it', {
                host: HOST,
              })}
            </span>
          </p>
        )}
        {note && (
          <p className="og-hint og-problem">
            <AlertTriangle aria-hidden="true" />
            <span>{note}</span>
          </p>
        )}
      </div>
      <GenreChoice
        kind={music ? 'music' : older.kind}
        likely={music || picks.some(isKindOfMusic) ? without(likely) : likely}
        value={music ? without(picks) : picks}
        onChange={(next) =>
          onPick(older, music ? (filedAs('music', next).genres ?? []) : next)
        }
        what={title}
        disabled={disabled}
      />
    </li>
  );
});
