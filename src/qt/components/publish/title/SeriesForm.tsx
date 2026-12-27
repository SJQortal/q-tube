// The TV Series publish form (Subscreen PublishPage, series fields): series title, first year,
// genre, description, poster, trailer, cast & crew, and the episodes (many files at once; season,
// episode and title from the file names). Episodes can go into one of the publisher's own series
// instead of a new one. It edits the draft only; TitlePublish reviews and publishes it. The publish
// window may hold the form in its own scrolling body or beside its header (publish-title.css).
import { AlertTriangle, ListOrdered, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { bytes } from '../../../lib/format';
import { t, tc, tn } from '../../../lib/i18n.ts';
import type { TitleFormProps } from '../../../lib/publishTitle';
import { useRecentNames, useSession } from '../../../lib/queries';
import { toast } from '../../../lib/store';
import type { EpisodeDraft } from '../../../lib/subscreen/types/publish';
import { draftsNeed, useMatchedDrafts } from '../../../lib/subtitles/drafts';
import { NameSwitch } from '../../NameSwitch';
import { SubsTray } from '../../subtitles/SubsEdit';
import { CollectionPicker } from './CollectionPicker';
import { CreditsFields } from './CreditsFields';
import { DuplicateCheck } from './DuplicateCheck';
import { EpisodeList } from './EpisodeList';
import { FormFoot, FormLoading } from './FormFoot';
import { PlaybackWarning } from './PlaybackWarning';
import { useTitlePort, type TitlePort } from './port';
import { PosterPicker } from './PosterPicker';
import { TitleFields } from './TitleFields';
import { TrailerPanel } from './TrailerPanel';
import { useJoinedSeries } from './useJoinedSeries';
import { useKeepFocus } from './useKeepFocus';
import { useDraftUpdate, useFrameQueue, usePlaybackProblems, useYear } from './useTitleForm';
import { firstSnapshot, listCodes, MAX_EPISODES, suggestFromFile, titledByFile, yearWithoutFile } from './util';
import { PublicNodeNote, VideoDrop } from './VideoDrop';
import '../../../styles/publish-title.css';

export default function SeriesForm(props: TitleFormProps) {
  const { port, failed, retry } = useTitlePort();
  if (!port) return <FormLoading failed={failed} retry={retry} />;
  return <SeriesFormBody {...props} port={port} />;
}

function SeriesFormBody({ port, name, onNameChange, draft, onDraft, onReview, busy, publicNode, onKind, openGenres }: TitleFormProps & { port: TitlePort }) {
  const update = useDraftUpdate(draft, onDraft);
  const [year, setYear] = useYear(port, draft, update);
  useFrameQueue(port, draft, update);
  const session = useSession();
  const recent = useRecentNames();
  const ep = port.episodes;
  const episodes = draft.episodes;
  const { joining, series: joined, reading, choose: chooseSeries } = useJoinedSeries(port, name, draft, update);
  const [posterBusy, setPosterBusy] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useKeepFocus(body);
  const changeEpisodes = useCallback((change: (list: EpisodeDraft[]) => EpisodeDraft[]) => update((d) => ({ ...d, episodes: change(d.episodes) })), [update]);

  const files = useMemo(() => [...episodes.map((e) => e.file), draft.trailer], [episodes, draft.trailer]);
  const subVideos = useMemo(
    () =>
      episodes.map((e) => ({
        target: e.file,
        name: e.file.name,
        season: e.season,
        episode: e.episode,
        title: [port.series.formatEpisodeCode(e.season, e.episode, e.episodeKind), e.title || e.file.name].filter(Boolean).join(' · '),
      })),
    [episodes, port],
  );
  const subs = useMatchedDrafts(subVideos).filter((d) => !d.target || subVideos.some((v) => v.target === d.target));
  const problemsFor = usePlaybackProblems(port, files);
  const unplayable = episodes.map((e) => ({ name: e.file.name, key: ep.fileKey(e.file), problems: problemsFor(e.file) || [] })).filter((x) => x.problems.length);
  const duplicates = useMemo(() => ep.duplicateEpisodeCodes(episodes), [ep, episodes]);

  // The series' own episodes count towards the limit, and new ones should not repeat their codes.
  const room = MAX_EPISODES - (joined?.count ?? 0);
  const tooMany = Math.min(episodes.length, episodes.length - room);
  const atMost =
    joining && joined
      ? tn(MAX_EPISODES, 'A series holds at most {n} episode, and “{title}” already has {count}.', 'A series holds at most {n} episodes, and “{title}” already has {count}.', { title: joining.title, count: joined.count })
      : tn(MAX_EPISODES, 'A series holds at most {n} episode.', 'A series holds at most {n} episodes.');
  const takenCodes = joined ? [...new Set(episodes.map((e) => port.series.formatEpisodeCode(e.season, e.episode, e.episodeKind)).filter((c) => c && joined.codes.has(c)))] : [];

  const addFiles = (picked: File[]) => {
    const guess = joining ? {} : suggestFromFile(port, draft, year, picked[0].name);
    let left = 0;
    update((d) => {
      const title = guess.title ?? d.title;
      const have = new Set(d.episodes.map((e) => ep.fileKey(e.file)));
      // In episode order, so the last ones are left out when there is no room for all.
      let files = ep.addEpisodeFiles([], picked.filter((f) => !have.has(ep.fileKey(f)))).map((e) => e.file);
      left = Math.max(0, files.length - Math.max(0, room - d.episodes.length));
      files = files.slice(0, files.length - left);
      return { ...d, title, episodes: ep.retitleEpisodeDrafts(ep.addEpisodeFiles(d.episodes, files, title), title) };
    });
    if (guess.year) setYear(guess.year);
    if (left) toast.error(tn(left, '{n} file left out', '{n} files left out'), atMost);
  };

  // The title and year their names gave go with them.
  const clearAll = () => {
    const named = !joining && episodes.some((e) => titledByFile(port, draft, e.file.name));
    update((d) => ({ ...d, episodes: [], title: named ? '' : d.title }));
    if (!joining) setYear(yearWithoutFile(year));
  };

  const yearInvalid = Boolean(year.text) && !port.years.validYear(year.text);
  const missing = [
    !draft.title.trim() && tc('to add', 'a title'),
    year.unconfirmed && tc('to add', 'confirmation of the release year'),
    yearInvalid && tc('to add', 'a valid release year'),
    !episodes.length && tc('to add', 'at least one episode'),
  ].filter((x): x is string => Boolean(x));
  const credits = draft.credits ?? [];
  const totalBytes = episodes.reduce((sum, e) => sum + e.file.size, 0);
  const summary = [
    episodes.length && `${tn(episodes.length, '{n} episode', '{n} episodes')} · ${bytes(totalBytes)}`,
    subs.length > 0 && tn(subs.length, '{n} subtitle file', '{n} subtitle files'),
    joining && t('added to “{title}”', { title: joining.title }),
    !joining && draft.trailer && t('trailer'),
    !joining && credits.length > 0 && tn(credits.length, '{n} person in cast & crew', '{n} people in cast & crew'),
  ]
    .filter(Boolean)
    .join(' · ');
  const blocked = posterBusy
    ? t('Preparing the poster…')
    : reading
      ? t('Reading the episodes of “{title}”…', { title: joining?.title ?? '' })
      : tooMany > 0
        ? tn(tooMany, 'Remove {n} episode to continue.', 'Remove {n} episodes to continue.')
        : episodes.length
          ? (draftsNeed(subs) ?? undefined)
          : undefined;
  const firstFrames = episodes[0]?.frames;
  const snapshots = firstFrames?.status === 'done' && firstFrames.readable ? firstFrames.extracts : undefined;

  return (
    <>
      <div ref={body} className="pub-body pt-body" tabIndex={-1}>
        <fieldset className="pt-lock" disabled={busy}>
          <div className="pt-as">
            {session && <NameSwitch value={name} names={session.names} primary={session.primaryName} recent={recent} onChange={onNameChange} disabled={busy} />}
          </div>

          <CollectionPicker port={port} kind="series" owner={name} title={draft.title} value={joining} disabled={busy} onChange={chooseSeries} />
          {joining && (
            <p className="pt-join-note">
              {joined
                ? tn(
                    joined.count,
                    'Adding episodes to “{title}”, which has {n} episode. The series keeps its title, poster and cast & crew.',
                    'Adding episodes to “{title}”, which has {n} episodes. The series keeps its title, poster and cast & crew.',
                    { title: joining.title },
                  )
                : t('Adding episodes to “{title}”. The series keeps its title, poster and cast & crew.', { title: joining.title })}
            </p>
          )}

          <div className="pt-grid">
            <aside className="pt-side">
              <PosterPicker port={port} value={draft.coverImage} fallback={firstSnapshot(firstFrames)} frames={snapshots} disabled={busy} onChange={(coverImage) => update((d) => ({ ...d, coverImage }))} onBusy={setPosterBusy} />
              {!joining && (
                <TrailerPanel port={port} file={draft.trailer} poster={draft.coverImage || firstSnapshot(firstFrames)} publicNode={publicNode} disabled={busy} onChange={(trailer) => update((d) => ({ ...d, trailer }))} />
              )}
            </aside>
            <div className="pt-main">
              <TitleFields port={port} draft={draft} update={update} year={year} setYear={setYear} disabled={busy} joining={joining?.title} onKind={onKind} openGenres={openGenres} />
              <DuplicateCheck port={port} kind="series" title={draft.title} year={port.years.validYear(year.text)} name={name} enabled={!joining} />
            </div>
          </div>

          <section className="pt-section" aria-labelledby="pt-series-episodes">
            <div className="pt-section-head">
              <h3 id="pt-series-episodes">{episodes.length ? t('Episodes ({count})', { count: episodes.length }) : t('Episodes')}</h3>
              <div className="pt-row">
                <button type="button" className="btn btn-sm" disabled={busy || episodes.length < 2} onClick={() => changeEpisodes(ep.sortEpisodeDrafts)}>
                  <ListOrdered aria-hidden="true" />
                  {t('Sort by episode')}
                </button>
                {episodes.length > 0 && (
                  <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={clearAll}>
                    <Trash2 aria-hidden="true" />
                    {tc('episodes', 'Clear all')}
                  </button>
                )}
              </div>
            </div>
            <VideoDrop
              multiple
              compact={episodes.length > 0}
              label={t('Add episodes')}
              subtitles
              hint={episodes.length ? t('Drop more episodes here, or their subtitle files: S01E02 in the name finds the episode.') : t('Drop your episode files here: names like S01E02 set the season and episode numbers.')}
              disabled={busy}
              onFiles={addFiles}
            />
            {duplicates.size > 0 && (
              <div className="pub-note warning pt-dup-codes" role="alert">
                <AlertTriangle aria-hidden="true" />
                <div>{t('More than one episode uses {codes}. Check the season and episode numbers before publishing.', { codes: [...duplicates].join(', ') })}</div>
              </div>
            )}
            {joining && takenCodes.length > 0 && (
              <div className="pub-note warning" role="alert">
                <AlertTriangle aria-hidden="true" />
                <div>{t('“{title}” already has {codes}. Check the season and episode numbers before publishing.', { title: joining.title, codes: listCodes(takenCodes) })}</div>
              </div>
            )}
            {tooMany > 0 && (
              <div className="pub-note danger" role="alert">
                <AlertTriangle aria-hidden="true" />
                <div>{`${atMost} ${tn(tooMany, 'Remove {n} episode to publish.', 'Remove {n} episodes to publish.')}`}</div>
              </div>
            )}
            <PlaybackWarning port={port} files={unplayable} total={episodes.length} noun="episode" />
            {publicNode && <PublicNodeNote files={episodes.map((e) => e.file)} noun="episode" />}
            {episodes.length > 0 && <SubsTray videos={subVideos} />}
            {episodes.length > 0 && (
              <EpisodeList
                port={port}
                episodes={episodes}
                seriesTitle={draft.title}
                disabled={busy}
                unplayable={new Set(unplayable.map((u) => u.key))}
                onChange={changeEpisodes}
              />
            )}
          </section>

          {!joining && (
            <section className="pt-section" aria-labelledby="pt-series-credits">
              <h3 id="pt-series-credits">{t('Cast & crew')}</h3>
              <CreditsFields port={port} credits={credits} disabled={busy} onChange={(next) => update((d) => ({ ...d, credits: next }))} />
            </section>
          )}
        </fieldset>
      </div>
      <FormFoot missing={missing} blocked={blocked} summary={summary || t('Ready')} busy={busy} onReview={onReview} />
    </>
  );
}
