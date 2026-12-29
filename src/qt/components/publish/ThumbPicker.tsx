// Choosing a video's thumbnail: one of the frames taken from it (the best one is picked
// automatically), a moment picked on a slider, or a picture from the device. For a song it is the
// picture of its video: the cover in its file, a picture from the device, or a card with its title.
import clsx from 'clsx';
import { Check, ImagePlus, Scissors, Type } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { duration as clock } from '../../lib/format';
import { t, tc } from '../../lib/i18n.ts';
import { addressOf, grabFrame, imageToCover, type Frame } from './media';

interface Choice {
  /** Null: the card with a song's title. */
  cover: string | null;
  label: string;
}

export function ThumbPicker({
  file,
  title,
  frames,
  custom,
  cover,
  length,
  song,
  disabled,
  onPick,
  onCustom,
  onUseForAll,
  onError,
}: {
  /** The picked file, or the address of one on the node. */
  file: File | string;
  title: string;
  frames: Frame[];
  custom: { cover: string; extract: string | null } | null;
  cover: string | null;
  length: number;
  /** It is a song, with this cover in its file. */
  song?: { ownCover: string | null };
  disabled?: boolean;
  onPick: (cover: string | null) => void;
  onCustom: (custom: { cover: string; extract: string | null }) => void;
  /** Shown when there are several videos: the picked picture for all of them. */
  onUseForAll?: () => void;
  onError: (message: string) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [moment, setMoment] = useState(false);
  const [busy, setBusy] = useState(false);
  const choices: Choice[] = [
    ...frames.map((f, i) => ({
      cover: f.cover,
      label: t('Frame {number}, at {time}', { number: i + 1, time: clock(f.time) || '0:00' }),
    })),
    ...(song?.ownCover
      ? [{ cover: song.ownCover, label: t('The cover in the file') }]
      : []),
    ...(custom
      ? [
          {
            cover: custom.cover,
            label: custom.extract ? tc('thumbnail', 'Your moment') : tc('thumbnail', 'Your picture'),
          },
        ]
      : []),
    ...(song ? [{ cover: null, label: t('No cover, only the title') }] : []),
  ];
  const chosen = choices.findIndex((c) => c.cover === cover);
  const selected = Math.max(0, chosen);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const n = choices.length;
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + step + n) % n;
    onPick(choices[next].cover);
    refs.current[next]?.focus();
  };

  const pickImage = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/'))
      return onError(t('Choose an image file (JPG, PNG or WebP).'));
    if (f.size > 20 * 1024 * 1024)
      return onError(t('Images up to 20 MB, please.'));
    setBusy(true);
    try {
      const c = await imageToCover(f);
      onCustom({ cover: c, extract: null });
    } catch (e) {
      onError(e instanceof Error ? e.message : t('Could not read that image.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pub-thumbs">
      {choices.length > (song ? 1 : 0) && (
        <div
          className={clsx('pub-thumb-row', song && 'song')}
          role="radiogroup"
          aria-label={t('Thumbnail for {title}', { title: title || (typeof file === 'string' ? '' : file.name) })}
        >
          {choices.map((c, i) => (
            <button
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={i === chosen}
              aria-label={c.label}
              title={c.cover ? undefined : c.label}
              tabIndex={i === selected ? 0 : -1}
              className="pub-thumb-opt"
              disabled={disabled}
              onClick={() => onPick(c.cover)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {c.cover ? (
                <img src={c.cover} alt="" draggable={false} />
              ) : (
                <Type aria-hidden="true" />
              )}
              {i === chosen && (
                <span className="pub-thumb-check" aria-hidden="true">
                  <Check />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      <div className="pub-thumb-actions">
        <button
          type="button"
          className="pub-chip"
          disabled={disabled || busy}
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          {busy ? t('Preparing…') : t('Choose image')}
        </button>
        {length > 0 && frames.length > 0 && (
          <button
            type="button"
            className={clsx('pub-chip', moment && 'on')}
            aria-expanded={moment}
            disabled={disabled}
            onClick={() => setMoment((m) => !m)}
          >
            <Scissors aria-hidden="true" />
            {tc('of the video', 'Pick a moment')}
          </button>
        )}
        {onUseForAll && cover && (song || cover === custom?.cover) && (
          <button
            type="button"
            className="pub-chip"
            disabled={disabled}
            onClick={onUseForAll}
          >
            {song ? t('Use for all') : t('Use for all videos')}
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pickImage(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {moment && (
        <MomentPicker
          file={file}
          length={length}
          onCancel={() => setMoment(false)}
          onUse={(f) => {
            onCustom({ cover: f.cover, extract: f.extract });
            setMoment(false);
          }}
          onError={onError}
        />
      )}
    </div>
  );
}

/** Keeps the place of the four thumbnails and their buttons, so the fields below do not move when they come. */
export function ThumbsToCome({ song }: { song?: boolean }) {
  return (
    <div className="pub-thumbs" aria-hidden="true">
      {!song && (
        <div className="pub-thumb-row">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="pub-thumb-wait" />
          ))}
        </div>
      )}
      <div className="pub-thumb-actions-wait" />
    </div>
  );
}

/** A small player with a slider: the frame under the slider becomes the thumbnail. */
function MomentPicker({
  file,
  length,
  onUse,
  onCancel,
  onError,
}: {
  file: File | string;
  length: number;
  onUse: (f: Frame) => void;
  onCancel: () => void;
  onError: (m: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(() => Math.min(length / 3, length));
  const [ready, setReady] = useState(false);
  const id = useId();
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const [url, free] = addressOf(file);
    v.src = url;
    return () => {
      v.removeAttribute('src');
      v.load();
      free();
    };
  }, [file]);
  useEffect(() => {
    const v = video.current;
    if (v && v.readyState >= 1 && Math.abs(v.currentTime - time) > 0.01)
      v.currentTime = time;
  }, [time]);
  const step = length > 600 ? 1 : length > 60 ? 0.25 : 0.04;
  return (
    <div className="pub-moment" role="group" aria-label={tc('of the video', 'Pick a moment')}>
      <video
        ref={video}
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = time;
        }}
        onSeeked={() => setReady(true)}
        onError={() => onError(t('This video cannot be shown here.'))}
      />
      <div className="pub-moment-bar">
        <label htmlFor={id} className="sr-only">
          {t('Moment in the video')}
        </label>
        <input
          id={id}
          type="range"
          min={0}
          max={Math.max(length - 0.05, 0)}
          step={step}
          value={time}
          aria-valuetext={clock(time) || '0:00'}
          onChange={(e) => {
            setReady(false);
            setTime(Number(e.target.value));
          }}
        />
        <span className="pub-moment-time" aria-hidden="true">
          {clock(time) || '0:00'} / {clock(length)}
        </span>
      </div>
      <div className="pub-moment-actions">
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onCancel}
        >
          {t('Cancel')}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!ready}
          onClick={() => {
            const v = video.current;
            if (!v || !v.videoWidth) return;
            try {
              onUse(grabFrame(v));
            } catch {
              onError(t('Could not take that frame.'));
            }
          }}
        >
          {t('Use this frame')}
        </button>
      </div>
    </div>
  );
}
