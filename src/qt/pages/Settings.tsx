import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Download, Eye, EyeOff, History, Info, LayoutList, Palette, PlayCircle, RefreshCw, Trash2, User } from 'lucide-react';
import { clear, createStore } from 'idb-keyval';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { SubsFileButtons, SyncSettings } from '../components/SyncStatus';
import { Avatar, Button, Segmented, Switch } from '../components/ui';
import { shortAddress } from '../lib/format';
import { useActiveName, useSession } from '../lib/queries';
import { showChannel } from '../lib/hidden';
import { cameBack, channelPath, Link, pageScroll, useRoute } from '../lib/router';
import { forgetSearch, setKeepSearches, setNodeSuggest, useKeepSearches, useNodeSuggest } from '../lib/search';
import { noNameText, removeHistory, signIn } from '../lib/service';
import { APP_VERSION, CHANGELOG } from '../lib/changelog';
import { HOST } from '../lib/core';
import { msg, t, tc, tn, tr } from '../lib/i18n.ts';
import { chooseLanguage } from '../lib/language';
import { LANGUAGES } from '../lib/languages.ts';
import { useNodeLoadsWhole } from '../lib/nodeStreams';
import { anyKindOn } from '../lib/notify';
import { confirmDialog, isHubDecline, shownMode, toast, useHostTheme, useSettings, type Accent, type DownloadKind, type ListMode, type Settings, type ThemePref, type UiTheme } from '../lib/store';
import { hasWaitGame } from '../lib/waitGame.ts';

// The subtitle settings load with the page's other on-demand parts, not with the app.
const SubsSettings = lazy(() => import('../components/subtitles/SubsSettings'));
// The player's keys and gestures, the same window as Shift+? on the player, when it is opened.
const PlayerKeys = lazy(() => import('../components/PlayerKeys'));

const ACCENTS: { id: Accent; color: string; label: string }[] = [
  { id: 'theme', color: 'var(--theme-accent)', label: msg('The look’s own colour') },
  { id: 'red', color: '#ff2e55', label: msg('Q-Tube red') },
  { id: 'violet', color: '#8b6cff', label: msg('Violet') },
  { id: 'blue', color: '#4f7dff', label: msg('Blue') },
  { id: 'teal', color: '#16b8a6', label: msg('Teal') },
  { id: 'amber', color: '#e99a1c', label: msg('Amber') },
];

const LOOKS: { id: UiTheme; label: () => string; hint: () => string; dark: [string, string, string]; light: [string, string, string] }[] = [
  { id: 'lite', label: () => 'Q-Tube Lite', hint: () => t('Plain and fast, lists first'), dark: ['#181818', '#212121', '#e53935'], light: ['#ffffff', '#f2f2f2', '#cc0000'] },
  { id: 'hub30', label: () => 'Q-Tube Premium', hint: () => tc('looks like it', 'Matches {app}', { app: HOST }), dark: ['#0e0f14', '#1d1f27', '#84aff0'], light: ['#eee7dc', '#f6f2ea', '#2a56a5'] },
  { id: 'hub20', label: () => 'Q-Tube Classic', hint: () => t('The original Q-Tube'), dark: ['#0c0c10', '#2e2e2e', '#90caf9'], light: ['#f5f7fa', '#ffffff', '#1976d2'] },
  { id: 'black', label: () => tc('a look', 'Black'), hint: () => t('True black, dark only'), dark: ['#000000', '#16181c', '#1d9bf0'], light: ['#000000', '#16181c', '#1d9bf0'] },
  { id: 'white', label: () => tc('a look', 'White'), hint: () => t('Clean white, light only'), dark: ['#ffffff', '#f4f4f4', '#111111'], light: ['#ffffff', '#f4f4f4', '#111111'] },
];

function LookPicker() {
  const s = useSettings();
  const host = useHostTheme((h) => h.theme);
  return (
    <div className="look-grid" role="radiogroup" aria-label={tc('the colours of the app', 'Look')}>
      {LOOKS.map((l) => {
        const [bg, card, accent] = l[shownMode(l.id, s.theme, host)];
        return (
          <button key={l.id} role="radio" aria-checked={s.ui === l.id} className="look" onClick={() => s.update({ ui: l.id })}>
            <span className="look-preview" style={{ background: bg }}>
              <span style={{ background: card }} />
              <span style={{ background: card }} />
              <i style={{ background: accent }} />
            </span>
            <span className="look-label">{l.label()}</span>
            <span className="faint look-hint">{l.hint()}</span>
          </button>
        );
      })}
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="settings-row">
      <div className="grow">
        <div className="settings-title">{title}</div>
        {hint && <div className="faint settings-hint">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

/** The player's gestures and keys: press and hold for 2×, pull up while scrubbing, the keys (also on a phone, which has no Shift+?). */
function PlayerKeysRow({ step }: { step: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Row title={t('Player gestures and keys')} hint={t('Hold the video for 2×, pull up while dragging the seek bar to seek finer, and every key.')}>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {tc('verb', 'Show')}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <PlayerKeys step={step} gestures={matchMedia('(hover: none), (pointer: coarse)').matches} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </Row>
  );
}

/**
 * Scrolls the page so `el` is at its top, and keeps it there while what is above it loads (the
 * subtitle settings), until the page is scrolled by hand or for 2 s. Returns the stop.
 */
function scrollToTop(el: HTMLElement | null): (() => void) | undefined {
  const sc = pageScroll();
  if (!el || !sc) return;
  const set = () => {
    const top = sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12;
    if (Math.abs(sc.scrollTop - top) > 1) sc.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  };
  set();
  if (typeof ResizeObserver !== 'function') return;
  const ro = new ResizeObserver(set);
  ro.observe(sc.firstElementChild ?? el);
  const byHand = ['touchstart', 'wheel', 'keydown', 'pointerdown'] as const;
  const stop = () => {
    ro.disconnect();
    window.clearTimeout(timer);
    byHand.forEach((e) => sc.removeEventListener(e, stop));
  };
  const timer = window.setTimeout(stop, 2000);
  byHand.forEach((e) => sc.addEventListener(e, stop, { passive: true }));
  return stop;
}

/** A card a link elsewhere opens Settings at (`?show=`); Back to it keeps the spot it had. */
function useOpenedAt(what: string) {
  // A new object with each step, so the same link pressed again scrolls there again.
  const { query } = useRoute();
  const show = query.get('show') === what;
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (show && !cameBack()) return scrollToTop(card.current);
  }, [show, query]);
  return card;
}

/**
 * Hidden channels: each name opens its channel page, which says it is hidden; Show again brings it
 * back with the same message as everywhere else. A "Hidden channels" link elsewhere opens Settings
 * here (lib/hidden.ts HIDDEN_CHANNELS_PATH).
 */
function HiddenChannels() {
  const hidden = useSettings((s) => s.hidden);
  const card = useOpenedAt('hidden');
  return (
    <section className="card settings-card" id="hidden-channels" ref={card}>
      <h3>
        <EyeOff /> {t('Hidden channels')}
      </h3>
      {!hidden.length ? (
        <div className="faint">{t('None. Use “Hide this channel” on a channel’s page, under a video or in a Rev’s menu to stop seeing a channel’s videos, Revs, playlists and comments.')}</div>
      ) : (
        <>
          <div className="faint settings-hint">{t('Their videos, Revs, playlists and comments show nowhere in Q-Tube on this device. A name opens its page.')}</div>
          {hidden.map((n) => (
            <div key={n} className="settings-row">
              <Link to={channelPath(n)} className="grow truncate settings-title">
                {n}
              </Link>
              <Button size="sm" icon={<Eye />} aria-label={t('Show {name} again', { name: n })} onClick={() => showChannel(n)}>
                {t('Show again')}
              </Button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

/** What Hub shows while Q-Tube is closed, by the kinds that are on (lib/notifyRules.ts hubItems). */
function hubHint(s: Pick<Settings, 'notifyComments' | 'notifyReplies'>): string {
  return [
    t('Comments, replies, mentions and Super Likes show on your computer or phone even when Q-Tube is closed. {app} asks you once.', { app: HOST }),
    s.notifyComments !== s.notifyReplies ? t('{app} cannot tell comments from replies, so it shows them only while both are on.', { app: HOST }) : '',
    t('Likes, replies on your Revs and answers to your Rev replies show only here.'),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Likes, Super Likes, comments, replies and mentions: which ones the bell tells about, and Hub's own notifications. */
function NotifySettings() {
  const s = useSettings();
  const card = useOpenedAt('notifications');
  const session = useSession();
  // Asking never shows anything; an older Hub does not answer, and the switch stays away.
  const hub = useQuery({ queryKey: ['notify-hub-support'], queryFn: () => import('../lib/notifyHub').then((m) => m.hubSupport()), staleTime: Infinity, retry: false });
  const setHub = async (on: boolean) => {
    const m = await import('../lib/notifyHub');
    if (!on) {
      s.update({ notifyHub: false });
      await m.hubTurnOff().catch(() => undefined);
      return;
    }
    try {
      if (!(await m.hubTurnOn())) return;
      s.update({ notifyHub: true });
      await hub.refetch();
    } catch (e) {
      if (!isHubDecline(e)) toast.fail(t('Could not turn on notifications'), e);
    }
  };
  return (
    <section className="card settings-card" ref={card}>
      <h3>
        <Bell /> {t('Notifications')}
      </h3>
      <Row title={t('Likes')} hint={t('When someone likes one of your videos or video Revs. Photo Revs show only in Torq, and so do their likes and replies.')}>
        <Switch checked={s.notifyLikes} onChange={(notifyLikes) => s.update({ notifyLikes })} label={t('Notify about likes')} />
      </Row>
      <Row title={t('Super Likes')} hint={t('With the QORT and the message. Only Super Likes that were paid are shown.')}>
        <Switch checked={s.notifySuperLikes} onChange={(notifySuperLikes) => s.update({ notifySuperLikes })} label={t('Notify about Super Likes')} />
      </Row>
      <Row title={t('Comments')} hint={t('On your videos, movies, series and video Revs, and on your posts in Torq.')}>
        <Switch checked={s.notifyComments} onChange={(notifyComments) => s.update({ notifyComments })} label={t('Notify about comments')} />
      </Row>
      <Row title={t('Replies')} hint={t('When someone answers one of your comments, Super Likes or Rev replies.')}>
        <Switch checked={s.notifyReplies} onChange={(notifyReplies) => s.update({ notifyReplies })} label={t('Notify about replies')} />
      </Row>
      <Row title={t('Mentions')} hint={t('When a comment names you with @, in Q-Tube, Torq or another app that writes comments the same way. Not for @ in posts or Rev captions.')}>
        <Switch checked={s.notifyMentions} onChange={(notifyMentions) => s.update({ notifyMentions })} label={t('Notify about mentions')} />
      </Row>
      {hub.data?.supported && (
        <Row title={t('Notifications from {app}', { app: HOST })} hint={hubHint(s)}>
          <Switch checked={s.notifyHub && hub.data.allowed} disabled={!session?.names.length || !anyKindOn(s)} onChange={(on) => void setHub(on)} label={t('Notifications from {app}', { app: HOST })} />
        </Row>
      )}
      <div className="faint settings-hint">{t('Kept on this device: what you mark read here stays new on your other ones.')}</div>
    </section>
  );
}

export function SettingsPage() {
  const s = useSettings();
  const loadsWhole = useNodeLoadsWhole();
  const session = useSession();
  const active = useActiveName();
  const qc = useQueryClient();
  const keepSearches = useKeepSearches();
  const nodeSuggest = useNodeSuggest();
  return (
    <div className="settings-page">
      <div className="page-head">
        <div className="titles">
          <h1>{t('Settings')}</h1>
          <p>{t('Saved on this device. Subscriptions also follow your account.')}</p>
        </div>
      </div>

      <section className="card settings-card">
        <h3>
          <User /> {t('Account')}
        </h3>
        {session ? (
          <>
            <Row title={active || noNameText(t('No name yet'))} hint={[shortAddress(session.address), session.namesUnread ? '' : tn(session.names.length, '{n} name', '{n} names')].filter(Boolean).join(' · ')}>
              {active && (
                <Link to={channelPath(active)} className="btn btn-sm">
                  <Avatar name={active} size={20} /> {t('Your channel')}
                </Link>
              )}
            </Row>
            {active && (
              <Row title={t('Genres of your older titles')} hint={t('Every genre stands alone now, and a title can have up to 4. Pick new ones for many titles in one go.')}>
                <Link to={channelPath(active, 'genres')} className="btn btn-sm">
                  {tc('verb', 'Open')}
                </Link>
              </Row>
            )}
          </>
        ) : (
          <Row title={t('Not signed in')} hint={t('Sign in to like, comment, publish and keep your subscriptions per account.')}>
            <Button size="sm" variant="primary" onClick={() => void signIn()}>
              {t('Sign in')}
            </Button>
          </Row>
        )}
      </section>

      <section className="card settings-card">
        <h3>
          <RefreshCw /> {t('Subscriptions on all your devices')}
        </h3>
        <SyncSettings />
        <SubsFileButtons />
      </section>

      <section className="card settings-card">
        <h3>
          <Palette /> {t('Appearance')}
        </h3>
        <LookPicker />
        <Row title={t('Language')} hint={s.language ? undefined : t('As in {app}.', { app: HOST })}>
          <select
            className="select settings-select"
            aria-label={t('Language')}
            value={s.language}
            onChange={(e) => {
              s.update({ language: e.target.value });
              chooseLanguage(e.target.value);
            }}
          >
            <option value="">{t('Same as {app}', { app: HOST })}</option>
            {Object.entries(LANGUAGES).map(([id, name]) => (
              <option key={id} value={id} lang={id}>
                {name}
              </option>
            ))}
          </select>
        </Row>
        {s.ui === 'black' || s.ui === 'white' ? (
          // One look in its two modes, as with the button in the top bar. What the other looks use stays as it was.
          <Row title={t('Light or dark')} hint={t('Black is the dark one, White the light one.')}>
            <Segmented<ThemePref>
              value={s.ui === 'black' ? 'dark' : 'light'}
              onChange={(mode) => s.update({ ui: mode === 'dark' ? 'black' : 'white' })}
              options={[
                { value: 'dark', label: tc('colours', 'Dark') },
                { value: 'light', label: tc('colours', 'Light') },
              ]}
            />
          </Row>
        ) : (
          <Row title={t('Light or dark')} hint={t('Auto follows {app}.', { app: HOST })}>
            <Segmented<ThemePref>
              value={s.theme}
              onChange={(theme) => s.update({ theme })}
              options={[
                { value: 'auto', label: tc('automatic', 'Auto') },
                { value: 'dark', label: tc('colours', 'Dark') },
                { value: 'light', label: tc('colours', 'Light') },
              ]}
            />
          </Row>
        )}
        <Row title={t('Accent colour')}>
          <div className="row gap-8">
            {ACCENTS.map((a) => (
              <button key={a.id} className="swatch" style={{ background: a.color }} aria-label={tr(a.label)} aria-pressed={s.accent === a.id} data-tip={tr(a.label)} onClick={() => s.update({ accent: a.id })} />
            ))}
          </div>
        </Row>
        <Row title={t('Reduce motion')} hint={t('No page animations or growing thumbnails. Videos show pictures instead of moving clips.')}>
          <Switch checked={s.reduceMotion} onChange={(reduceMotion) => s.update({ reduceMotion })} label={t('Reduce motion')} />
        </Row>
      </section>

      <section className="card settings-card">
        <h3>
          <PlayCircle /> {t('Video and audio')}
        </h3>
        <Row title={t('Start videos automatically')} hint={t('As soon as your node can play them.')}>
          <Switch checked={s.autoplay} onChange={(autoplay) => s.update({ autoplay })} label={t('Autoplay')} />
        </Row>
        <Row title={t('Play the next video')} hint={t('When a video ends, the next one starts at once. It is fetched while the one before it plays.')}>
          <Switch checked={s.autoplayNext} onChange={(autoplayNext) => s.update({ autoplayNext })} label={t('Autoplay next')} />
        </Row>
        <Row title={t('Resume playback')} hint={t('Start where you stopped last time.')}>
          <Switch checked={s.resume} onChange={(resume) => s.update({ resume })} label={t('Resume playback')} />
        </Row>
        <Row title={t('Skip forward and back')} hint={t('Double-tap the sides of the video, j / l, or the media keys.')}>
          <Segmented<string>
            value={String(s.seekStep)}
            onChange={(v) => s.update({ seekStep: Number(v) })}
            options={['5', '10', '15', '30'].map((v) => ({ value: v, label: tc('seconds', '{s} s', { s: v }) }))}
          />
        </Row>
        <Row title={t('Theater mode')} hint={t('Wide player on big screens (t).')}>
          <Switch checked={s.theater} onChange={(theater) => s.update({ theater })} label={t('Theater mode')} />
        </Row>
        <Row title={t('A game while a video loads')} hint={t('Falling blocks until it starts: arrow keys, or tap and swipe. In the Q-Tube Lite look.')}>
          <Switch checked={hasWaitGame(s.waitGame, loadsWhole)} onChange={(waitGame) => s.update({ waitGame })} label={t('A game while a video loads')} />
        </Row>
        <PlayerKeysRow step={s.seekStep} />
      </section>

      <Suspense fallback={null}>
        <SubsSettings />
      </Suspense>

      <section className="card settings-card">
        <h3>
          <Download /> {t('Downloads')}
        </h3>
        <Row title={t('The Download button saves')} hint={t("Audio only is the video's own sound (no re-encoding), for videos in MP4: an .m4a file, or for a song an .mp3, .flac or .opus file, depending on what it was.")}>
          <Segmented<DownloadKind>
            value={s.download}
            onChange={(download) => s.update({ download })}
            options={[
              { value: 'ask', label: tc('each time', 'Ask') },
              { value: 'video', label: t('Video') },
              { value: 'audio', label: t('Audio') },
            ]}
          />
        </Row>
      </section>

      <section className="card settings-card">
        <h3>
          <LayoutList /> {tc('videos, lists and comments', 'Content')}
        </h3>
        <Row title={t('Video lists')} hint={t('Rows show the thumbnail beside the title; auto uses rows on phones in the Q-Tube Lite look.')}>
          <Segmented<ListMode>
            value={s.listMode}
            onChange={(listMode) => s.update({ listMode })}
            options={[
              { value: 'auto', label: tc('automatic', 'Auto') },
              { value: 'list', label: tc('how lists look', 'Rows') },
              { value: 'grid', label: tc('how lists look', 'Grid') },
            ]}
          />
        </Row>
        <Row title={t('Revs at the top of Home')} hint={t("Without them there, Show Revs is the last card of the first row, and a channel's Revs still open from the ring around its picture and from its page.")}>
          <Switch checked={s.homeRevs} onChange={(homeRevs) => s.update({ homeRevs })} label={t('Revs at the top of Home')} />
        </Row>
        <Row title={t('Show comments')}>
          <Switch checked={s.showComments} onChange={(showComments) => s.update({ showComments })} label={t('Show comments')} />
        </Row>
        <Row title={t('Show “Up next”')} hint={t('The list beside or under the video.')}>
          <Switch checked={s.showUpNext} onChange={(showUpNext) => s.update({ showUpNext })} label={tc('the list Up next', 'Show up next')} />
        </Row>
        <Row title={t('Open descriptions in full')}>
          <Switch checked={s.expandDescription} onChange={(expandDescription) => s.update({ expandDescription })} label={t('Open descriptions in full')} />
        </Row>
      </section>

      <NotifySettings />

      <section className="card settings-card">
        <h3>
          <History /> {tc('watched videos', 'History')}
        </h3>
        <Row title={t('Keep a watch history')} hint={t('On this device: Continue watching and resume use it.')}>
          <Switch checked={s.keepHistory} onChange={(keepHistory) => s.update({ keepHistory })} label={t('Keep a watch history')} />
        </Row>
        <Row
          title={t('Recommendations from my history')}
          hint={t('For you, Up next and the picks in Music, Podcasts, Movies and TV Series learn from what you watch and play. Worked out on this device only: nothing about it is published or sent to the node. Off: only your subscriptions and what other viewers liked count.')}
        >
          <Switch checked={s.personalRecs && s.keepHistory} disabled={!s.keepHistory} onChange={(personalRecs) => s.update({ personalRecs })} label={t('Recommendations from my history')} />
        </Row>
        <Row title={t('Clear watch history')}>
          <Button
            size="sm"
            onClick={async () => {
              const { ok } = await confirmDialog({ title: t('Clear your watch history?'), body: t('Continue watching and resume points on this device are removed.'), confirmLabel: tc('a history', 'Clear'), tone: 'danger' });
              if (!ok) return;
              await removeHistory('all');
              void qc.invalidateQueries({ queryKey: ['history'] });
              toast.success(t('Watch history cleared'));
            }}
          >
            {tc('a history', 'Clear')}
          </Button>
        </Row>
        <Row title={t('Remember my searches')} hint={t('Only on this device, under the search box.')}>
          <Switch checked={keepSearches} onChange={setKeepSearches} label={t('Remember my searches')} />
        </Row>
        <Row title={t('Suggestions from the node while typing')} hint={t('Off: suggestions come only from this device; the node is asked only when you search.')}>
          <Switch checked={nodeSuggest} onChange={setNodeSuggest} label={t('Suggestions from the node while typing')} />
        </Row>
        <Row title={t('Clear search history')}>
          <Button
            size="sm"
            onClick={async () => {
              const { ok } = await confirmDialog({ title: t('Clear your search history?'), body: t('Recent searches on this device are removed.'), confirmLabel: tc('a history', 'Clear'), tone: 'danger' });
              if (!ok) return;
              forgetSearch('all');
              toast.success(t('Search history cleared'));
            }}
          >
            {tc('a history', 'Clear')}
          </Button>
        </Row>
      </section>

      <HiddenChannels />

      <section className="card settings-card">
        <h3>
          <Trash2 /> {t('Storage')}
        </h3>
        <Row title={t('Clear cached thumbnails and details')} hint={t('Q-Tube keeps video details, thumbnails and checked Super Like payments to load fast. Your history and lists stay.')}>
          <Button
            size="sm"
            onClick={async () => {
              await clear(createStore('qtube-cache-v2', 'kv'));
              qc.clear();
              toast.success(t('Cache cleared'));
            }}
          >
            {t('Clear cache')}
          </Button>
        </Row>
      </section>

      <section className="card settings-card">
        <h3>
          <Info /> {tc('about the app', 'About')}
        </h3>
        <Row title={`Q-Tube ${APP_VERSION}`} hint={t('Videos on the Qortal Data Network. Compatible with every Q-Tube video, playlist, like, comment and Super Like.')} />
        <details className="changelog">
          <summary>{t('What’s new')}</summary>
          {CHANGELOG.map((c) => (
            <div key={c.version} className="changelog-entry">
              <div className="settings-title">
                {c.version} <span className="faint">· {c.date}</span>
              </div>
              {c.parts.map((part) => (
                <section key={part.title}>
                  <h4>{part.title}</h4>
                  <ul>
                    {part.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}
        </details>
      </section>
    </div>
  );
}
