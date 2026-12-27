import clsx from 'clsx';
import { Bot, Captions, ChevronLeft, CirclePlus, ChevronRight, Ear, HelpCircle, Languages, Loader2, MessageSquareQuote, MicVocal, Palette, Timer } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { locale, t, tc, tn, tr } from '../../lib/i18n.ts';
import type { Groups, Track } from '../../lib/subtitles/describe';
import { trackName } from '../../lib/subtitles/languages';
import type { SubsBg, SubsColor, SubsPrefs, SubsSize } from '../../lib/subtitles/prefs';
import '../../styles/subtitles-menu.css';
import { TrackLabel, trackAria } from './TrackLabel';

type Page = 'list' | 'timing' | 'style' | 'help';

export interface SubsMenuProps {
  channel: string;
  groups: Groups;
  /** The track showing now (null: Off). */
  currentId: string | null;
  loadingId: string | null;
  /** Notes on rows for this session ("Looks like Traditional Chinese", "Couldn't load…"), in English. */
  notes: Record<string, string>;
  /** Rows whose body could not be read: at the end, "Couldn't read". */
  failed: Set<string>;
  onPick: (t: Track | null) => void;
  offset: number;
  onOffset: (seconds: number) => void;
  prefs: SubsPrefs;
  onPrefs: (p: Partial<SubsPrefs>) => void;
  onClose: () => void;
  /** Opens the window to add and manage subtitles. */
  onManage: () => void;
  maxHeight?: number;
}

const ITEMS = '[role="menuitem"],[role="menuitemradio"]';

function move(box: HTMLElement | null, where: 'next' | 'prev' | 'first' | 'last') {
  if (!box) return;
  const items = Array.from(box.querySelectorAll<HTMLElement>(ITEMS)).filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
  if (!items.length) return;
  const i = items.indexOf(document.activeElement as HTMLElement);
  const k = where === 'first' ? 0 : where === 'last' ? items.length - 1 : where === 'next' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
  items[k].focus({ preventScroll: false });
}

const help = (): { icon?: ReactNode; marks?: string[]; text: string }[] => [
  { icon: <Captions aria-hidden="true" />, text: t('Subtitles: what is said') },
  { icon: <Ear aria-hidden="true" />, marks: ['CC'], text: t('For deaf and hard of hearing: includes sounds and who is speaking') },
  { icon: <MessageSquareQuote aria-hidden="true" />, marks: [tc('subtitles', 'Forced')], text: t('Only signs and lines in other languages') },
  { icon: <MicVocal aria-hidden="true" />, marks: [tc('subtitles', 'Commentary')], text: t('Someone talking about the video') },
  { icon: <Bot aria-hidden="true" />, marks: [tc('subtitles made by a program', 'Auto')], text: t('Made by a program; may have mistakes') },
  { icon: <Languages aria-hidden="true" />, marks: [tc('subtitles', 'Translated')], text: t('Translated by a program') },
  { marks: ['简'], text: t('Simplified Chinese characters') },
  { marks: ['繁'], text: t('Traditional Chinese characters') },
  { marks: ['Abc'], text: t('Latin letters') },
  { marks: ['Абв'], text: t('Cyrillic letters') },
  { marks: ['IN', 'BR', 'TW'], text: t('The country or region (India, Brazil, Taiwan)') },
  { marks: [t('LatAm')], text: t('Latin America') },
  { marks: [t('by {name}', { name: '…' })], text: t('Added by someone other than the channel') },
];

/** "0.5", without its sign. */
const tenths = (s: number) => Math.abs(s).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false });
const fmtOffset = (s: number) => t('{n} s', { n: `${s > 0 ? '+' : s < 0 ? '−' : ''}${tenths(s)}` });

export function SubsMenu(p: SubsMenuProps) {
  const [page, setPage] = useState<Page>('list');
  const [filter, setFilter] = useState('');
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { groups } = p;

  // Focus goes to the checked row on open and on each page.
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const checked = b.querySelector<HTMLElement>('[aria-checked="true"]');
    (checked ?? b.querySelector<HTMLElement>(ITEMS))?.focus({ preventScroll: true });
    checked?.scrollIntoView?.({ block: 'nearest' });
  }, [page]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const inField = e.target instanceof HTMLInputElement;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (page !== 'list') setPage('list');
      else p.onClose();
      return;
    }
    if (e.key === 'ArrowDown') move(box.current, 'next');
    else if (e.key === 'ArrowUp') move(box.current, 'prev');
    else if (e.key === 'Home' && !inField) move(box.current, 'first');
    else if (e.key === 'End' && !inField) move(box.current, 'last');
    else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && !inField && page !== 'list') setPage('list');
    else return;
    e.preventDefault();
  };

  const q = filter.trim().toLowerCase();
  const match = (track: Track) => {
    if (!q) return true;
    const n = trackName(track.tag);
    return [n.name, n.title, n.english, n.autonym ?? '', track.tag ?? '', track.name, track.label ?? ''].some((x) => x.toLowerCase().includes(q));
  };

  const row = (track: Track, community: boolean) => {
    const checked = p.currentId === track.id;
    const note = p.failed.has(track.id) ? t('Couldn’t read') : tr(p.notes[track.id] ?? '');
    return (
      <button
        key={track.id}
        type="button"
        role="menuitemradio"
        aria-checked={checked}
        tabIndex={checked ? 0 : -1}
        aria-label={[trackAria(track, { community }), note].filter(Boolean).join('. ')}
        className={clsx('qp-subs-row', p.failed.has(track.id) && 'qp-subs-failed')}
        onClick={() => p.onPick(track)}
      >
        <TrackLabel track={track} community={community} showDate={groups.sameLooking.has(track.id)} />
        {p.loadingId === track.id && <Loader2 className="qp-subs-spin" aria-hidden="true" />}
        {note && <span className="qp-subs-note">{note}</span>}
      </button>
    );
  };

  const channel = groups.channel.filter(match);
  const community = groups.community.filter(match);
  const folded = groups.folded.filter(match);
  const filtering = Boolean(q);

  const back = (title: string) => (
    <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-row qp-subs-back" onClick={() => setPage('list')}>
      <ChevronLeft aria-hidden="true" /> {title}
    </button>
  );
  const link = (icon: ReactNode, text: string, to: Page, value?: string) => (
    <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-row qp-subs-link" onClick={() => setPage(to)}>
      {icon}
      <span className="qp-subs-grow">{text}</span>
      {value && <span className="qp-subs-value">{value}</span>}
      <ChevronRight aria-hidden="true" />
    </button>
  );
  const radio = <T extends string>(label: string, value: T, options: { value: T; label: string }[], set: (v: T) => void) => (
    <div className="qp-subs-choice" role="group" aria-label={label}>
      <span className="qp-subs-choice-label">{label}</span>
      <span className="qp-subs-choice-row">
        {options.map((o) => (
          <button key={o.value} type="button" role="menuitemradio" aria-checked={value === o.value} tabIndex={value === o.value ? 0 : -1} className="qp-subs-opt" onClick={() => set(o.value)}>
            {o.label}
          </button>
        ))}
      </span>
    </div>
  );

  let body: ReactNode;
  if (page === 'timing') {
    const step = (d: number) => p.onOffset(Math.round((p.offset + d) * 10) / 10);
    body = (
      <div role="menu" aria-label={t('Subtitle timing')} className="qp-subs-page">
        {back(tc('subtitles', 'Timing'))}
        <div className="qp-subs-timing" role="group" aria-label={t('Move the subtitles')}>
          <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-opt" onClick={() => step(-0.5)} aria-label={tn(0.5, '{n} seconds earlier', '{n} seconds earlier')}>
            −{tenths(0.5)}
          </button>
          <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-opt" onClick={() => step(-0.1)} aria-label={tn(0.1, '{n} seconds earlier', '{n} seconds earlier')}>
            −{tenths(0.1)}
          </button>
          <span className="qp-subs-offset" aria-live="polite">
            {fmtOffset(p.offset)}
          </span>
          <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-opt" onClick={() => step(0.1)} aria-label={tn(0.1, '{n} seconds later', '{n} seconds later')}>
            +{tenths(0.1)}
          </button>
          <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-opt" onClick={() => step(0.5)} aria-label={tn(0.5, '{n} seconds later', '{n} seconds later')}>
            +{tenths(0.5)}
          </button>
        </div>
        <p className="qp-subs-hint">{p.offset === 0 ? t('Subtitles appear on time.') : p.offset > 0 ? t('Subtitles appear {n} s later.', { n: tenths(p.offset) }) : t('Subtitles appear {n} s earlier.', { n: tenths(p.offset) })}</p>
        <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-row" disabled={p.offset === 0} onClick={() => p.onOffset(0)}>
          {t('Reset')}
        </button>
      </div>
    );
  } else if (page === 'style') {
    body = (
      <div role="menu" aria-label={t('Subtitle style')} className="qp-subs-page">
        {back(t('Style'))}
        {radio<SubsSize>(tc('subtitles', 'Size'), p.prefs.size, [{ value: 'S', label: 'S' }, { value: 'M', label: 'M' }, { value: 'L', label: 'L' }, { value: 'XL', label: 'XL' }], (size) => p.onPrefs({ size }))}
        {radio<SubsBg>(t('Background'), p.prefs.bg, [{ value: 'box', label: tc('subtitle background', 'Box') }, { value: 'outline', label: tc('subtitle background', 'Outline') }, { value: 'solid', label: tc('subtitle background', 'Solid') }], (bg) => p.onPrefs({ bg }))}
        {radio<SubsColor>(t('Colour'), p.prefs.color, [{ value: 'white', label: tc('subtitle colour', 'White') }, { value: 'yellow', label: tc('subtitle colour', 'Yellow') }], (color) => p.onPrefs({ color }))}
        <SubsSample prefs={p.prefs} />
      </div>
    );
  } else if (page === 'help') {
    body = (
      <div role="menu" aria-label={t('What the icons mean')} className="qp-subs-page">
        {back(t('What do the icons mean?'))}
        <dl className="qp-subs-help">
          {help().map(({ icon, marks, text }) => (
            <Fragment key={text}>
              <dt>
                {icon}
                {marks?.map((m) => (
                  <b key={m} className="qp-subs-pill">
                    {m}
                  </b>
                ))}
              </dt>
              <dd>{text}</dd>
            </Fragment>
          ))}
        </dl>
      </div>
    );
  } else {
    body = (
      <>
        {groups.filter && (
          <input className="qp-subs-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('Find a language')} aria-label={t('Find a language')} />
        )}
        <div role="menu" aria-label={t('Subtitles')} className="qp-subs-page">
          <button type="button" role="menuitemradio" aria-checked={p.currentId === null} tabIndex={p.currentId === null ? 0 : -1} className="qp-subs-row" onClick={() => p.onPick(null)}>
            <span className="qp-subs-label">
              <span className="qp-subs-l1">
                <span className="qp-subs-kind qp-subs-none" aria-hidden="true" />
                <span className="qp-subs-name">{tc('subtitles', 'Off')}</span>
              </span>
            </span>
          </button>
          {channel.length > 0 && (
            <div role="group" aria-label={t('From {name}', { name: p.channel })}>
              <div className="qp-subs-head" aria-hidden="true">
                {t('From {name}', { name: p.channel })}
              </div>
              {channel.map((track) => row(track, false))}
            </div>
          )}
          {(community.length > 0 || folded.length > 0) && (
            <div role="group" aria-label={t('From the community')}>
              <div className="qp-subs-head" aria-hidden="true">
                {t('From the community')}
              </div>
              {community.map((track) => row(track, true))}
              {folded.length > 0 &&
                (more || filtering || folded.some((track) => track.id === p.currentId) ? (
                  folded.map((track) => row(track, true))
                ) : (
                  <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-row qp-subs-more" onClick={() => setMore(true)}>
                    {t('More from the community ({n})', { n: folded.length })}
                  </button>
                ))}
            </div>
          )}
          {filtering && !channel.length && !community.length && !folded.length && <p className="qp-subs-hint">{t('No language matches “{text}”.', { text: filter.trim() })}</p>}
          <div className="qp-subs-sep" role="separator" />
          {link(<Timer aria-hidden="true" />, tc('subtitles', 'Timing'), 'timing', p.offset ? fmtOffset(p.offset) : undefined)}
          {link(<Palette aria-hidden="true" />, t('Style'), 'style', p.prefs.size)}
          {link(<HelpCircle aria-hidden="true" />, t('What do the icons mean?'), 'help')}
          <button type="button" role="menuitem" tabIndex={-1} className="qp-subs-row qp-subs-link" onClick={p.onManage}>
            <CirclePlus aria-hidden="true" />
            <span className="qp-subs-grow">{t('Add or change subtitles…')}</span>
          </button>
        </div>
      </>
    );
  }

  return (
    <div ref={box} className="qp-subs-menu-body" onKeyDown={onKey} style={p.maxHeight ? { maxHeight: p.maxHeight } : undefined}>
      {body}
    </div>
  );
}

/** A line in the chosen style, for Style and Settings. */
export function SubsSample({ prefs }: { prefs: Pick<SubsPrefs, 'size' | 'bg' | 'color'> }) {
  return (
    <div className="qp-subs-samplebox" aria-hidden="true">
      <span className={clsx('qp-subs qp-subs-sample', `qp-subs-bg-${prefs.bg}`, prefs.color === 'yellow' && 'qp-subs-yellow')} style={{ ['--qp-subs-scale' as string]: { S: '0.8', M: '1', L: '1.25', XL: '1.5' }[prefs.size] }}>
        <span className="qp-subs-cue">
          <span className="qp-subs-text">
            <span className="qp-subs-line">{t('This is how subtitles look.')}</span>
          </span>
        </span>
      </span>
    </div>
  );
}

/** Close on full screen starting or ending (Escape there leaves full screen and never reaches the menu). */
export function useCloseOnFullscreen(open: boolean, close: () => void) {
  const ref = useRef(close);
  useEffect(() => {
    ref.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const on = () => ref.current();
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, [open]);
}
