// The first step of linking a video: find its file on QDN, by words or by its link. Before anything is
// typed your own files are here, those that are not on Q-Tube yet first.
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Film, Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { bytes, timeAgo } from '../../lib/format';
import { useHiddenKeys } from '../../lib/hidden';
import { isHiddenName } from '../../lib/hiddenNames.ts';
import { t, tc, tn } from '../../lib/i18n.ts';
import { fileOfLink, filesToLink, listingOfFile, looksLikeLink, titleOfFile } from '../../lib/linkVideo.ts';
import { errorText } from '../../lib/store';
import { EmptyState, IconButton, Skeleton, useDebounced } from '../ui';
import { Thumb, useVisible } from '../VideoCard';
import { findFiles, listingsOf, type FoundFile } from './linkFile';

const PAGE = 30;
const NONE: ReadonlySet<string> = new Set();

export function LinkFind({
  text,
  onText,
  owner,
  onPick,
}: {
  text: string;
  onText: (text: string) => void;
  /** The name it is published as: its files are offered. */
  owner: string | null;
  onPick: (file: FoundFile) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const typed = useDebounced(text.trim(), 300);
  // One letter finds everything: your own files stay until there are two.
  const q = typed.length > 1 ? typed : '';
  const isLink = Boolean(fileOfLink(q)) || looksLikeLink(q);
  const about = q || `@${owner ?? ''}`;
  const [shown, setShown] = useState({ about, limit: PAGE });
  const limit = shown.about === about ? shown.limit : PAGE;
  const hidden = useHiddenKeys();
  const found = useQuery({
    queryKey: ['link-files', about, limit],
    queryFn: () => findFiles(q, owner, limit),
    enabled: Boolean(q || owner),
    staleTime: 60_000,
    placeholderData: (before, query) => (query?.queryKey[1] === about ? before : undefined),
  });
  const listed = useQuery({
    queryKey: ['link-listed', owner],
    queryFn: () => listingsOf(owner!),
    enabled: Boolean(owner),
    staleTime: 60_000,
  });
  const onTube = listed.data ?? NONE;
  const rows = useMemo(
    () => filesToLink(found.data?.rows ?? [], { own: owner, listed: onTube, hidden: (name) => isHiddenName(hidden, name) }),
    [found.data, owner, onTube, hidden]
  );
  // The order of your own files needs to know which are on Q-Tube.
  const waiting = (found.isLoading && Boolean(q || owner)) || (!q && Boolean(owner) && listed.isLoading);

  return (
    <div className="pub-find">
      <p className="pub-hint">{t('Put a video on Q-Tube that is on QDN already, from any app. The file stays where it is: only its title, picture and details are published.')}</p>
      <div className="input-wrap pub-find-field" role="search">
        <Search aria-hidden="true" />
        <input
          ref={input}
          className="input"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          maxLength={400}
          placeholder={t('Search QDN, or paste a link')}
          aria-label={t('Find a video file on QDN')}
          data-first
          value={text}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !text) return;
            e.preventDefault();
            e.stopPropagation();
            onText('');
          }}
        />
        {text && (
          <span className="input-trail">
            <IconButton
              label={tc('a search box', 'Clear')}
              size="sm"
              onClick={() => {
                onText('');
                input.current?.focus();
              }}
            >
              <X />
            </IconButton>
          </span>
        )}
      </div>

      {(q || owner) && <h3 className="pub-find-head">{q ? t('Video files on QDN') : t('Your video files')}</h3>}
      {waiting ? (
        <ul className="pub-files" aria-busy="true" aria-label={t('Loading')}>
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="pub-file-row">
              <span className="pub-file-thumb">
                <Skeleton h="100%" r={0} />
              </span>
              <span className="pub-file-text">
                <Skeleton w="62%" h={13} />
                <Skeleton w="38%" h={11} />
              </span>
            </li>
          ))}
        </ul>
      ) : found.isError ? (
        <EmptyState
          icon={<Film />}
          title={t('Could not search QDN')}
          action={
            <button type="button" className="btn" onClick={() => void found.refetch()}>
              {t('Try again')}
            </button>
          }
        >
          {errorText(found.error)}
        </EmptyState>
      ) : rows.length ? (
        <>
          <ul className="pub-files">
            {rows.map((r) => (
              <FileRow key={`${r.name}/${r.identifier}`} file={r} onTube={onTube} own={r.name === owner} onPick={onPick} />
            ))}
          </ul>
          {found.data?.more && (
            <button type="button" className="btn pub-find-more" disabled={found.isFetching} onClick={() => setShown({ about, limit: limit + PAGE })}>
              {found.isFetching ? t('Loading…') : t('Show more')}
            </button>
          )}
        </>
      ) : q ? (
        <EmptyState icon={<Film />} title={isLink ? t('No video file at this link') : t('No video files for “{text}”', { text: q })}>
          {isLink ? t('A link to a video on Q-Tube works, and one like qortal://VIDEO/name/identifier.') : t('Try other words, the name of its publisher, or paste its link.')}
        </EmptyState>
      ) : owner ? (
        <EmptyState icon={<Film />} title={t('No video files of yours yet')}>
          {t('Search for any other video on QDN, or paste its link.')}
        </EmptyState>
      ) : null}
      <p className="sr-only" role="status">
        {!waiting && q && rows.length ? tn(rows.length, '{n} video file', '{n} video files') : ''}
      </p>
    </div>
  );
}

function FileRow({ file, onTube, own, onPick }: { file: FoundFile; onTube: ReadonlySet<string>; own: boolean; onPick: (f: FoundFile) => void }) {
  const [box, visible] = useVisible<HTMLLIElement>();
  const listing = listingOfFile(file.identifier);
  const listed = Boolean(own && listing && onTube.has(listing));
  return (
    <li ref={box}>
      <button type="button" className="pub-file-row" onClick={() => onPick(file)}>
        <span className="pub-file-thumb">
          {/* Its picture is in its listing: of your own files it is known whether there is one. */}
          {listing && (listed || !own) ? (
            <Thumb name={file.name} metadataId={listing} visible={visible} hoverable={false} progress={0} />
          ) : (
            <span className="pub-file-icon" aria-hidden="true">
              <Film />
            </span>
          )}
        </span>
        <span className="pub-file-text">
          <span className="pub-file-title">{titleOfFile(file)}</span>
          <span className="pub-file-meta">
            {listed && <span className="badge">{t('On Q-Tube')}</span>}
            {[own ? null : file.name, bytes(file.size), timeAgo(file.updated ?? file.created)].filter(Boolean).join(' · ')}
          </span>
        </span>
        <ChevronRight className="pub-file-go" aria-hidden="true" />
      </button>
    </li>
  );
}
