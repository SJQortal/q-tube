// The window that links a video that is on QDN already: find its file, check the details, publish.
// Only a listing goes out (and the playlist it is added to): the file stays where it is, under the
// name it has. Its length and thumbnails come from the file, so the node fetches it first, while the
// details are filled in. The identifiers are drawn once: trying again sends the same listing.
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { AlertTriangle, ArrowLeft, Check, ChevronDown, Film, Info, Link2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HOST, search } from '../../lib/core';
import { bytes, duration as clock, qort } from '../../lib/format';
import { chosenGenres, filedKind, filedWith, GENRE_WORDS, oldChoice, talkOf, type Filed, type VideoKind } from '../../lib/genres';
import { t, tc } from '../../lib/i18n.ts';
import { linkedFile, listingOfFile, titleOfFile } from '../../lib/linkVideo.ts';
import {
  alreadyOnQdn,
  buildLinked,
  newPlaylistKeys,
  newVideoKeys,
  oneLine,
  playlistBody,
  playlistResource,
  publishResources,
  resourceKey,
  sentBeforeStop,
  TITLE_MAX,
  unitFee,
  type PlaylistChoice,
  type PlaylistKeys,
  type PublishResource,
  type ResourceStatus,
  type VideoKeys,
} from '../../lib/publishVideo';
import { playlistChanged, queryClient, useActiveName, useBalance, useBalanceWatch, useSession, useSetActiveName, videosChanged } from '../../lib/queries';
import { navigate, watchPath } from '../../lib/router';
import * as svc from '../../lib/service';
import { errorText, toast } from '../../lib/store';
import { GenreField } from '../GenreField';
import { MentionBox } from '../MentionBox';
import { T } from '../T';
import { TalkChoice } from '../TalkChoice';
import { confirmOpen, dialogKeyDown, useCloseGuard, useDialogFocus } from './dialog';
import { fitListing } from './fitPlan';
import { loadPrefs, savePrefs } from './items';
import { isVideoKind } from './kindChange';
import { LinkFind } from './LinkFind';
import { NotHereError, readLinked, type FoundFile, type Reading } from './linkFile';
import { bestFrame, coverToExtracts } from './media';
import { ownPlaylists } from './ownPlaylists';
import { PublishAs } from './PublishAs';
import { ThumbPicker, ThumbsToCome } from './ThumbPicker';
import '../../styles/publish-link.css';

type View = 'pick' | 'details' | 'publishing' | 'done';

/** What came of a publish. */
interface Outcome {
  /** The listing is up. */
  listing: boolean;
  /** So is the playlist, or there is none. */
  playlist: boolean;
  /** Hub did not answer in time: it may still be publishing. */
  unsure: boolean;
  text: string;
}

const NOTHING: ReadonlySet<string> = new Set();
const START: Reading = { step: 'fetching', part: 0 };

export function LinkVideo({
  kind,
  presetName,
  onNamePicked,
  onBack,
  onClose,
}: {
  /** What the publish window was open for: the categories start with that kind's. */
  kind: VideoKind;
  /** The name to publish as (else the app's active name). */
  presetName?: string;
  onNamePicked?: () => void;
  /** Back to the window that publishes files. */
  onBack: () => void;
  onClose: () => void;
}) {
  const session = useSession();
  const activeName = useActiveName();
  const setActiveName = useSetActiveName();
  const [chosenName, setChosenName] = useState(presetName ?? null);
  const name = chosenName && session?.names.includes(chosenName) ? chosenName : activeName;
  const [text, setText] = useState('');
  const [file, setFile] = useState<FoundFile | null>(null);
  const [reading, setReading] = useState<Reading>(START);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cover, setCover] = useState<string | null>(null);
  const [custom, setCustom] = useState<{ cover: string; extract: string | null } | null>(null);
  const [filed, setFiled] = useState<Filed>(() => loadPrefs(kind));
  const [more, setMore] = useState(false);
  const [playlistSel, setPlaylistSel] = useState('none');
  const [plTitle, setPlTitle] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'danger' | 'info'; text: string } | null>(null);
  const [phase, setPhase] = useState<'edit' | 'publishing' | 'done'>('edit');
  const [preparing, setPreparing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [sent, setSent] = useState<{ keys: string[]; statuses: Record<string, ResourceStatus> }>({ keys: [], statuses: {} });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [published, setPublished] = useState<{ name: string; metadataId: string; title: string; cover: string } | null>(null);

  const ids = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const guard = useCloseGuard(dialog);
  const reader = useRef<AbortController | null>(null);
  const keys = useRef<VideoKeys | null>(null);
  const playlistKeys = useRef<PlaylistKeys | null>(null);
  /** What is on QDN of this publish, by resourceKey. */
  const up = useRef<ReadonlySet<string>>(NOTHING);
  const unsure = useRef(false);

  useDialogFocus(dialog);
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    return () => reader.current?.abort();
  }, []);

  const fee = useQuery({ queryKey: ['unit-fee'], queryFn: unitFee, staleTime: 10 * 60_000 }).data ?? 0.01;
  const balance = useBalance(Boolean(session));
  const feeTotal = fee * (playlistSel === 'none' ? 1 : 2);
  const lowBalance = typeof balance.data === 'number' && phase === 'edit' && balance.data < feeTotal;
  useBalanceWatch(lowBalance);
  const playlists = useQuery({
    queryKey: ['playlists', 'own', name],
    queryFn: () => ownPlaylists(name!),
    enabled: more && Boolean(name),
    staleTime: 2 * 60_000,
  });
  // Published with this file already: said, not refused (another title or category can be the point).
  const listing = file ? listingOfFile(file.identifier) : null;
  const known = useQuery({
    queryKey: ['link-known', file?.name, listing],
    queryFn: async () => {
      const rows = await search({ service: 'DOCUMENT', name: file!.name, identifier: listing!, exactmatchnames: true, includemetadata: true, limit: 5 });
      const row = rows.find((r) => r.identifier === listing && r.size > 64);
      return row ? { name: row.name, metadataId: row.identifier, title: row.metadata?.title || file!.identifier } : null;
    },
    enabled: Boolean(listing),
    staleTime: 60_000,
  });

  const view: View = phase === 'edit' ? (file ? 'details' : 'pick') : phase;
  const info = reading.step === 'ready' ? reading.info : null;
  const filedAs = filedKind(filed);
  const noCategory = filed.category == null || Boolean(oldChoice(filed));
  const errors = showErrors && {
    title: title.trim() ? null : t('Add a title.'),
    cover: cover || !info ? null : t('Choose a thumbnail: this file has no picture of its own.'),
    category: noCategory ? t('Choose a category.') : null,
    playlist: playlistSel === 'new' && !plTitle.trim() ? t('Name the new playlist.') : null,
  };
  const typed = Boolean(file) && (title !== oneLine(titleOf(file!)) || Boolean(description.trim()) || Boolean(custom));

  // ---------------------------------------------------------------- choosing and reading the file

  async function read(f: FoundFile) {
    reader.current?.abort();
    const ctrl = new AbortController();
    reader.current = ctrl;
    setReading(START);
    try {
      const got = await readLinked(f, (r) => !ctrl.signal.aborted && setReading(r), ctrl.signal);
      if (ctrl.signal.aborted) return;
      setReading({ step: 'ready', info: got });
      setCover((c) => c ?? bestFrame(got.frames)?.cover ?? null);
    } catch (e) {
      if (!ctrl.signal.aborted) setReading({ step: 'failed', text: errorText(e), again: e instanceof NotHereError });
    }
  }

  function toHeading() {
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  function pick(f: FoundFile) {
    setFile(f);
    setTitle(oneLine(titleOf(f)));
    setDescription('');
    setCover(null);
    setCustom(null);
    setShowErrors(false);
    setNotice(null);
    setOutcome(null);
    setPublished(null);
    keys.current = null;
    playlistKeys.current = null;
    up.current = NOTHING;
    unsure.current = false;
    void read(f);
    toHeading();
  }

  function another() {
    reader.current?.abort();
    setFile(null);
    setPhase('edit');
    setNotice(null);
    setPlaylistSel('none');
    setPlTitle('');
    setPlDesc('');
    setMore(false);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }));
  }

  function pickName(n: string) {
    try {
      setActiveName(n);
    } catch (e) {
      toast.error(t('Could not switch names'), errorText(e));
      return;
    }
    setChosenName(n);
    onNamePicked?.();
    // Your playlists are per name: a chosen one of the other name no longer applies.
    if (playlistSel !== 'none' && playlistSel !== 'new') setPlaylistSel('none');
    toast.info(t('Now publishing as {name}', { name: n }));
  }

  // ---------------------------------------------------------------- leaving

  const discard = async () =>
    !typed ||
    guard.ask({
      title: t('Discard this video?'),
      body: t('The details you entered are not kept.'),
      confirmLabel: t('Discard'),
      tone: 'danger',
    });

  const leaveRest = async () =>
    !outcome ||
    (outcome.listing && outcome.playlist) ||
    // Nothing of it went out: there is nothing to finish.
    (!outcome.listing && !outcome.unsure) ||
    guard.ask({
      title: t('Leave without the rest?'),
      body: t('Some parts were not published. Once you leave, this window cannot finish them under the same identifiers.'),
      confirmLabel: t('Leave'),
      tone: 'danger',
    });

  /** Whether the window may go, after the question that is due. */
  async function mayLeave(): Promise<boolean> {
    if (confirmOpen()) return false;
    if (view === 'publishing')
      return guard.ask({
        title: t('Close while publishing?'),
        body: t('{host} finishes what you confirmed. You will not see here whether all of it went through.', { host: HOST }),
        confirmLabel: t('Close'),
      });
    return view === 'done' ? leaveRest() : discard();
  }

  async function requestClose() {
    if (await mayLeave()) onClose();
  }

  async function back() {
    if (view === 'pick') onBack();
    else if (!confirmOpen() && (await discard())) another();
  }

  async function leaveTo(path: string) {
    if (!(await mayLeave())) return;
    navigate(path);
    onClose();
  }

  // ---------------------------------------------------------------- publishing

  function toFirstError() {
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('[data-pub-invalid="true"]')?.focus());
  }

  async function publish() {
    if (!file || !info || preparing || phase === 'publishing') return;
    if (!session || !name) {
      setNotice({ tone: 'info', text: !session ? t('Sign in with {host} to publish.', { host: HOST }) : svc.noNameText(t('Publishing needs a Qortal name. Register one in {host}, then come back.', { host: HOST })) });
      return;
    }
    if (!title.trim() || !cover || noCategory || (playlistSel === 'new' && !plTitle.trim())) {
      setShowErrors(true);
      if (playlistSel === 'new' && !plTitle.trim()) setMore(true);
      toFirstError();
      return;
    }
    setPreparing(true);
    setNotice(null);
    dialog.current?.focus({ preventScroll: true });
    try {
      const send = () => sendAs(name, file, cover, info);
      // After the changes that are still being made to this playlist, and before the next one.
      await (playlistSel === 'none' || playlistSel === 'new' ? send() : svc.inPlaylistOrder(name, playlistSel, send));
    } catch (e) {
      if (!guard.alive.current) return;
      setPhase(outcome ? 'done' : 'edit');
      setNotice({ tone: 'danger', text: errorText(e) });
    } finally {
      if (guard.alive.current) {
        setPreparing(false);
        setChecking(false);
      }
    }
  }

  async function sendAs(as: string, linked: FoundFile, picture: string, about: NonNullable<typeof info>) {
    const mine = (keys.current ??= newVideoKeys(title.trim()));
    const extracts = about.frames.length ? about.frames.map((f) => f.extract) : await coverToExtracts(picture);
    const choice = async (): Promise<PlaylistChoice | null> => {
      if (playlistSel === 'none') return { kind: 'none' };
      if (playlistSel === 'new') return null;
      const { doc } = await svc.playlistBodyNow(as, playlistSel);
      if (!doc || !Array.isArray(doc.videos)) throw new Error(t('Could not read that playlist. Try again in a moment.'));
      return { kind: 'existing', identifier: playlistSel, doc };
    };
    const to = await choice();
    const listKeys = to ? null : (playlistKeys.current ??= newPlaylistKeys(plTitle));
    const plan = await fitListing(
      (v) =>
        buildLinked({
          name: as,
          category: filed.category!,
          subcategory: filed.subcategory ?? null,
          genres: filed.genres,
          file: linkedFile(linked),
          video: { ...v, title, description, duration: about.duration, keys: mine },
          playlist: to ?? { kind: 'new', title: plTitle, description: plDesc, cover: v.cover, keys: listKeys! },
        }),
      { cover: picture, extracts }
    );
    const list = plan.playlist ? playlistResource(plan, [plan]) : null;
    const listKey = list && resourceKey(list);
    const docKey = resourceKey(plan.document);
    // An earlier try got through to it.
    const listsIt = plan.playlist?.before.some((v) => v.identifier === plan.metadataId && String(v.name).toLowerCase() === as.toLowerCase());
    if (listKey && listsIt) up.current = new Set([...up.current, listKey]);
    if (!(await guard.mayGoOn())) return;
    setPhase('publishing');
    setPublished({ name: as, metadataId: plan.metadataId, title: plan.title, cover: picture });
    setSent({ keys: [], statuses: {} });
    if (unsure.current) {
      // Hub did not answer before: what is on QDN by now is not sent, and paid for, twice.
      setChecking(true);
      const ask = [plan.document, ...(list && plan.playlist?.kind === 'new' ? [list] : [])].filter((r) => !up.current.has(resourceKey(r)));
      const { found, unknown } = await alreadyOnQdn(ask);
      if (!guard.alive.current) return;
      setChecking(false);
      up.current = new Set([...up.current, ...found]);
      if (unknown.length) return settle(docKey, listKey, true, '');
    }
    const due = [plan.document, list].filter((r): r is PublishResource => Boolean(r) && !up.current.has(resourceKey(r!)));
    if (!due.length) return settle(docKey, listKey, false, '');
    if (!(await guard.mayGoOn())) return;
    const dueKeys = due.map(resourceKey);
    setSent({ keys: dueKeys, statuses: {} });
    const reported = new Set<string>();
    const out = await publishResources(due, (k, s) => {
      if (s.processed) reported.add(k);
      if (guard.alive.current) setSent((x) => ({ ...x, statuses: { ...x.statuses, [k]: s } }));
    });
    const named = out.ok ? {} : out.failed;
    // A Stop in GO takes the data of what it had sent back: all of it goes again.
    const through = out.ok
      ? dueKeys
      : out.cancelled
        ? []
        : dueKeys.filter((k) => (Object.keys(named).length ? !named[k] : reported.has(k)));
    up.current = new Set([...up.current, ...through]);
    if (listKey && plan.playlist && through.includes(listKey)) {
      svc.rememberPlaylist(as, plan.playlist.identifier, playlistBody(plan, [plan]), { title: list!.title, description: list!.description });
      playlistChanged(as, plan.playlist.identifier);
    }
    if (through.includes(docKey)) {
      videosChanged();
      if (isVideoKind(filedAs)) savePrefs(filedAs, filed);
    }
    void queryClient.invalidateQueries({ queryKey: ['balance'] });
    if (!guard.alive.current) return;
    if (!out.ok && out.cancelled && !up.current.size && !sentBeforeStop(dueKeys, named, (k) => reported.has(k)).length) {
      setPhase('edit');
      setPublished(null);
      setNotice({ tone: 'info', text: t('Publishing was cancelled. Nothing was published.') });
      return;
    }
    settle(docKey, listKey, !out.ok && out.timedOut, out.ok ? '' : out.cancelled ? t('Publishing was cancelled.') : Object.values(named)[0] || out.message);
  }

  function settle(docKey: string, listKey: string | null, notSure: boolean, why: string) {
    const missing = !up.current.has(docKey) || Boolean(listKey && !up.current.has(listKey));
    unsure.current = notSure && missing;
    setOutcome({ listing: up.current.has(docKey), playlist: !listKey || up.current.has(listKey), unsure: unsure.current, text: missing ? why : '' });
    setPhase('done');
    toHeading();
  }

  // ---------------------------------------------------------------- views

  const complete = Boolean(outcome?.listing && outcome.playlist);
  const part = sent.keys.length
    ? sent.keys.reduce((n, k) => {
        const s = sent.statuses[k];
        return n + (!s ? 0 : s.processed ? 1 : s.totalChunks ? s.chunks / s.totalChunks : 0);
      }, 0) / sent.keys.length
    : 0;
  const started = Object.keys(sent.statuses).length > 0;
  const waitingText = !file || info || reading.step === 'failed' ? '' : waitText(reading);
  const headingText = view === 'pick' ? t('Link a video') : view === 'details' ? t('Video details') : view === 'publishing' ? t('Publishing') : t('Done');
  const announce =
    view === 'publishing'
      ? t('Publishing. Confirm in {host}.', { host: HOST })
      : view === 'done'
        ? doneTitle(outcome)
        : info
          ? t('The video is here. Choose its thumbnail.')
          : '';

  return createPortal(
    <div
      className="pub-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && (view === 'pick' || view === 'done')) void requestClose();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <div
        ref={dialog}
        className={clsx('pub', 'pub-link-window', `is-${view}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-h`}
        tabIndex={-1}
        onKeyDown={(e) => dialogKeyDown(e, dialog.current, () => void requestClose())}
      >
        <header className="pub-head">
          {(view === 'pick' || view === 'details') && (
            <button type="button" className="pub-close pub-back" aria-label={view === 'pick' ? t('Back to Publish') : t('Choose another video')} disabled={preparing} onClick={() => void back()}>
              <ArrowLeft aria-hidden="true" />
            </button>
          )}
          <h2 id={`${ids}-h`} ref={heading} tabIndex={-1}>
            {headingText}
          </h2>
          <button type="button" className="pub-close" aria-label={t('Close')} onClick={() => void requestClose()}>
            <X aria-hidden="true" />
          </button>
        </header>

        <div className="pub-body">
          {notice && (
            <div className={clsx('pub-note', notice.tone)} role="alert">
              {notice.tone === 'info' ? <Info aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
              <div>{notice.text}</div>
              <button type="button" className="pub-note-x" aria-label={t('Dismiss')} onClick={() => setNotice(null)}>
                <X aria-hidden="true" />
              </button>
            </div>
          )}

          {view === 'pick' && (
            <>
              <PublishAs name={name} onChange={pickName} />
              <LinkFind text={text} onText={setText} owner={name} onPick={pick} />
            </>
          )}

          {view === 'details' && file && (
            <>
              <PublishAs name={name} onChange={pickName} disabled={preparing} />
              <div className="pub-linked">
                <Link2 aria-hidden="true" />
                <div>
                  <span className="pub-linked-name">{titleOfFile(file)}</span>
                  <span className="pub-file-meta">{[file.name, bytes(file.size)].join(' · ')}</span>
                </div>
              </div>
              {known.data && (
                <div className="pub-note info">
                  <Info aria-hidden="true" />
                  <div>
                    <T
                      text="This video is on Q-Tube already: <a>{title}</a>. Linking it puts it there a second time."
                      tags={{
                        a: (inside) => (
                          <button type="button" className="pub-link" onClick={() => void leaveTo(watchPath(known.data!.name, known.data!.metadataId))}>
                            {inside}
                          </button>
                        ),
                      }}
                      vars={{ title: known.data.title }}
                    />
                  </div>
                </div>
              )}
              <fieldset className="pub-lock" disabled={preparing}>
                <div className="pub-items">
                  <div className="pub-item">
                    <div className="pub-item-media">
                      <div className="pub-preview">
                        {cover ? (
                          <img src={cover} alt={t('Thumbnail of {title}', { title: title || titleOfFile(file) })} />
                        ) : (
                          !waitingText && (
                            <div className="pub-preview-empty" aria-hidden="true">
                              <Film />
                            </div>
                          )
                        )}
                        {waitingText && (
                          <div className="pub-preview-busy" role="status">
                            <span className="spinner" aria-hidden="true" />
                            <span>{waitingText}</span>
                            <span className="pub-bar" aria-hidden="true">
                              <span style={{ width: `${Math.round(100 * partOf(reading))}%` }} />
                            </span>
                          </div>
                        )}
                        {info && <span className="pub-duration">{clock(info.duration)}</span>}
                      </div>
                      {waitingText && (
                        <>
                          {reading.step === 'fetching' && <p className="pub-hint">{t('Your node gets the video first, for its length and thumbnails. Fill in the details meanwhile.')}</p>}
                          <ThumbsToCome />
                        </>
                      )}
                      {reading.step === 'failed' && (
                        <div className="pub-note danger" role="alert">
                          <AlertTriangle aria-hidden="true" />
                          <div>
                            {reading.text}{' '}
                            <button type="button" className="pub-link" onClick={() => (reading.again ? void read(file) : void back())}>
                              {reading.again ? t('Try again') : t('Choose another video')}
                            </button>
                          </div>
                        </div>
                      )}
                      {info && (
                        <ThumbPicker
                          file={svc.videoSrc(file)}
                          title={title}
                          frames={info.frames}
                          custom={custom}
                          cover={cover}
                          length={info.duration}
                          onPick={setCover}
                          onCustom={(c) => {
                            setCustom(c);
                            setCover(c.cover);
                          }}
                          onError={(m) => toast.error(t('Thumbnail'), m)}
                        />
                      )}
                      {errors && errors.cover && (
                        <p className="pub-error" role="alert">
                          {errors.cover}
                        </p>
                      )}
                    </div>

                    <div className="pub-item-fields">
                      <div className="pub-field">
                        <div className="pub-label-row">
                          <label htmlFor={`${ids}-title`}>{t('Title')}</label>
                          <span className={clsx('pub-count', title.length > TITLE_MAX - 20 && 'near')} aria-hidden="true">
                            {title.length}/{TITLE_MAX}
                          </span>
                        </div>
                        <input
                          id={`${ids}-title`}
                          className={clsx('input', errors && errors.title && 'invalid')}
                          value={title}
                          maxLength={TITLE_MAX}
                          autoComplete="off"
                          required
                          aria-invalid={Boolean(errors && errors.title)}
                          aria-describedby={errors && errors.title ? `${ids}-title-err` : undefined}
                          data-pub-invalid={errors && errors.title ? 'true' : undefined}
                          onChange={(e) => setTitle(oneLine(e.target.value))}
                        />
                        {errors && errors.title && (
                          <p id={`${ids}-title-err`} className="pub-error">
                            {errors.title}
                          </p>
                        )}
                      </div>
                      <div className="pub-field">
                        <label htmlFor={`${ids}-desc`}>
                          {t('Description')} <span className="pub-optional">{t('optional')}</span>
                        </label>
                        <MentionBox id={`${ids}-desc`} rows={4} value={description} placeholder={t('Tell viewers about your video')} onText={setDescription} />
                      </div>
                    </div>
                  </div>
                </div>

                <section className="pub-shared" aria-label={t('More details')}>
                  {filedAs === 'podcast' && (
                    <div className="pub-field">
                      <span className="pub-field-name">{tc('a podcast or an interview', 'What it is')}</span>
                      <TalkChoice
                        value={talkOf(filed)}
                        topics={chosenGenres(filed, 'podcast').length}
                        onChange={(talk) => setFiled(filedWith(filed, 'podcast', chosenGenres(filed, 'podcast'), talk))}
                      />
                    </div>
                  )}
                  <div className="pub-field">
                    <label htmlFor={`${ids}-cat`}>{GENRE_WORDS[filedAs].title}</label>
                    <GenreField
                      id={`${ids}-cat`}
                      value={filed}
                      kinds
                      required
                      invalid={Boolean(errors && errors.category)}
                      describedBy={errors && errors.category ? `${ids}-cat-err` : undefined}
                      onChange={setFiled}
                    />
                    {errors && errors.category && (
                      <p id={`${ids}-cat-err`} className="pub-error">
                        {errors.category}
                      </p>
                    )}
                  </div>
                  <button type="button" className={clsx('pub-more', more && 'open')} aria-expanded={more} aria-controls={`${ids}-more`} onClick={() => setMore((m) => !m)}>
                    <span>{t('More options')}</span>
                    <span className="pub-more-sum">{playlistSel !== 'none' && t('playlist')}</span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                  {more && (
                    <div id={`${ids}-more`} className="pub-more-body">
                      <div className="pub-field">
                        <label htmlFor={`${ids}-pl`}>
                          {t('Add to a playlist')} <span className="pub-optional">{t('optional')}</span>
                        </label>
                        <select id={`${ids}-pl`} className="select" value={playlistSel} onChange={(e) => setPlaylistSel(e.target.value)}>
                          <option value="none">{t('No playlist')}</option>
                          <option value="new">{t('New playlist…')}</option>
                          {(playlists.data ?? []).length > 0 && (
                            <optgroup label={t('Your playlists')}>
                              {playlists.data!.map((p) => (
                                <option key={p.identifier} value={p.identifier}>
                                  {p.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        {playlists.isLoading && <p className="pub-hint">{t('Looking for your playlists…')}</p>}
                      </div>
                      {playlistSel === 'new' && (
                        <div className="pub-sub">
                          <div className="pub-field">
                            <label htmlFor={`${ids}-pln`}>{t('Playlist name')}</label>
                            <input
                              id={`${ids}-pln`}
                              className={clsx('input', errors && errors.playlist && 'invalid')}
                              value={plTitle}
                              maxLength={180}
                              autoComplete="off"
                              aria-invalid={Boolean(errors && errors.playlist)}
                              aria-describedby={errors && errors.playlist ? `${ids}-pln-err` : undefined}
                              data-pub-invalid={errors && errors.playlist ? 'true' : undefined}
                              onChange={(e) => setPlTitle(oneLine(e.target.value))}
                            />
                            {errors && errors.playlist && (
                              <p id={`${ids}-pln-err`} className="pub-error">
                                {errors.playlist}
                              </p>
                            )}
                          </div>
                          <div className="pub-field">
                            <label htmlFor={`${ids}-pld`}>
                              {t('Playlist description')} <span className="pub-optional">{t('optional')}</span>
                            </label>
                            <MentionBox id={`${ids}-pld`} rows={2} value={plDesc} onText={setPlDesc} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </fieldset>
              {name && file.name.toLowerCase() !== name.toLowerCase() && (
                <p className="pub-hint">{t('The file belongs to {name}. The video plays on Q-Tube for as long as they keep it on QDN.', { name: file.name })}</p>
              )}
            </>
          )}

          {view === 'publishing' && (
            <div className="pub-progress">
              <div className="pub-progress-head">
                <p className="pub-step">{checking ? t('Checking QDN') : t('Publishing')}</p>
                <p className="pub-progress-title">
                  {checking ? t('Looking for what already went through…') : !started ? t('Waiting for your OK in {host}', { host: HOST }) : part >= 1 ? t('Almost done') : t('Publishing… {percent}%', { percent: Math.floor(100 * part) })}
                </p>
                <div
                  className={clsx('pub-bar lg', !started && 'indeterminate')}
                  role="progressbar"
                  aria-label={t('Publishing')}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={started ? Math.floor(100 * part) : undefined}
                >
                  <span style={started ? { width: `${100 * part}%` } : undefined} />
                </div>
              </div>
            </div>
          )}

          {view === 'done' && outcome && (
            <div className="pub-done">
              <div className={clsx('pub-done-icon', !complete && 'warn')} aria-hidden="true">
                {complete ? <Check /> : <AlertTriangle />}
              </div>
              <p className="pub-done-title">{doneTitle(outcome)}</p>
              <p className="pub-hint">
                {complete
                  ? t('It can take a minute or two before others see it.')
                  : outcome.unsure
                    ? t('{host} did not answer in time, so some parts may still be publishing. Wait a few minutes, then check again: what is already on QDN is not sent twice.', { host: HOST })
                    : outcome.text || t('Some parts did not go through. Try again: what is already up is not sent twice.')}
              </p>
              {outcome.listing && published && (
                <figure className="pub-done-card">
                  <img src={published.cover} alt="" />
                  <figcaption>{published.title}</figcaption>
                </figure>
              )}
            </div>
          )}
        </div>

        {view === 'details' && (
          <footer className="pub-foot">
            <div className="pub-foot-info">
              {lowBalance ? (
                <span className="pub-low">
                  <AlertTriangle aria-hidden="true" /> {t('The fee is {fee}, more than your balance ({balance}).', { fee: qort(feeTotal), balance: qort(balance.data) })}
                </span>
              ) : name ? (
                <span>
                  <T text="As <b>{name}</b> · Fee {fee}" tags={{ b: (inside) => <strong>{inside}</strong> }} vars={{ name, fee: qort(feeTotal) }} />
                </span>
              ) : (
                <span>{t('Fee {fee}', { fee: qort(feeTotal) })}</span>
              )}
            </div>
            <div className="pub-foot-actions">
              <button type="button" className="btn btn-primary pub-go" disabled={!info || preparing} onClick={() => void publish()}>
                {preparing ? (
                  <>
                    <span className="spinner" aria-hidden="true" /> {t('Preparing…')}
                  </>
                ) : waitingText ? (
                  t('Getting ready… {percent}%', { percent: Math.floor(100 * partOf(reading)) })
                ) : (
                  t('Publish')
                )}
              </button>
            </div>
          </footer>
        )}

        {view === 'done' && outcome && (
          <footer className="pub-foot end">
            <div className="pub-foot-actions">
              {complete ? (
                <button type="button" className="btn" onClick={another}>
                  <Link2 aria-hidden="true" /> {t('Link another')}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" disabled={preparing} onClick={() => void publish()}>
                  {outcome.unsure ? t('Check again') : t('Try again')}
                </button>
              )}
              {outcome.listing && published ? (
                <button type="button" className={clsx('btn', complete && 'btn-primary')} onClick={() => void leaveTo(watchPath(published.name, published.metadataId))}>
                  {tc('verb', 'Watch')}
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => void requestClose()}>
                  {t('Close')}
                </button>
              )}
            </div>
          </footer>
        )}

        <div className="sr-only" role="status" aria-live="polite">
          {announce}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Without a title of its own, the file has only its identifier: no title to start from. */
const titleOf = (f: FoundFile): string => f.metadata?.title?.trim() ?? '';

/** How far the reading is: fetching the file is nearly all of it. */
const partOf = (r: Reading): number => (r.step === 'fetching' ? 0.9 * r.part : r.step === 'reading' ? 0.9 + 0.1 * r.part : 1);

const waitText = (r: Reading): string =>
  r.step === 'reading' ? t('Taking thumbnails…') : r.step === 'fetching' && r.part > 0 ? t('Fetching the video… {percent}%', { percent: Math.floor(100 * r.part) }) : t('Fetching the video…');

const doneTitle = (o: Outcome | null): string =>
  !o ? '' : o.listing ? (o.playlist ? t('Your video is published') : t('Published, not added to the playlist')) : o.unsure ? t('Not listed yet') : t('Not published');
