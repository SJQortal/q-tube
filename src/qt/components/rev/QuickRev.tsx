import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  Clapperboard,
  FileVideo,
  LogIn,
  Plus,
  RefreshCw,
  Square,
  SwitchCamera,
  Trash2,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HOST } from '../../lib/core';
import { bytes } from '../../lib/format';
import { t, tc, tn } from '../../lib/i18n.ts';
import { useActiveName, useRecentNames, useSession, useSetActiveName } from '../../lib/queries';
import {
  captionLayer,
  clock,
  closeQuickRev,
  prepareRevVideo,
  publishRevs,
  releasePrepared,
  REV_ACCEPT,
  revLink,
  useQuickRev,
  type PreparedRev,
} from '../../lib/rev';
import {
  REC_AUDIO_BPS,
  REC_SLICE_MS,
  REC_VIDEO_BPS,
  recordingFull,
  recordingStop,
  REV_MAX_BYTES,
  REV_MAX_MS,
} from '../../lib/revLimits.ts';
import { movedBy, newRevSetId, REV_SET_MAX } from '../../lib/revSet.ts';
import { noNameText, signIn } from '../../lib/service';
import { confirmDialog, errorText, isHubDecline, toast } from '../../lib/store';
import { NameSwitch } from '../NameSwitch';
import { MentionBox } from '../MentionBox';
import { Banner, Button, IconButton, Modal, Spinner } from '../ui';
import { openWebLink } from '../WebLink';
import { RevStage } from './RevStage';

/** A recording format Torq accepts: MP4 (H.264 + AAC) first, else WebM (VP9 or VP8 + Opus). */
function recorderType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ].find((t) => MediaRecorder.isTypeSupported(t));
}

const canRecordHere = () =>
  typeof MediaRecorder !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia);

/** Phones and tablets record with their own camera app (better quality, no permission prompt here). */
const touchFirst = () =>
  window.matchMedia?.('(pointer: coarse)').matches ?? false;

/**
 * Record opens the device's camera app (a phone, or where this page cannot record): the app does
 * not stop at a Rev's limits by itself, so Quick Rev checks the clip when it comes back.
 */
const recordsWithCameraApp = () => touchFirst() || !canRecordHere();

/** The recording stopped by itself at a Rev's limit: at 3:00, or before the file passed 100 MB. */
interface AutoStop {
  why: 'time' | 'size';
  /** How long it had recorded. */
  ms: number;
}

const autoStopNote = (s: AutoStop) =>
  s.why === 'size'
    ? t('The recording stopped at {time}: a Rev can be at most {size}.', {
        time: clock(s.ms),
        size: bytes(REV_MAX_BYTES),
      })
    : t('The recording stopped at {time}, the longest a Rev can be.', {
        time: clock(REV_MAX_MS),
      });

/**
 * Records up to 3 minutes from the camera, in a 9:16 frame. It stops by itself at 3:00, or
 * sooner when the file would pass 100 MB (it watches what the recorder hands over).
 */
function Recorder({
  busy,
  onDone,
  onFail,
}: {
  /** The clip it made is being checked. */
  busy: boolean;
  onDone: (f: File, stopped: AutoStop | null) => void;
  onFail: (e: unknown) => void;
}) {
  const live = useRef<HTMLVideoElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  // What the recorder has handed over so far, and its biggest piece.
  const size = useRef({ bytes: 0, biggest: 0 });
  // Why it stopped, when it stopped by itself.
  const auto = useRef<AutoStop | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [recorded, setRecorded] = useState(0);

  useEffect(() => {
    let dead = false;
    let got: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: facing,
          width: { ideal: 1080 },
          height: { ideal: 1920 },
        },
        audio: true,
      })
      .then((s) => {
        if (dead) return s.getTracks().forEach((t) => t.stop());
        got = s;
        setStream(s);
      })
      .catch((e) => {
        if (!dead) onFail(e);
      });
    return () => {
      dead = true;
      got?.getTracks().forEach((t) => t.stop());
    };
  }, [facing, onFail]);

  useEffect(() => {
    if (live.current) live.current.srcObject = stream;
  }, [stream]);

  // Leaving while recording (Back, close, Escape) throws the clip away: the recorder is cut off
  // before stopping, so no file comes out of it. The camera stops with the stream's effect.
  useEffect(
    () => () => {
      const r = recorder.current;
      recorder.current = null;
      if (r) {
        r.ondataavailable = null;
        r.onstop = null;
        if (r.state !== 'inactive') {
          try {
            r.stop();
          } catch {
            /* already stopped */
          }
        }
      }
      chunks.current = [];
    },
    []
  );

  /** Stops the recording; `why` when it stops by itself at a limit. */
  const stop = (why: AutoStop['why'] | null = null, ms = 0) => {
    if (recorder.current?.state !== 'recording') return;
    auto.current = why ? { why, ms } : null;
    recorder.current.stop();
  };

  /** At a limit (3:00, or the file nearly 100 MB) it stops by itself. */
  const check = (from: number) => {
    const ms = Date.now() - from;
    const why = recordingStop({
      elapsedMs: ms,
      bytes: size.current.bytes,
      biggestPiece: size.current.biggest,
    });
    if (why) stop(why, ms);
  };
  const checkRef = useRef(check);
  useEffect(() => {
    checkRef.current = check;
  });

  useEffect(() => {
    if (!startedAt) return;
    const t = window.setInterval(() => {
      setElapsed(Date.now() - startedAt);
      setRecorded(size.current.bytes);
      checkRef.current(startedAt);
    }, 200);
    return () => window.clearInterval(t);
  }, [startedAt]);

  const start = () => {
    if (!stream) return;
    const type = recorderType();
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        videoBitsPerSecond: REC_VIDEO_BPS,
        audioBitsPerSecond: REC_AUDIO_BPS,
      });
    } catch (e) {
      return onFail(e);
    }
    const from = Date.now();
    chunks.current = [];
    size.current = { bytes: 0, biggest: 0 };
    auto.current = null;
    r.ondataavailable = (e) => {
      if (!e.data.size) return;
      chunks.current.push(e.data);
      size.current = {
        bytes: size.current.bytes + e.data.size,
        biggest: Math.max(size.current.biggest, e.data.size),
      };
      // Each piece is checked as it comes: a fast-growing file stops before it is too big.
      checkRef.current(from);
    };
    r.onstop = () => {
      setStartedAt(0);
      const mime = (r.mimeType || type || 'video/webm').split(';')[0];
      const blob = new Blob(chunks.current, { type: mime });
      onDone(
        new File([blob], `rev.${mime.includes('mp4') ? 'mp4' : 'webm'}`, {
          type: mime,
        }),
        auto.current
      );
    };
    r.start(REC_SLICE_MS);
    recorder.current = r;
    setElapsed(0);
    setRecorded(0);
    setStartedAt(from);
  };

  const recording = startedAt > 0;
  const full = recordingFull({ elapsedMs: elapsed, bytes: recorded });
  return (
    <div className="qrev-recorder">
      <div className="qrev-camera">
        <video
          ref={live}
          className={clsx(facing === 'user' && 'mirror')}
          autoPlay
          muted
          playsInline
        />
        {!stream && (
          <div className="qrev-camera-wait">
            <Spinner /> {t('Starting the camera…')}
          </div>
        )}
        {recording && (
          <span className="qrev-rec-time">
            <i /> {clock(elapsed)} / {clock(REV_MAX_MS)}
            {full.bySize && (
              <>
                {' '}
                ·{' '}
                {t('{size} of {most}', {
                  size: bytes(recorded),
                  most: bytes(REV_MAX_BYTES),
                })}
              </>
            )}
          </span>
        )}
        <span
          className="qrev-rec-bar"
          style={{ transform: `scaleX(${full.part})` }}
        />
      </div>
      <div className="qrev-rec-controls">
        <button
          type="button"
          className="rev-round"
          aria-label={t('Switch camera')}
          disabled={recording || busy}
          onClick={() => {
            setStream(null);
            setFacing((f) => (f === 'user' ? 'environment' : 'user'));
          }}
        >
          <SwitchCamera />
        </button>
        <button
          type="button"
          className={clsx('qrev-rec-btn', recording && 'on')}
          aria-label={t(recording ? 'Stop recording' : 'Start recording')}
          disabled={!stream || busy}
          onClick={recording ? () => stop() : start}
        >
          {recording ? <Square /> : <Circle />}
        </button>
        <span className="qrev-rec-spacer" />
      </div>
      {busy && <Checking />}
    </div>
  );
}

const Checking = () => (
  <div className="qrev-reading" role="status">
    <Spinner /> {t('Checking the video…')}
  </div>
);

type Step = 'pick' | 'record' | 'edit' | 'posting';

/** One of the Revs to post. */
interface Clip {
  prepared: PreparedRev;
  caption: string;
  /** Why its recording stopped by itself, shown with it. */
  note: string | null;
  /** It came from the camera here, not from a file: it is kept nowhere else. */
  recorded: boolean;
}

const nobody: ReadonlySet<string> = new Set();

/**
 * Quick Rev: pick or record short videos, add captions, post them as Torq Revs. They show in
 * Torq's Revs and at the top of Q-Tube's home. Several are posted together, as a set that plays in
 * the order they have here.
 */
export default function QuickRev() {
  const session = useSession();
  // Posted as the app's active name; switching here switches it everywhere.
  const name = useActiveName();
  const recentNames = useRecentNames();
  const setActiveName = useSetActiveName();
  const [step, setStep] = useState<Step>('pick');
  const [clips, setClips] = useState<Clip[]>([]);
  const [at, setAt] = useState(0);
  const [start] = useState(() => useQuickRev.getState().start);
  // Which of the videos chosen last is being checked.
  const [reading, setReading] = useState<{ n: number; of: number } | null>(
    start && { n: 1, of: start.length }
  );
  const [error, setError] = useState<string | null>(null);
  const pickName = (n: string) => {
    try {
      setActiveName(n);
      toast.info(t('Now posting as {name}', { name: n }));
    } catch (e) {
      setError(errorText(e));
    }
  };
  // The name some of them already went out under: finishing goes to the same one.
  const [sentAs, setSentAs] = useState<string | null>(null);
  // The set they are of, once more than one is posted, and those that are up for sure.
  const [setId, setSetId] = useState<string | null>(null);
  const [posted, setPosted] = useState(nobody);
  const [request, setRequest] = useState<{
    at: number;
    of: number;
    waits: boolean;
  } | null>(null);
  const [muted, setMuted] = useState(true);
  // The one whose video shows: until then its poster does.
  const [showing, setShowing] = useState<string | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const capture = useRef<HTMLInputElement>(null);
  // The latest choice being checked; a closed composer or a newer choice drops an older one.
  const takes = useRef(0);
  const held = useRef(new Set<PreparedRev>());

  const several = clips.length > 1;
  const clip = clips.at(Math.min(at, clips.length - 1));
  const change = (patch: Partial<Clip>) =>
    setClips((all) =>
      all.map((c) =>
        c.prepared === clip?.prepared ? { ...c, ...patch } : c
      )
    );

  // The files of a Rev taken away, and of all of them at the end, are given back.
  useEffect(() => {
    const now = new Set(clips.map((c) => c.prepared));
    for (const p of held.current) if (!now.has(p)) releasePrepared(p);
    held.current = now;
  }, [clips]);
  useEffect(
    () => () => {
      takes.current += 1;
      held.current.forEach(releasePrepared);
      held.current = new Set();
    },
    []
  );

  const take = async (
    chosen: { file: File; caption?: string }[],
    stopped: AutoStop | null = null,
    recorded = false
  ) => {
    if (!chosen.length) return;
    const run = ++takes.current;
    const room = REV_SET_MAX - clips.length;
    const bad: string[] = [];
    let first = true;
    setError(null);
    for (const [i, { file, caption = '' }] of chosen.slice(0, room).entries()) {
      setReading({ n: i + 1, of: Math.min(chosen.length, room) });
      try {
        const prepared = await prepareRevVideo(file);
        if (run !== takes.current) return releasePrepared(prepared);
        const next = {
          prepared,
          caption: caption.slice(0, 500),
          note: stopped ? autoStopNote(stopped) : null,
          recorded,
        };
        setClips((all) => [...all, next]);
        // The first of them shows; the others come beside it as they are ready.
        if (first) setAt(clips.length);
        first = false;
        setStep('edit');
      } catch (e) {
        if (run !== takes.current) return;
        bad.push(
          chosen.length > 1 ? `${file.name}: ${errorText(e)}` : errorText(e)
        );
      }
    }
    setReading(null);
    if (chosen.length > room)
      bad.push(
        t('At most {n} Revs can be posted together. The first ones were taken.', {
          n: REV_SET_MAX,
        })
      );
    if (bad.length) setError(bad.join('\n'));
    if (first) setStep(clips.length ? 'edit' : 'pick');
  };

  // The videos picked in the publish window before Rev was chosen there.
  useEffect(() => {
    if (!start) return;
    const timer = setTimeout(() => void take(start));
    return () => clearTimeout(timer);
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const record = () => {
    setError(null);
    if (recordsWithCameraApp()) capture.current?.click();
    else setStep('record');
  };

  const recordFailed = useMemo(
    () => (e: unknown) => {
      setStep('pick');
      const denied = (e as { name?: string })?.name === 'NotAllowedError';
      setError(
        denied
          ? t(
              'The camera is blocked here. Allow it, or record with another app and choose the video.'
            )
          : t('The camera could not start ({why}). Choose a video instead.', {
              why: errorText(e),
            })
      );
    },
    []
  );

  const post = async () => {
    if (!clips.length || reading) return;
    setError(null);
    setStep('posting');
    useQuickRev.setState({ posting: true });
    const set = setId ?? newRevSetId();
    setSetId(set);
    try {
      // The same prepared videos keep their identifiers: posting again finishes these Revs.
      const done = await publishRevs(clips, {
        as: sentAs ?? name ?? undefined,
        setId: set,
        done: posted,
        onDone: (ids) => {
          setSentAs(sentAs ?? name);
          setPosted((was) => new Set([...was, ...ids]));
        },
        onRequest: (n, of, waits) => setRequest({ at: n, of, waits }),
      });
      closeQuickRev();
      toast.success(
        several ? t('Your Revs are posted') : t('Your Rev is posted'),
        several
          ? t('They show in Torq and on Q-Tube for a week.')
          : t('It shows in Torq and on Q-Tube for a week.'),
        {
          label: t('Open in Torq'),
          onClick: () => openWebLink(revLink(done.name, done.identifiers[0])),
        }
      );
    } catch (e) {
      useQuickRev.setState({ posting: false });
      setStep('edit');
      const sent = Boolean((e as { revSent?: boolean })?.revSent);
      if (sent) setSentAs(sentAs ?? name);
      if (isHubDecline(e) && !sent) return;
      const why = errorText(e);
      const said = { why: why.replace(/[.。]$/, '') };
      setError(
        !sent
          ? why
          : several
            ? t(
                'Not all of your Revs are posted yet ({why}). Post again to finish them: nothing is posted twice.',
                said
              )
            : t(
                "Your Rev wasn't fully posted ({why}). Press Post Rev again to finish it: it goes to the same Rev, so nothing is posted twice.",
                said
              )
      );
    }
  };

  const caption = clip?.caption ?? '';
  const previewLayers = useMemo(() => {
    const l = captionLayer(caption, 'caption');
    return l ? [l] : [];
  }, [caption]);

  // A clip or words that are kept nowhere else are not dropped without asking.
  const holding = clips.length > 0;
  useEffect(() => useQuickRev.setState({ holding }), [holding]);
  const mayDrop = async (title: string, body: string, confirmLabel: string) =>
    (
      await confirmDialog({
        title,
        body,
        confirmLabel,
        tone: 'danger',
      })
    ).ok;
  const unfinished = t(
    'Part of it is already published. Without posting it again, it stays unfinished.'
  );
  const close = async () => {
    if (step === 'posting') return;
    if (
      holding &&
      !(await mayDrop(
        several ? t('Discard these Revs?') : t('Discard this Rev?'),
        sentAs
          ? unfinished
          : several
            ? t('The videos and their captions are not kept.')
            : t('The video and its caption are not kept.'),
        t('Discard')
      ))
    )
      return;
    closeQuickRev();
  };
  const changeVideo = async () => {
    if (
      (sentAs || clip?.recorded) &&
      !(await mayDrop(
        t('Choose another video?'),
        sentAs ? unfinished : t('The clip you recorded is not kept.'),
        tc('video', 'Choose another')
      ))
    )
      return;
    takes.current += 1;
    setReading(null);
    setClips([]);
    setSentAs(null);
    setSetId(null);
    setPosted(nobody);
    setError(null);
    setStep('pick');
  };
  const remove = async () => {
    if (
      clip?.recorded &&
      !(await mayDrop(
        t('Remove this Rev?'),
        t('The clip you recorded is not kept.'),
        t('Remove')
      ))
    )
      return;
    setClips((all) => all.filter((c) => c.prepared !== clip?.prepared));
    setAt((n) => Math.max(0, Math.min(n, clips.length - 2)));
  };
  const move = (by: number) => {
    setClips((all) => movedBy(all, at, by));
    setAt(at + by);
  };

  const inputs = (
    <>
      <input
        ref={pick}
        type="file"
        accept={REV_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          void take(Array.from(e.target.files ?? [], (file) => ({ file })));
          e.target.value = '';
        }}
      />
      <input
        ref={capture}
        type="file"
        accept="video/*"
        capture="user"
        hidden
        onChange={(e) => {
          void take(Array.from(e.target.files ?? [], (file) => ({ file })));
          e.target.value = '';
        }}
      />
    </>
  );

  if (!name) {
    return (
      <Modal
        open
        onClose={() => void close()}
        title={t('Quick Rev')}
        icon={<Clapperboard />}
        footer={
          !session && (
            <Button
              variant="primary"
              icon={<LogIn />}
              onClick={() => void signIn()}
            >
              {t('Sign in')}
            </Button>
          )
        }
      >
        <p className="muted">
          {session
            ? noNameText(
                t(
                  'Posting a Rev needs a Qortal name. Register one in {host}, then come back.',
                  { host: HOST }
                )
              )
            : t('Sign in to post a Rev.')}
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      open
      wide={step === 'edit' || step === 'posting'}
      onClose={() => void close()}
      closeOnBackdrop={step === 'pick'}
      title={t('Quick Rev')}
      icon={<Clapperboard />}
      footer={
        step === 'pick' || step === 'record' ? (
          <Button
            variant="ghost"
            onClick={() => {
              if (step !== 'record') return void close();
              // Back from the camera drops the clip, even one being checked.
              takes.current += 1;
              setReading(null);
              setStep('pick');
            }}
          >
            {t(step === 'record' ? 'Back' : 'Cancel')}
          </Button>
        ) : (
          <>
            {!several && (
              <Button
                variant="ghost"
                icon={<RefreshCw />}
                disabled={step === 'posting'}
                onClick={() => void changeVideo()}
              >
                {t('Change video')}
              </Button>
            )}
            <Button
              variant="primary"
              loading={step === 'posting'}
              disabled={Boolean(reading)}
              onClick={() => void post()}
            >
              {step === 'posting'
                ? t('Posting…')
                : several
                  ? tn(clips.length - posted.size, 'Post {n} Rev', 'Post {n} Revs')
                  : t('Post Rev')}
            </Button>
          </>
        )
      }
    >
      {inputs}
      {step === 'pick' && (
        <div className="qrev-pick">
          <p className="muted">
            {t(
              "Short vertical videos, up to 3 minutes each. They show in Torq's Revs and at the top of Q-Tube's home for a week."
            )}
          </p>
          <div className="qrev-choices">
            <button
              type="button"
              className="qrev-choice"
              disabled={Boolean(reading)}
              onClick={() => pick.current?.click()}
            >
              <FileVideo />
              <b>{t('Choose videos')}</b>
              <span>
                {t('Up to {n} at once: MP4 or WebM, up to 3 min and 100 MB each', {
                  n: REV_SET_MAX,
                })}
              </span>
            </button>
            <button
              type="button"
              className="qrev-choice"
              disabled={Boolean(reading)}
              onClick={record}
            >
              <Video />
              <b>{tc('verb', 'Record')}</b>
              <span>
                {t(
                  recordsWithCameraApp()
                    ? 'With your camera app, up to 100 MB (about 1 min in Full HD)'
                    : 'With your camera, up to 3 min'
                )}
              </span>
            </button>
          </div>
          {reading && <Checking />}
        </div>
      )}
      {step === 'record' && (
        <Recorder
          busy={Boolean(reading)}
          onDone={(file, stopped) => void take([{ file }], stopped, true)}
          onFail={recordFailed}
        />
      )}
      {(step === 'edit' || step === 'posting') && clip && (
        <div className="qrev-edit">
          <div className="qrev-preview">
            <RevStage
              key={clip.prepared.identifier}
              media={clip.prepared}
              frame={clip.prepared.frame}
              layers={previewLayers}
              posterSrc={clip.prepared.posterUrl}
              videoSrc={clip.prepared.videoUrl}
              showing={showing === clip.prepared.identifier}
              videoProps={{
                autoPlay: true,
                loop: true,
                muted,
                onPlaying: () => setShowing(clip.prepared.identifier),
              }}
            >
              <button
                type="button"
                className="rev-round qrev-sound"
                aria-label={tc('action', muted ? 'Sound on' : 'Sound off')}
                onClick={() => setMuted((m) => !m)}
              >
                {muted ? <VolumeX /> : <Volume2 />}
              </button>
            </RevStage>
          </div>
          <div className="qrev-side">
            <RevStrip
              clips={clips}
              at={clips.indexOf(clip)}
              posted={posted}
              reading={Boolean(reading)}
              // Once some of them are out, their number and order are too.
              fixed={step === 'posting' || Boolean(sentAs)}
              onShow={setAt}
              onAdd={() => pick.current?.click()}
              onMove={move}
              onRemove={() => void remove()}
            />
            <div className="field">
              <label htmlFor="qrev-caption">{t('Caption (optional)')}</label>
              <MentionBox
                key={clip.prepared.identifier}
                id="qrev-caption"
                className="input"
                peopleOnly
                rows={3}
                maxLength={500}
                value={caption}
                disabled={
                  step === 'posting' || posted.has(clip.prepared.identifier)
                }
                placeholder={t('Say something about it')}
                onText={(text) => change({ caption: text })}
              />
              <div className="hint">
                {t('Shown over the video. @names and #tags work as in Torq.')}
              </div>
            </div>
            <div className="qrev-facts">
              <span>{clock(clip.prepared.durationMs)}</span>
              <span>{bytes(clip.prepared.file.size)}</span>
              <span>
                {clip.prepared.width}×{clip.prepared.height}
              </span>
            </div>
            {clip.note && <Banner tone="info">{clip.note}</Banner>}
            <div className="qrev-as">
              <span>{t('Post as')}</span>
              <NameSwitch
                value={sentAs ?? name ?? ''}
                names={session?.names ?? []}
                primary={session?.primaryName ?? null}
                recent={recentNames}
                heading={t('Post as')}
                disabled={step === 'posting' || Boolean(sentAs)}
                onChange={pickName}
              />
            </div>
            <p className="faint qrev-note">
              {t(
                'Revs are public. After a week they leave the Revs rows; Torq keeps them on your profile.'
              )}
            </p>
            {step === 'posting' && (
              <Banner tone="info">
                {request?.waits
                  ? t(
                      'Waiting for the network to confirm earlier transactions — about a minute…'
                    )
                  : request && request.of > 1
                    ? t(
                        'Approve part {part} of {parts} in {host}. Large videos take a moment to send.',
                        { part: request.at + 1, parts: request.of, host: HOST }
                      )
                    : several
                      ? t(
                          'Approve the Revs in {host}. Large videos take a moment to send.',
                          { host: HOST }
                        )
                      : t(
                          'Approve the Rev in {host}. Large videos take a moment to send.',
                          { host: HOST }
                        )}
              </Banner>
            )}
          </div>
        </div>
      )}
      {error && (
        <Banner tone="danger">
          <span className="qrev-errors">{error}</span>
        </Banner>
      )}
    </Modal>
  );
}

/** The Revs to post, in the order they play: one shows, with its caption beside it. */
function RevStrip({
  clips,
  at,
  posted,
  reading,
  fixed,
  onShow,
  onAdd,
  onMove,
  onRemove,
}: {
  clips: Clip[];
  at: number;
  posted: ReadonlySet<string>;
  /** More are being checked. */
  reading: boolean;
  /** None can be added, moved or taken away. */
  fixed: boolean;
  onShow: (at: number) => void;
  onAdd: () => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const n = clips.length;
  return (
    <div className="qrev-set">
      <div
        className="qrev-strip"
        role="group"
        aria-label={t('Revs, in the order they play')}
      >
        {clips.map(({ prepared: p }, i) => (
          <button
            key={p.identifier}
            type="button"
            className="qrev-thumb"
            aria-pressed={i === at}
            aria-label={t('Rev {n} of {total}', { n: i + 1, total: n })}
            onClick={() => onShow(i)}
          >
            <img src={p.posterUrl} alt="" />
            <span>
              {posted.has(p.identifier) ? <Check aria-hidden="true" /> : i + 1}
            </span>
          </button>
        ))}
        {reading && (
          <span
            className="qrev-thumb wait"
            role="status"
            aria-label={t('Checking the video…')}
          >
            <Spinner />
          </span>
        )}
        {!fixed && !reading && n < REV_SET_MAX && (
          <button
            type="button"
            className="qrev-thumb add"
            aria-label={t('Add more videos')}
            data-tip={t('Add more videos')}
            onClick={onAdd}
          >
            <Plus aria-hidden="true" />
          </button>
        )}
      </div>
      {n > 1 && (
        <div className="qrev-set-tools">
          <span>{t('Rev {n} of {total}', { n: at + 1, total: n })}</span>
          {!fixed && (
            <>
              <IconButton
                size="sm"
                label={t('Play it earlier')}
                disabled={at === 0}
                onClick={() => onMove(-1)}
              >
                <ArrowLeft />
              </IconButton>
              <IconButton
                size="sm"
                label={t('Play it later')}
                disabled={at === n - 1}
                onClick={() => onMove(1)}
              >
                <ArrowRight />
              </IconButton>
              <IconButton size="sm" label={t('Remove')} onClick={onRemove}>
                <Trash2 />
              </IconButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}
