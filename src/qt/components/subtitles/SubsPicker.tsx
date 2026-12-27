// "Download" for a video with subtitles: which of them to save with it. Opened by lib/downloadVideo.ts
// and loaded on first use; it renders in a small React root of its own, as the video actions do
// (VideoActions.tsx), so any download button can open it.
// Opened through pickSubtitles, so its components are never hot-reloaded alone.
/* eslint-disable react-refresh/only-export-components */
import { QueryClientProvider } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { create } from 'zustand';
import { HOST, hasQortal } from '../../lib/core';
import { t, tn } from '../../lib/i18n.ts';
import { queryClient } from '../../lib/queries';
import { fetchMeta, pool, type MetaEntry } from '../../lib/subtitles/body';
import { describeRows, groupTracks, needsMeta, viewerLanguages, type Track } from '../../lib/subtitles/describe';
import type { SubRow } from '../../lib/subtitles/find';
import { trackName } from '../../lib/subtitles/languages';
import { bestMatch, keepSavedPicks, savedPicks, subsPrefs } from '../../lib/subtitles/prefs';
import { likeLastTime, nextPicks, type SavedPick } from '../../lib/subtitles/saveNames';
import { T } from '../T';
import { Button, Modal } from '../ui';
import { TrackLabel, trackAria } from './TrackLabel';
import '../../styles/subtitles-menu.css';
import '../../styles/subs-picker.css';

interface Ask {
  title: string;
  /** The video's channel name. */
  channel: string;
  rows: SubRow[];
  done: (picked: Track[] | null) => void;
}

const useAsk = create<{ ask: Ask | null; n: number }>(() => ({ ask: null, n: 0 }));

let mounted = false;
/** Resolves with the tracks to save (none: the video alone), or null when the window was closed. */
export function pickSubtitles(v: Omit<Ask, 'done'>): Promise<Track[] | null> {
  if (!mounted) {
    mounted = true;
    const host = document.createElement('div');
    document.body.appendChild(host);
    createRoot(host).render(
      <QueryClientProvider client={queryClient}>
        <Layer />
      </QueryClientProvider>,
    );
  }
  useAsk.getState().ask?.done(null);
  return new Promise((resolve) => {
    const done = (picked: Track[] | null) => {
      useAsk.setState({ ask: null });
      resolve(picked);
    };
    useAsk.setState((s) => ({ ask: { ...v, done }, n: s.n + 1 }));
  });
}

function Layer() {
  const { ask, n } = useAsk();
  return ask ? <Picker key={n} ask={ask} /> : null;
}

const idOf = (r: { name: string; identifier: string }) => `${r.name}/${r.identifier}`;

/** The rows as tracks: what the search says at once, the kind and label of older ones as the node tells them. */
function useTracks({ rows, channel }: Ask): Track[] {
  const [meta, setMeta] = useState<Record<string, MetaEntry>>({});
  useEffect(() => {
    let on = true;
    const unsure = new Set(describeRows(rows, { channel }, {}).filter(needsMeta).map(idOf));
    const ask = async (r: SubRow) => {
      const e = await fetchMeta(r);
      if (on && e) setMeta((m) => ({ ...m, [idOf(r)]: e }));
    };
    void pool(
      rows.filter((r) => unsure.has(idOf(r))),
      3,
      ask,
      () => !on,
    );
    return () => {
      on = false;
    };
  }, [rows, channel]);
  return useMemo(() => describeRows(rows, { channel }, meta), [rows, channel, meta]);
}

/** Those saved the last time, as far as this video has them; before the first time the one the player would show. */
function likely(tracks: Track[], last: SavedPick[] | null): Track[] {
  if (last) return likeLastTime(tracks, last);
  const prefs = subsPrefs();
  const shown = prefs.on ? bestMatch(tracks, prefs) : null;
  return shown ? [shown] : [];
}

function Picker({ ask }: { ask: Ask }) {
  const tracks = useTracks(ask);
  const [viewer] = useState(() => viewerLanguages(subsPrefs().tag));
  const [last] = useState(savedPicks);
  const groups = useMemo(() => groupTracks(tracks, { viewer }), [tracks, viewer]);
  const all = [...groups.channel, ...groups.community, ...groups.folded];
  const proposed = likely(all, last);
  // What is ticked, once the person changed it; until then what is proposed.
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const ticked = chosen ?? new Set(proposed.map((t) => t.id));
  const picked = all.filter((t) => ticked.has(t.id));
  const [more, setMore] = useState(false);
  const [filter, setFilter] = useState('');

  const toggle = (t: Track) => {
    const next = new Set(ticked);
    if (!next.delete(t.id)) next.add(t.id);
    setChosen(next);
    // Those of the community stay unfolded when the last one is unticked.
    if (groups.folded.includes(t)) setMore(true);
  };
  const start = () => {
    const keep = nextPicks(all, picked, proposed, last);
    if (keep) keepSavedPicks(keep);
    ask.done(picked);
  };

  const q = filter.trim().toLowerCase();
  const match = (track: Track) => {
    const n = trackName(track.tag);
    return !q || [n.name, n.title, n.english, n.autonym ?? '', track.tag ?? '', track.name, track.label ?? ''].some((x) => x.toLowerCase().includes(q));
  };
  const row = (track: Track, community: boolean) => (
    <label key={track.id} className="subs-pick">
      <input type="checkbox" className="check" checked={ticked.has(track.id)} onChange={() => toggle(track)} aria-label={trackAria(track, { community })} />
      <TrackLabel track={track} community={community} showDate={groups.sameLooking.has(track.id)} />
    </label>
  );
  const channel = groups.channel.filter(match);
  const community = groups.community.filter(match);
  const folded = groups.folded.filter(match);

  return (
    <Modal
      open
      pickOnly
      onClose={() => ask.done(null)}
      title={t('Download')}
      icon={<Download />}
      footer={
        <>
          <Button variant="ghost" onClick={() => ask.done(null)}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" onClick={start}>
            {!picked.length ? t('Video only') : tn(picked.length, 'Video and {n} subtitle file', 'Video and {n} subtitle files')}
          </Button>
        </>
      }
    >
      <div className="subs-picker">
        <p className="faint">
          <T text="Subtitles to download with <b>{title}</b>" tags={{ b: (x) => <b>{x}</b> }} vars={{ title: ask.title }} />
        </p>
        {groups.filter && <input className="input" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('Find a language')} aria-label={t('Find a language')} />}
        {channel.length > 0 && (
          <div role="group" aria-label={t('From {name}', { name: ask.channel })}>
            <div className="qp-subs-head" aria-hidden="true">
              {t('From {name}', { name: ask.channel })}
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
              (more || q || folded.some((track) => ticked.has(track.id)) ? (
                folded.map((track) => row(track, true))
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setMore(true)}>
                  {t('More from the community ({n})', { n: folded.length })}
                </Button>
              ))}
          </div>
        )}
        {q && !channel.length && !community.length && !folded.length && <p className="faint">{t('No language matches “{text}”.', { text: filter.trim() })}</p>}
        <p className="faint subs-picker-hint">
          {t('Each is a file of its own, named like the video. Video players find it when both are in one folder.')}
          {hasQortal() && ` ${t('{host} asks you about every file.', { host: HOST })}`}
        </p>
      </div>
    </Modal>
  );
}
