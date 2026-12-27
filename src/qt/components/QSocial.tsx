import clsx from 'clsx';
import { Clock, Heart, Image as ImageIcon, MessageSquare, PenLine, Reply, RotateCcw, Send, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommentThread, LikeType, QComment, SuperLike, VideoRefInput } from '../lib/types';
import { COMMENT_TEXT_MAX, fitsOnChain, unsentDraft, type CommentDraft } from '../lib/comments';
import { voteState } from '../lib/commentVotes';
import { rowKey, superLikeHost, withoutHiddenNames, withSuperLikes, type SuperLikeRow } from '../lib/commentTree.ts';
import { resourceUrl } from '../lib/core';
import { compact, duration, num, qort, timeAgo } from '../lib/format';
import { scrollMotion } from '../lib/motion';
import { useHiddenKeys } from '../lib/hidden';
import { isHiddenName } from '../lib/hiddenNames.ts';
import { locale, msg, t, tc, tn, tr } from '../lib/i18n.ts';
import { useHold, useLikersCard } from '../lib/likers';
import { useMasonry } from '../lib/useMasonry';
import { activeTime } from '../lib/playerBus';
import { deleteCommentFlow, discardComment, qk, sendComment, useActiveName, useBalance, useComments, useCommentText, useCommentVotes, useLike, useLikes, useReadVotes, useRecentNames, useSession, useSetActiveName, useSuperlikes, superlikesComing, useVideo, useVideoVoters, useVoteOnParent } from '../lib/queries';
import { cameBack, channelPath, Link, useRoute } from '../lib/router';
import { videoKey } from '../lib/recommend';
import { commentTarget, type SourceTarget } from '../lib/sources/links';
import { writtenText } from '../lib/sources/words';
import { isMine, nameData, noNameText, sendSuperlike, signIn, SUPERLIKE_MESSAGE_MAX } from '../lib/service';
import { confirmDialog, errorText, isHubDecline, LS, toast } from '../lib/store';
import { isScreenCategory } from '../lib/subscreen';
import { videoThread } from '../lib/threads';
import { threadKey } from '../lib/tqc1.ts';
import { byScore, scoresOf } from '../lib/voteFormat.ts';
import { LikersCard, LikersSheet } from './Likers';
import { NameSwitch } from './NameSwitch';
import { MentionBox } from './MentionBox';
import { RichText } from './RichText';
import { SourceLink } from './SourceLink';
import { T } from './T';
import { Avatar, Banner, Button, Modal, Skeleton, Spinner } from './ui';
import '../styles/names.css';
import '../styles/comments.css';
import '../styles/composer-superlike.css';

/** The compact "as Name ▾" switch, bound to the account's active name (changing it changes the active name). */
function ActiveNameSwitch({ prefix, heading }: { prefix: string; heading: string }) {
  const session = useSession();
  const active = useActiveName();
  const recent = useRecentNames();
  const setActive = useSetActiveName();
  if (!session || !active) return null;
  return <NameSwitch variant="compact" prefix={prefix} heading={heading} value={active} names={session.names} primary={session.primaryName} recent={recent} onChange={setActive} />;
}

// ---------------------------------------------------------------- likes

/** What a Like or Dislike button says, with its count when there is one to say. */
const voteLabel = (vote: 'LIKE' | 'DISLIKE', count: number | null) => {
  if (count === null) return tc('verb', vote === 'LIKE' ? 'Like' : 'Dislike');
  return tc('verb', vote === 'LIKE' ? 'Like ({count})' : 'Dislike ({count})', { count: num(count) });
};

export function LikeBar({ v }: { v: VideoRefInput }) {
  const { data, isLoading } = useLikes(v);
  const like = useLike(v);
  const session = useSession();
  const active = useActiveName();
  const mine = data?.mine ?? 'NEUTRAL';
  // Any of your names makes it your own. One liked earlier under another name can still be taken back.
  const own = isMine(v.name) && mine === 'NEUTRAL';
  const why = !session ? t('Sign in to like') : !active ? noNameText(t('You need a Qortal name to like')) : own ? t('You cannot like your own video') : null;
  const tip = why ?? (!data ? (isLoading ? t('Loading…') : t('The likes did not load')) : t('Saved on QDN under your name (small publish fee)'));
  // Signed out or without a name a press still answers, so the buttons do not look off.
  const off = own || Boolean(session && active && (!data || like.isPending));
  const press = (vote: 'LIKE' | 'DISLIKE') => {
    if (!session) void signIn();
    else if (why || (mine !== vote && isMine(v.name))) toast.info(why ?? t('You cannot like your own video'));
    else if (!off) like.mutate(mine === vote ? 'NEUTRAL' : vote);
  };
  // Who liked it: beside the button with a mouse or the keyboard (the hint is its last line then),
  // as a sheet when a finger is held on it.
  const card = useLikersCard(data ? data.likes > 0 : isLoading);
  const [sheet, setSheet] = useState(false);
  const hold = useHold(Boolean(data?.likes), () => {
    card.press();
    setSheet(true);
  });
  return (
    <div className={clsx('like-pill', isLoading && 'loading')}>
      <button
        {...card.anchorProps}
        {...hold}
        className={clsx(mine === 'LIKE' && 'on')}
        onClick={() => {
          card.press();
          press('LIKE');
        }}
        aria-disabled={off || undefined}
        data-tip={card.open || card.on ? undefined : tip}
        aria-pressed={mine === 'LIKE'}
        aria-label={voteLabel('LIKE', data ? data.likes : null)}
      >
        <ThumbsUp className={clsx(mine === 'LIKE' && 'pop')} />
        <span className="tabular">{data ? compact(data.likes) || '0' : '–'}</span>
      </button>
      <i />
      <button className={clsx(mine === 'DISLIKE' && 'on')} onClick={() => press('DISLIKE')} aria-disabled={off || undefined} data-tip={tip} aria-pressed={mine === 'DISLIKE'} aria-label={voteLabel('DISLIKE', data?.dislikes || null)}>
        <ThumbsDown className={clsx(mine === 'DISLIKE' && 'pop')} />
        {data && data.dislikes > 0 && <span className="tabular">{compact(data.dislikes)}</span>}
      </button>
      <LikersCard card={card} likers={data?.likers} note={tip} />
      {sheet && (
        <LikersSheet
          likers={data?.likers ?? []}
          onClose={() => {
            // The focus comes back to the button: that does not open the card.
            card.press();
            setSheet(false);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Super Likes

const PRESETS = [1, 5, 10, 25];
const DEFAULT_AMOUNT = 5;
/** The payment's fee and the message's publish fee, 0.01 QORT each. */
const SUPERLIKE_FEES = 0.02;
/** An amount as it is paid, with all its decimals. */
const exact = (amount: number) => amount.toLocaleString(locale(), { maximumFractionDigits: 8, useGrouping: false });

/** A Super Like that was paid but whose message is not published. */
interface Unpublished {
  paid: string;
  amount: number;
  message: string;
}

/** A Super Like on its way. `by`: the comment box or window that sends it. */
interface Sending {
  by: string;
  amount: number;
  message: string;
}

/**
 * Super Likes in progress, shared by the Super Like window and the comment box, by account and
 * video, until Q-Tube is reloaded.
 */
const useSuperlikeFlow = create<{
  /** Paid but not published: sending again publishes the same payment instead of paying again. */
  unpublished: Record<string, Unpublished>;
  /** Being paid or published right now: a second tap, here or in the window, does nothing. */
  sending: Record<string, Sending>;
  /** The last one that went through. */
  sent: { key: string; by: string; video: string; signature: string; comment: string; show: boolean } | null;
}>(() => ({ unpublished: {}, sending: {}, sent: null }));

/**
 * Sends a Super Like for `v`, or only publishes its message when it is already paid.
 * A title page goes from one episode to the next with the same box, also while one is on its way:
 * everything that follows a payment belongs to the video it was sent for, not to the one shown then.
 */
function useSuperlikeSender(v: VideoRefInput | null) {
  const qc = useQueryClient();
  const session = useSession();
  const from = useActiveName();
  const id = useId();
  const key = v ? `${session?.address ?? ''}|${videoKey(v)}` : '';
  const left = useSuperlikeFlow((s) => s.unpublished[key]) ?? null;
  const sending = useSuperlikeFlow((s) => s.sending[key]) ?? null;
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const error = problem?.key === key ? problem.text : null;
  const setError = (text: string | null) => setProblem(text ? { key, text } : null);
  /** What is on screen now; empty once the page was left. */
  const shownKey = useRef('');
  useEffect(() => {
    shownKey.current = key;
    return () => {
      shownKey.current = '';
    };
  }, [key]);

  /**
   * `paid`: the payment whose message the button offered to publish; it never becomes a new payment.
   * `show`: then scroll to it in the Super Likes block. Resolves true once it is published.
   */
  const submit = async (x: { amount: number; message: string; paid?: string; show?: boolean }): Promise<boolean> => {
    // Read from the store, not from what is drawn: a second tap can come before the next draw.
    const flow = useSuperlikeFlow.getState();
    if (!v || flow.sending[key]) return false;
    const pending = flow.unpublished[key];
    if (x.paid && x.paid !== pending?.paid) return false;
    const { amount, message } = pending ?? x;
    /** It is over: what is left to publish now, and the one that went through. */
    const done = (u: Unpublished | null, sent?: SuperLike) =>
      useSuperlikeFlow.setState((s) => {
        const unpublished = { ...s.unpublished };
        const sending = { ...s.sending };
        delete sending[key];
        if (u) unpublished[key] = u;
        else delete unpublished[key];
        return { unpublished, sending, ...(sent && { sent: { key, by: id, video: videoKey(v), signature: sent.signature, comment: sent.comment, show: Boolean(x.show) } }) };
      });
    useSuperlikeFlow.setState({ sending: { ...flow.sending, [key]: { by: id, amount, message } } });
    setError(null);
    let s: SuperLike;
    try {
      s = await sendSuperlike({ ...v, amount, comment: message, paid: pending?.paid, as: from });
    } catch (e) {
      const paid = (e as { paid?: string } | null)?.paid;
      // Paid, message not published: the next try (also after closing and opening again) only publishes it.
      done(paid ? { paid, amount, message } : (pending ?? null));
      if (!isHubDecline(e)) setError(errorText(e));
      // Another video or page is on screen meanwhile, so nothing there says it.
      if (shownKey.current !== key && (paid || !isHubDecline(e)))
        toast.error(paid ? t('Your Super Like for {name} is paid but not published', { name: v.name }) : t('Your Super Like for {name} was not sent', { name: v.name }), paid ? t('Open that video again within 3 minutes of the payment and publish it: you will not pay again.') : errorText(e));
      return false;
    }
    // From here on it is paid and published, whatever happens on the page.
    done(null, s);
    qc.setQueryData<SuperLike[]>(qk.superlikes(v.name, v.metadataId), (old) => [s, ...(old || [])]);
    void qc.invalidateQueries({ queryKey: ['balance'] });
    toast.success(t('Super Like sent to {name}', { name: v.name }), `${exact(s.amount)} QORT${s.comment ? ` · “${s.comment.slice(0, 60)}”` : ''}`);
    return true;
  };
  // `busy`: sent from right here; `sending`: from anywhere (the window or the comment box).
  return { id, key, left, sending, busy: sending?.by === id, error, setError, submit };
}

/** The button that pays cannot hold the focus while it waits: it gets it back when that ends without success. */
function useFocusBack(busy: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !busy && document.activeElement === document.body) button.current?.focus({ preventScroll: true });
    was.current = busy;
  }, [busy]);
  return button;
}

/** The amount and what it costs: can it be sent? Once paid, the balance no longer matters. */
function superlikeCheck(amount: number, balance: number | null, paid: boolean) {
  const cost = amount + SUPERLIKE_FEES;
  const enough = paid || balance == null || balance >= cost;
  return { cost, enough, valid: amount >= 1 && enough };
}

/** Digits with one point or comma (a number field drops the comma in an English browser: 2,5 became 25). */
const cleanAmount = (typed: string) => {
  const text = typed.replace(/[^\d.,]/g, '');
  const at = text.search(/[.,]/);
  return at < 0 ? text : text.slice(0, at + 1) + text.slice(at + 1).replace(/[.,]/g, '');
};
/** Eight decimals, as sent: the button names exactly what will be paid. */
const readAmount = (text: string) => Math.round((Number(text.replace(',', '.')) || 0) * 1e8) / 1e8;

/** The presets and a field for any other amount (the Super Like window and the comment box). */
function SuperlikeAmount({ amount, onChange, disabled, compact: small }: { amount: number; onChange: (amount: number) => void; disabled?: boolean; compact?: boolean }) {
  /** What is typed in the amount field while it is being edited (it may be empty for a moment). */
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className={clsx('superlike-amounts', small && 'compact')} role="radiogroup" aria-label={t('Amount')}>
      {PRESETS.map((a) => (
        <button
          key={a}
          type="button"
          role="radio"
          aria-checked={amount === a}
          aria-label={`${a} QORT`}
          disabled={disabled}
          onClick={() => {
            onChange(a);
            setDraft(null);
          }}
        >
          {a} <small>QORT</small>
        </button>
      ))}
      <label className="superlike-custom">
        <span className="superlike-custom-label">{t('Amount')}</span>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={16}
          enterKeyHint="done"
          value={draft ?? String(amount)}
          disabled={disabled}
          onChange={(e) => {
            const text = cleanAmount(e.target.value);
            setDraft(text);
            onChange(readAmount(text));
          }}
          onBlur={() => setDraft(null)}
          aria-label={t('Amount in QORT')}
        />
        <small>QORT</small>
      </label>
    </div>
  );
}

/** "Total about 5.02 QORT with fees · balance 12.50 QORT". */
function SuperlikeCost({ amount, cost, balance, paid }: { amount: number; cost: number; balance: number | null; paid: boolean }) {
  return (
    <span>
      {paid ? t('Paid {amount} QORT', { amount: exact(amount) }) : t('Total about {amount} with fees', { amount: qort(cost, 2) })} · <span className="superlike-balance">{t('balance {amount}', { amount: qort(balance) })}</span>
    </span>
  );
}

/** Super Likes whose message came later than that after the payment are not shown, here or in older Q-Tubes. */
const PUBLISH_SOON = msg('Publish it within 3 minutes of the payment: later ones are not shown.');

/** What stands in the way of a Super Like, or what is left to do (read out by screen readers when it comes up). */
function SuperlikeNotes({ v, amount, enough, left, error }: { v: VideoRefInput; amount: number; enough: boolean; left: Unpublished | null; error: string | null }) {
  return (
    <div className="superlike-notes" role="status">
      {!enough && <Banner tone="warning">{t('Your balance is too low for this Super Like.')}</Banner>}
      {amount < 1 && <Banner tone="info">{t('A Super Like is at least {n} QORT.', { n: 1 })}</Banner>}
      {left && !error && (
        <Banner tone="info">
          {t('Your {amount} QORT already reached {name}. Only the Super Like message is left to publish: you will not pay again.', { amount: exact(left.amount), name: v.name })} {tr(PUBLISH_SOON)}
        </Banner>
      )}
      {error && (
        <Banner tone="danger">
          {error}
          {left && <div>{tr(PUBLISH_SOON)}</div>}
        </Banner>
      )}
    </div>
  );
}

const superlikeLabel = (amount: number, left: Unpublished | null, error: string | null) => (left ? (error ? t('Publish the message again') : t('Publish the message')) : t('Send {amount} QORT', { amount: exact(amount) }));

/** `v` when you can Super Like it: signed in with a name, not your own video, and the creator's name has an owner to pay. */
function useSuperlikeTarget(v: VideoRefInput | null): VideoRefInput | null {
  const session = useSession();
  const active = useActiveName();
  const mine = Boolean(v && session?.names.some((n) => n.toLowerCase() === v.name.toLowerCase()));
  const ask = Boolean(v && active && !mine);
  const { data: owner } = useQuery({
    queryKey: ['name-owner', v?.name.toLowerCase() ?? ''],
    queryFn: async () => (await nameData(v!.name))?.owner ?? null,
    enabled: ask,
    staleTime: Infinity,
  });
  return ask && owner && owner !== session?.address ? v : null;
}

/** Asks before closing while a paid Super Like is not published. */
async function leaveUnpublished(v: VideoRefInput, left: Unpublished): Promise<boolean> {
  const r = await confirmDialog({
    title: t('Close without publishing?'),
    body: t(
      "Your {amount} QORT already reached {name}, but the Super Like and your message are not published yet. You can still publish them from this video's comment box without paying again, until you leave Q-Tube. Do it within 3 minutes of the payment: later ones are not shown.",
      { amount: exact(left.amount), name: v.name },
    ),
    confirmLabel: t('Close'),
  });
  return r.ok;
}

/** Shown only once the viewer has liked the video: a like is the natural
 *  moment to offer a tip, and the action row stays short until then. */
export function SuperLikeButton({ v, disabled, extra }: { v: VideoRefInput; disabled?: boolean; extra?: { items: SupportItem[]; loading?: boolean } }) {
  const [open, setOpen] = useState(false);
  const { data } = useLikes(v);
  // Who Super Liked it, beside the button: the ones the block below the video loads (SuperLikes),
  // without channels you hid, as there.
  const { data: sent = [], isLoading } = useSuperlikes(v, false);
  const hide = useHiddenKeys();
  const all = [...sent, ...(extra?.items ?? [])].filter((g) => !isHiddenName(hide, g.name));
  const gifts = all.length || !(isLoading || extra?.loading) ? all : null;
  const card = useLikersCard(!gifts || gifts.length > 0);
  const tip = t('Send QORT to the creator with a message');
  if (disabled || (data?.mine !== 'LIKE' && !open)) return null;
  return (
    <>
      <Button
        {...card.anchorProps}
        size="sm"
        className="superlike-btn appear"
        icon={<Heart />}
        onClick={() => {
          card.press();
          setOpen(true);
        }}
        data-tip={card.on ? undefined : tip}
      >
        {t('Super Like')}
      </Button>
      <LikersCard card={card} gifts={gifts} icon={<Heart className="likers-heart" />} note={tip} />
      {open && (
        <SuperLikeModal
          v={v}
          onClose={() => {
            // The focus comes back to the button: that does not open the card.
            card.press();
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function SuperLikeModal({ v: opened, onClose }: { v: VideoRefInput; onClose: () => void }) {
  // For the video it was opened on, also when the page behind it goes to the next one.
  const [v] = useState(opened);
  const session = useSession();
  const { left, sending, busy, error, submit } = useSuperlikeSender(v);
  const payButton = useFocusBack(busy);
  const [typed, setAmount] = useState(DEFAULT_AMOUNT);
  const [typedMessage, setMessage] = useState('');
  const going = left ?? sending;
  const amount = going?.amount ?? typed;
  const message = going?.message ?? typedMessage;
  const { data: balance = null } = useBalance(true);
  const { cost, enough, valid } = superlikeCheck(amount, balance, Boolean(left));

  const send = async () => {
    if (await submit({ amount, message, paid: left?.paid })) onClose();
  };

  const close = async () => {
    if (busy) return;
    if (left && !(await leaveUnpublished(v, left))) return;
    onClose();
  };

  return (
    <Modal
      open
      onClose={() => void close()}
      dirty={Boolean(left)}
      title={tc('verb', 'Super Like {name}', { name: v.name })}
      icon={<Sparkles />}
      footer={
        <>
          <Button variant="ghost" onClick={() => void close()} disabled={busy}>
            {t('Cancel')}
          </Button>
          <Button ref={payButton} variant="brand" icon={<Heart />} loading={Boolean(sending)} disabled={!valid} onClick={() => void send()}>
            {superlikeLabel(amount, left, error)}
          </Button>
        </>
      }
    >
      <div className="col gap-14">
        <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
          {t('Your QORT go straight to the creator. The Super Like and your message show above the comments for everyone, everywhere on Q-Tube.')}
        </p>
        {!left && (session?.names.length ?? 0) > 1 && (
          <div className="superlike-from">
            <ActiveNameSwitch prefix="From" heading={tc('above a list of names', 'Super Like as')} />
          </div>
        )}
        <SuperlikeAmount amount={amount} onChange={setAmount} disabled={Boolean(going)} />
        <div className="field">
          <label>{t('Message (optional)')}</label>
          <MentionBox rows={3} maxLength={SUPERLIKE_MESSAGE_MAX} value={message} disabled={Boolean(going)} placeholder={t('Thank you for this video!')} onText={setMessage} />
          <div className="hint row" style={{ justifyContent: 'space-between' }}>
            <SuperlikeCost amount={amount} cost={cost} balance={balance} paid={Boolean(left)} />
            <span className="tabular">
              {message.length}/{SUPERLIKE_MESSAGE_MAX}
            </span>
          </div>
        </div>
        <SuperlikeNotes v={v} amount={amount} enough={enough} left={left} error={error} />
      </div>
    </Modal>
  );
}

/** One item of "Super Likes & tips": a Q-Tube Super Like or a Subscreen tip (each stays in its own app's format). */
export interface SupportItem {
  kind: 'superlike' | 'tip';
  name: string;
  amount: number;
  comment: string;
  created: number;
  signature: string;
  /** Where a tip's title opens in the app it was sent in. */
  from?: SourceTarget | null;
  /** The Super Like on QDN: what an answer to it answers. */
  row?: SuperLikeRow;
  /** From a channel you hid: shown only for the answers under it, without its name, amount or message. */
  muted?: boolean;
}

const FRESH_MS = 3000;

/** `thread`, or the one of the video's own comments; null until that is known, and while `on` is false. */
function useVideoThread(owner: string, metadataId: string, thread?: CommentThread | null, on = true): CommentThread | null {
  const video = useVideo(owner, metadataId, on && !thread);
  return useMemo<CommentThread | null>(() => {
    if (!on || thread) return (on && thread) || null;
    if (video.data) return videoThread({ name: video.data.rowName, metadataId: video.data.metadataId, commentsId: video.data.commentsId, created: video.data.created, screen: isScreenCategory(video.data.category) });
    return video.isError ? videoThread({ name: owner, metadataId }) : null;
  }, [on, thread, video.data, video.isError, owner, metadataId]);
}

const ANSWERS_AT_FIRST = 3;
/** Super Likes under a video before "Show more" (and how many more each press shows). */
const SUPERLIKES_AT_ONCE = 100;

// ---------------------------------------------------------------- the comment a notification opens at

/** How long it stays marked. */
const FOCUS_MS = 4000;
/** `?c=`: the comment or Super Like to open the page at. Read once per list, not per comment. */
const CommentFocus = createContext<string | null>(null);
const useFocusParam = (): string | null => useRoute().query.get('c');

/**
 * Once `on`: into view (once) and marked for a moment. Says whether it is marked. Not on a page
 * that Back opened again (the `?c=` stays in its address): it opens where it was left.
 */
function useFocused(on: boolean, ref: React.RefObject<HTMLElement | null>): boolean {
  const [over, setOver] = useState(cameBack);
  useEffect(() => {
    if (!on || over) return;
    const calm = document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    // What loads above it (the player, the description, Super Likes, a title page's rows) can push it
    // away: back to the middle when that has settled, unless the person has started to scroll.
    const again = [800, 1800, 3000].map((ms) =>
      window.setTimeout(() => {
        const r = ref.current?.getBoundingClientRect();
        if (r && (r.top < 56 || r.top > innerHeight * 0.6)) ref.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
      }, ms),
    );
    const moves = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
    const stop = () => {
      again.forEach(clearTimeout);
      for (const e of moves) window.removeEventListener(e, stop);
    };
    for (const e of moves) window.addEventListener(e, stop, { passive: true });
    const t = window.setTimeout(() => setOver(true), FOCUS_MS);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [on, over, ref]);
  return on && !over;
}

/** The Reply button of a Super Like, and the answers to it. They are in the video's own thread. */
function SuperLikeAnswers({ to, thread, answers = [], locked }: { to: SuperLikeRow; thread: CommentThread; answers?: QComment[]; locked: boolean }) {
  const [replying, setReplying] = useState(false);
  const [all, setAll] = useState(false);
  const focus = useFocusParam();
  const { name, identifier, created } = to;
  const host = useMemo(() => superLikeHost({ name, identifier, created }), [name, identifier, created]);
  const shown = all || answers.slice(ANSWERS_AT_FIRST).some((a) => a.identifier === focus) ? answers : answers.slice(0, ANSWERS_AT_FIRST);
  if (locked && !answers.length) return null;
  return (
    <>
      {!locked && (
        <div className="comment-actions superlike-reply">
          <button onClick={() => setReplying((r) => !r)} aria-expanded={replying} aria-label={t('Reply to {name}’s Super Like', { name })}>
            <Reply /> {tc('verb', 'Reply')}
          </button>
        </div>
      )}
      {(replying || shown.length > 0) && (
        <div className="superlike-answers">
          {replying && (
            <Composer
              thread={thread}
              replyTo={host}
              autoFocus
              compact
              onDone={() => {
                setReplying(false);
                setAll(true);
              }}
            />
          )}
          {shown.length > 0 && (
            <div className="replies">
              <CommentFocus.Provider value={focus}>
                {shown.map((c) => (
                  <CommentItem key={`${c.name}/${c.identifier}`} c={c} thread={thread} locked={locked} depth={1} />
                ))}
              </CommentFocus.Provider>
            </div>
          )}
          {answers.length > shown.length && (
            <Button size="sm" variant="ghost" onClick={() => setAll(true)}>
              {tn(answers.length - shown.length, 'Show {n} more reply', 'Show {n} more replies')}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Super Likes for a video, merged with `extra` items (Subscreen tips for the same title) when given.
 * With `talk` they can be answered and show their answers; `thread` is the one the page shows.
 */
export function SuperLikes({ v, extra, talk, thread }: { v: VideoRefInput; extra?: { items: SupportItem[]; loading?: boolean }; talk?: boolean; thread?: CommentThread | null }) {
  const { data, isLoading } = useSuperlikes(v);
  const answerable = Boolean(talk && data?.length);
  // A series' page shows the series' comments, but a Super Like is for one video: its answers are in that video's.
  const ownThread = useVideoThread(v.name, v.metadataId, thread?.primary === v.metadataId ? thread : null, answerable);
  const { data: tree, dataUpdatedAt } = useComments(ownThread);
  // Channels you hid: their Super Likes, tips and answers are left out.
  const hide = useHiddenKeys();
  const answers = useMemo(() => {
    if (!tree || !data) return null;
    const all = withSuperLikes(tree, data).answers;
    if (!hide.size) return all;
    const kept = new Map<string, QComment[]>();
    for (const [k, list] of all) {
      const shown = withoutHiddenNames(list, (n) => isHiddenName(hide, n)).items;
      if (shown.length) kept.set(k, shown);
    }
    return kept;
  }, [tree, data, hide]);
  const answered = useMemo(() => [...(answers?.values() ?? [])].flat(), [answers]);
  useReadVotes(ownThread, answered, ANSWERS_AT_FIRST, dataUpdatedAt);
  // All of them, open; only past a hundred the rest wait for "Show more", a hundred at a time.
  const [limit, setLimit] = useState(SUPERLIKES_AT_ONCE);
  const list = useMasonry<HTMLDivElement>();
  // One just sent from the comment box is scrolled to and marked for a moment.
  const [fresh, setFresh] = useState<string | null>(null);
  const freshRef = useRef<HTMLDivElement>(null);
  const video = videoKey(v);
  useEffect(() => {
    let timer = 0;
    const off = useSuperlikeFlow.subscribe((s, was) => {
      if (s.sent === was.sent || !s.sent?.show || s.sent.video !== video) return;
      setFresh(s.sent.signature);
      clearTimeout(timer);
      timer = window.setTimeout(() => setFresh(null), FRESH_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [video]);
  const items = useMemo(() => {
    const seen = new Set<string>();
    const list: SupportItem[] = [];
    const add = (x: SupportItem) => {
      if (!x.signature || seen.has(x.signature)) return;
      seen.add(x.signature);
      list.push(x);
    };
    (data ?? []).forEach((s) => add({ kind: 'superlike', name: s.name, amount: s.amount, comment: s.comment, created: s.created, signature: s.signature, row: s }));
    (extra?.items ?? []).forEach(add);
    // One from a channel you hid stays only while answers to it still show (they may be yours).
    const kept = hide.size ? list.flatMap((x) => (!isHiddenName(hide, x.name) ? [x] : x.row && answers?.get(rowKey(x.row))?.length ? [{ ...x, muted: true }] : [])) : list;
    return kept.sort((a, b) => b.created - a.created);
  }, [data, extra?.items, hide, answers]);
  // It is in the list a moment after it was sent.
  const freshHere = !isLoading && items.some((x) => x.signature === fresh);
  useEffect(() => {
    if (!freshHere) return;
    const calm = document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    freshRef.current?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }, [freshHere]);
  const focus = useFocusParam();
  const focusAt = focus && !isLoading ? items.findIndex((x) => x.row?.identifier === focus) : -1;
  const focusRef = useRef<HTMLDivElement>(null);
  const lit = useFocused(focusAt >= 0, focusRef);
  const voters = useVideoVoters(v);
  if (isLoading || !items.length) return null;
  const counted = items.filter((x) => !x.muted);
  const tips = counted.some((x) => x.kind === 'tip');
  const total = counted.reduce((n, s) => n + s.amount, 0);
  // A notification opened the page at one further down: the hundreds up to it show too.
  const upTo = focusAt >= limit ? (Math.floor(focusAt / SUPERLIKES_AT_ONCE) + 1) * SUPERLIKES_AT_ONCE : limit;
  const shown = items.length > upTo ? items.slice(0, upTo) : items;
  const rest = items.length - shown.length;
  return (
    <section className="superlikes">
      <div className="superlikes-head">
        <Sparkles />
        <b>{tips ? t('Super Likes & tips') : tn(counted.length, '{n} Super Like', '{n} Super Likes')}</b>
        <span className="faint">
          <span className="superlikes-dot">· </span>
          {tips ? `${num(counted.length)} · ` : ''}
          {t('{amount} sent to the creator', { amount: qort(total, total % 1 ? 2 : 0) })}
        </span>
      </div>
      <div ref={list} className="superlikes-list">
        {shown.map((s) => (
          <div key={`${s.kind}:${s.signature}`} ref={s.signature === fresh ? freshRef : s === items[focusAt] ? focusRef : undefined} className={clsx('superlike', s.muted && 'muted', s.signature === fresh && 'fresh', lit && s === items[focusAt] && 'focused')}>
            {s.muted ? (
              <p className="faint comment-note superlike-muted">{s.kind === 'tip' ? t('Tip from a channel you hid') : t('Super Like from a channel you hid')}</p>
            ) : (
              <>
                <Link to={channelPath(s.name)} className="superlike-who">
                  <Avatar name={s.name} size={30} ring="tap" />
                  <b className="truncate">{s.name}</b>
                </Link>
                <span className="superlike-amount">{qort(s.amount, s.amount % 1 ? 2 : 0)}</span>
                {s.comment && (
                  <div className="superlike-text">
                    <RichText text={s.comment} mentions />
                  </div>
                )}
                <span className="faint superlike-time">
                  {tips && <span className={clsx('support-tag', s.kind === 'tip' && 'support-tag-tip')}>{s.kind === 'tip' ? tc('money', 'Tip') : t('Super Like')}</span>}
                  {s.from && (
                    <>
                      <SourceLink to={s.from} /> ·{' '}
                    </>
                  )}
                  {timeAgo(s.created)}
                </span>
              </>
            )}
            {s.row && ownThread && (
              <VideoVoters.Provider value={voters}>
                <SuperLikeAnswers to={s.row} thread={ownThread} answers={answers?.get(rowKey(s.row))} locked={Boolean(tree?.locked) || Boolean(s.muted)} />
              </VideoVoters.Provider>
            )}
          </div>
        ))}
      </div>
      {rest > 0 && (
        <Button
          size="sm"
          variant="ghost"
          onClick={(e) => {
            // Focus goes on to the first card it shows, which comes where the button was: Tab then
            // goes through the new ones, and the last press (the button goes) does not lose it.
            const cards = e.currentTarget.previousElementSibling;
            const at = shown.length;
            setLimit(upTo + SUPERLIKES_AT_ONCE);
            // Once they are in and placed (lib/useMasonry.ts places cards as they come).
            requestAnimationFrame(() => cards?.children[at]?.querySelector<HTMLElement>('a[href], button')?.focus());
          }}
        >
          {tc('Super Likes', 'Show {n} more', { n: num(Math.min(rest, SUPERLIKES_AT_ONCE)) })}
        </Button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- comments

/** The comment sent last, until it is shown. */
let justPosted: string | null = null;
/** Why the text got smaller is said once on this device. */
const LONG_TOLD = 'qt-long-comment-told';
/** New comments being written, by thread: one is in its box again when its page shows again. */
const drafts = new Map<string, string>();

/** The comment box: a new comment (with `superlike`, optionally sent as a Super Like for that video), a reply, an edit, or one that was not published (`again`). */
function Composer({ thread, replyTo, edit, again, superlike, initial = '', autoFocus, onDone, onPosted, compact: small }: { thread: CommentThread; replyTo?: QComment | null; edit?: QComment | null; again?: CommentDraft; superlike?: VideoRefInput | null; initial?: string; autoFocus?: boolean; onDone?: () => void; onPosted?: () => void; compact?: boolean }) {
  const session = useSession();
  const active = useActiveName();
  // A reply or an edit is not kept: it is written under what it answers or changes.
  const draftKey = edit || replyTo || again ? null : `${thread.publisher}/${thread.subject}`;
  const [text, setText] = useState(() => (draftKey && drafts.get(draftKey)) || initial);
  /** true = opened by a tap; false = closed although a paid Super Like is left to publish; null = neither. */
  const [opened, setOpened] = useState<boolean | null>(autoFocus ? true : null);
  const ref = useRef<HTMLTextAreaElement>(null);
  // An edit stays under the comment's own name; new comments and replies use the active name.
  const own = again?.as ?? edit?.name;
  const me = own ?? active;

  // As a Super Like: paid and published as one, never as a comment too.
  const target = useSuperlikeTarget((!own && !replyTo && superlike) || null);
  const sl = useSuperlikeSender(target);
  const payButton = useFocusBack(sl.busy);
  const canOffer = !own && !replyTo && superlike !== undefined;
  // The switch, for the video it was set on: the next video (a title page's next episode) starts with it
  // off, so a payment never goes to another creator. null = not touched: on when the box opens while a
  // paid one is left to publish.
  const slKey = target ? sl.key : '';
  const [picked, setPicked] = useState<{ key: string; on: boolean } | null>(null);
  const asSuper = picked?.key === slKey ? picked.on : null;
  const [amount, setAmount] = useState(DEFAULT_AMOUNT);
  const superOn = Boolean(target) && (asSuper ?? (sl.busy || Boolean(sl.left && opened !== false)));
  const left = superOn ? sl.left : null;
  const paying = superOn && Boolean(sl.sending);
  // Paid, or on its way from this box: shown as it is sent.
  const going = left ?? (superOn && sl.busy ? sl.sending : null);
  // The text waits for the page to show again (after a Back, a link), but not while it is on its
  // way: what went through is not offered again.
  useEffect(() => {
    if (!draftKey) return;
    if (text.trim() && !sl.busy) drafts.set(draftKey, text);
    else drafts.delete(draftKey);
  }, [draftKey, text, sl.busy]);
  const value = going ? going.message : text;
  const open = Boolean(opened || value || going);
  const qortAmount = going?.amount ?? amount;
  const { data: balance = null } = useBalance(superOn);
  const { cost, enough, valid } = superlikeCheck(qortAmount, balance, Boolean(left));
  const close = () => setOpened(sl.left ? false : null);
  // A Super Like has a short message; one that was written as a comment may have to be cut.
  const tooLong = superOn && value.length > SUPERLIKE_MESSAGE_MAX;
  // Larger while it is short enough to be kept on the chain itself.
  const short = !superOn && fitsOnChain({ text: value, replyTo, edit });
  const [tell, setTell] = useState(false);
  const write = (next: string) => {
    setText(next);
    if (superOn || LS.get(LONG_TOLD) || fitsOnChain({ text: next, replyTo, edit })) return;
    LS.set(LONG_TOLD, '1');
    setTell(true);
  };
  // Once it went through the box starts over, switch off: sent from here (also when the next episode
  // is on screen by then), or the same payment published from the window.
  useEffect(() => {
    if (!canOffer) return;
    return useSuperlikeFlow.subscribe(({ sent }, was) => {
      if (!sent || sent === was.sent) return;
      const here = sent.key === slKey;
      if (!here && sent.by !== sl.id) return;
      const same = text.trim() === sent.comment;
      if (same) setText('');
      if (here || same) setOpened(null);
      if (here || picked?.key === sent.key) {
        setPicked(null);
        setAmount(DEFAULT_AMOUNT);
      }
    });
  }, [canOffer, slKey, sl.id, picked, text]);

  const submit = () => {
    // A payment is only ever sent by its own button.
    if (superOn || !text.trim()) return;
    // It is in the list from here on, also while the host asks and publishes it.
    const id = sendComment(thread, { replyTo, edit, as: active, ...again, text: text.trim() });
    if (!id) return;
    if (!own) justPosted = id;
    setText('');
    close();
    onPosted?.();
    onDone?.();
  };
  const cancel = async () => {
    if (target && left && !(await leaveUnpublished(target, left))) return;
    setText(initial);
    close();
    setPicked(null);
    setAmount(DEFAULT_AMOUNT);
    sl.setError(null);
    onDone?.();
  };
  if (!me)
    return session ? (
      <div className="faint" style={{ fontSize: 13 }}>{noNameText(t('Register a Qortal name to comment.'))}</div>
    ) : (
      // Signed out (GO's or Hub's sign-in declined): a name may well be there to sign in with.
      <div
        className="comment-signin"
        style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13 }}
        onKeyDown={(e) => {
          // Space on the button signs in; it does not reach the player.
          if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key.startsWith('Arrow'))) e.stopPropagation();
        }}
      >
        <span className="faint">{replyTo ? t('Sign in with a Qortal name to reply.') : t('Sign in with a Qortal name to comment.')}</span>
        <Button size="sm" onClick={() => void signIn()}>
          {t('Sign in')}
        </Button>
      </div>
    );
  return (
    <div
      className={clsx('composer', small && 'small', short && 'short', target && 'can-superlike', superOn && 'as-superlike')}
      onKeyDown={(e) => {
        // On a button in here Space and the arrows are for that button, not for the player.
        if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key.startsWith('Arrow'))) e.stopPropagation();
      }}
    >
      {!small && <Avatar name={me} size={36} />}
      <div className="grow" style={{ minWidth: 0 }}>
        {target && sl.left && !superOn && (
          <div className="composer-left">
            <Banner
              tone="info"
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setPicked({ key: slKey, on: true });
                    setOpened(true);
                  }}
                >
                  {tc('verb', 'Show')}
                </Button>
              }
            >
              {t('Your {amount} QORT Super Like is paid but not published yet.', { amount: exact(sl.left.amount) })} {tr(PUBLISH_SOON)}
            </Banner>
          </div>
        )}
        <MentionBox
          field={ref}
          plain={!open}
          rows={open ? 3 : 1}
          maxLength={superOn ? SUPERLIKE_MESSAGE_MAX : COMMENT_TEXT_MAX}
          value={value}
          readOnly={paying || Boolean(left)}
          autoFocus={autoFocus}
          placeholder={superOn ? t('Write your Super Like message…') : replyTo ? t('Write a reply…') : edit ? t('Edit your comment') : t('Add a comment…')}
          onFocus={() => setOpened(true)}
          onText={write}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
          }}
        />
        {open && tell && !short && !superOn && <p className="faint comment-note">{t('Longer comments are saved to QDN instead of the chain.')}</p>}
        {open && superOn && target && (
          <div className="composer-superlike">
            <SuperlikeAmount compact amount={qortAmount} onChange={setAmount} disabled={paying || Boolean(left)} />
            <div className="hint">
              <SuperlikeCost amount={qortAmount} cost={cost} balance={balance} paid={Boolean(left)} />
            </div>
            <SuperlikeNotes v={target} amount={qortAmount} enough={enough} left={left} error={sl.error} />
          </div>
        )}
        {open && (
          <div className={clsx('composer-bar', target && 'with-superlike')}>
            <span className="faint composer-as">
              {own || (session?.names.length ?? 0) < 2 ? (
                <T text="as <b>{name}</b>" tags={{ b: (x) => <b>{x}</b> }} vars={{ name: me }} />
              ) : (
                <ActiveNameSwitch prefix="as" heading={tc('above a list of names', superOn ? 'Super Like as' : replyTo ? 'Reply as' : 'Comment as')} />
              )}{' '}
              {superOn && (
                <span className={clsx('composer-count', value.length < SUPERLIKE_MESSAGE_MAX * 0.75 && 'far', tooLong && 'over')}>
                  · <span className="tabular">{value.length}/{SUPERLIKE_MESSAGE_MAX}</span>
                </span>
              )}
            </span>
            {target && (
              <button
                type="button"
                role="switch"
                className="composer-sl-switch"
                aria-checked={superOn}
                disabled={paying}
                data-tip={t('Send QORT to the creator with this message')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setPicked({ key: slKey, on: !superOn });
                  setOpened(true);
                  sl.setError(null);
                }}
              >
                <Heart /> {t('Super Like')} <i aria-hidden="true" />
              </button>
            )}
            <span className="grow" />
            {activeTime() != null && !left && (
              <Button
                size="sm"
                variant="ghost"
                className="composer-time"
                icon={<Clock />}
                disabled={paying}
                data-tip={t("Add the video's current time")}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const t = duration(Math.max(1, activeTime() ?? 0)) || '0:00';
                  const el = ref.current;
                  const at = el ? el.selectionStart : text.length;
                  const end = el ? el.selectionEnd : text.length;
                  const pre = text.slice(0, at);
                  const ins = `${pre && !/\s$/.test(pre) ? ' ' : ''}${t} `;
                  setText((pre + ins + text.slice(end)).slice(0, COMMENT_TEXT_MAX));
                  window.requestAnimationFrame(() => el?.setSelectionRange(at + ins.length, at + ins.length));
                }}
              >
                {tc('current time of the video', 'Time')}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={paying} onClick={() => void cancel()}>
              {t('Cancel')}
            </Button>
            {superOn ? (
              <Button ref={payButton} size="sm" className="composer-pay" icon={<Heart />} loading={Boolean(sl.sending)} disabled={!valid || tooLong || (!left && !text.trim())} onClick={() => void sl.submit({ amount, message: text, paid: left?.paid, show: true })}>
                {superlikeLabel(qortAmount, left, sl.error)}
              </Button>
            ) : (
              <Button size="sm" variant="primary" icon={<Send />} disabled={!text.trim() || (!again && text.trim() === initial.trim())} onClick={submit}>
                {edit ?? again?.edit ? t('Save') : again ? t('Send') : replyTo ? tc('verb', 'Reply') : tc('verb', 'Comment')}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** A comment's text as far as it is here; the whole of it once its body is read. */
function CommentText({ c }: { c: QComment }) {
  const { data, isError } = useCommentText(c);
  const [pictures, setPictures] = useState(false);
  const text = data?.text ?? c.text;
  const images = data?.media.filter((m) => m.service === 'IMAGE') ?? [];
  const others = (data?.media.length ?? 0) - images.length;
  return (
    <>
      {text === null ? (
        isError ? <p className="faint comment-note">{t('This comment is not on your node yet.')}</p> : <Skeleton h={12} w="60%" style={{ margin: '8px 0' }} />
      ) : (
        <div className="comment-text">
          <span className={clsx(c.onChain && !data?.media.length && 'on-chain')}>
            <RichText text={text} mentions />
            {c.more && !data && '…'}
          </span>
        </div>
      )}
      {text !== null && isError && c.more && <p className="faint comment-note">{tc('of a comment', 'The rest is not on your node yet.')}</p>}
      {images.length > 0 && !pictures && (
        <Button size="sm" className="comment-media-btn" icon={<ImageIcon />} onClick={() => setPictures(true)}>
          {tn(images.length, 'Show picture', 'Show {n} pictures')}
        </Button>
      )}
      {pictures && (
        <div className="comment-media">
          {images.map((m) => (
            <img key={m.identifier} src={resourceUrl('IMAGE', m.name || c.name, m.identifier)} alt={t('Picture from {name}', { name: c.name })} loading="lazy" />
          ))}
        </div>
      )}
      {others > 0 && <p className="faint comment-note">{tn(others, 'With a video or file, which Torq shows.', 'With {n} videos or files, which Torq shows.')}</p>}
    </>
  );
}

/** Like and Dislike of a comment, first in the row under it. */
function CommentVotes({ c, thread }: { c: QComment; thread: CommentThread }) {
  const session = useSession();
  const active = useActiveName();
  const { known, likes, dislikes, mine, saving, vote } = useCommentVotes(thread, c);
  const [pressed, setPressed] = useState(false);
  // Any of your names makes it your own. One liked earlier under another name can still be taken back.
  const own = isMine(c.name) && mine === 'NEUTRAL';
  const why = !session ? t('Sign in to like') : !active ? noNameText(t('You need a Qortal name to like')) : own ? t('You cannot like your own comment') : null;
  const press = (type: 'LIKE' | 'DISLIKE') => {
    if (!session) void signIn();
    else if (why || (mine !== type && isMine(c.name))) toast.info(why ?? t('You cannot like your own comment'));
    else if (!saving) {
      setPressed(true);
      vote(mine === type ? 'NEUTRAL' : type);
    }
  };
  const button = (type: 'LIKE' | 'DISLIKE', n: number, Icon: typeof ThumbsUp) => (
    <button
      type="button"
      className={clsx('comment-vote', mine === type && 'on')}
      onClick={() => press(type)}
      aria-disabled={own || saving || undefined}
      data-tip={why ?? t('Saved on QDN under your name (small publish fee)')}
      aria-pressed={mine === type}
      aria-label={voteLabel(type, known && n ? n : null)}
    >
      <Icon className={clsx(pressed && mine === type && 'pop')} />
      {known && n > 0 && <span className="tabular">{compact(n)}</span>}
    </button>
  );
  return (
    <>
      {button('LIKE', likes, ThumbsUp)}
      {button('DISLIKE', dislikes, ThumbsDown)}
    </>
  );
}

/** How each commenter voted on the page's video. Read once per list, not per comment. */
const VideoVoters = createContext<ReadonlyMap<string, LikeType>>(new Map());

/** Beside a commenter's name: their vote on the video, and of an answer their vote on the comment it answers (`to`). */
function VotedLabels({ c, to, thread }: { c: QComment; to?: QComment; thread: CommentThread }) {
  const onVideo = useContext(VideoVoters).get(c.name.toLowerCase());
  const onComment = useVoteOnParent(thread, to, c.name);
  const label = (vote: LikeType | undefined, what: string, said: (liked: boolean) => string, whole: (liked: boolean) => string) => {
    if (vote !== 'LIKE' && vote !== 'DISLIKE') return null;
    const liked = vote === 'LIKE';
    const Icon = liked ? ThumbsUp : ThumbsDown;
    return (
      <span className="comment-voted" data-tip={whole(liked)}>
        <Icon aria-hidden="true" />
        <span className="sr-only">{said(liked)}</span>
        <span aria-hidden="true">{what}</span>
      </span>
    );
  };
  return (
    <>
      {label(
        onVideo,
        tc('beside a thumb up or down', 'video'),
        (liked) => tc('this person did', liked ? 'Liked the video' : 'Disliked the video'),
        (liked) => tc('this person did', liked ? 'Liked this video' : 'Disliked this video'),
      )}
      {to &&
        label(
          onComment,
          tc('beside a thumb up or down', 'comment'),
          (liked) => tc('this person did', liked ? 'Liked the comment' : 'Disliked the comment'),
          (liked) => tc('this person did', liked ? 'Liked the comment of {name} it answers' : 'Disliked the comment of {name} it answers', { name: to.name }),
        )}
    </>
  );
}

/** Answers are set in twice at most; further ones follow in the same column and say whom they answer. */
const MAX_INDENT = 2;

function CommentItem({ c, to, thread, locked, depth = 0 }: { c: QComment; to?: QComment; thread: CommentThread; locked: boolean; depth?: number }) {
  const session = useSession();
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [shown, setShown] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const body = useCommentText(c);
  const lit = useFocused(useContext(CommentFocus) === c.identifier, ref);
  const from = commentTarget(c, thread);
  useEffect(() => {
    // Your new comment is the last one: into view, once.
    if (justPosted !== c.identifier) return;
    justPosted = null;
    ref.current?.scrollIntoView({ block: 'nearest', behavior: scrollMotion() });
  }, [c.identifier]);
  const mine = !c.legacy && !c.deleted && Boolean(session?.names.some((n) => n.toLowerCase() === c.name.toLowerCase()));
  const text = body.data?.text ?? c.text;
  const folded = c.hidden && !shown;
  const gone = c.deleted || (c.legacy && body.data?.text === '');
  if ((gone || c.muted) && !c.replies.length) return null;
  const replies = c.replies.map((r) => <CommentItem key={`${r.name}/${r.identifier}`} c={r} to={gone || c.muted ? undefined : c} thread={thread} locked={locked} depth={Math.min(depth + 1, MAX_INDENT)} />);
  const flat = depth >= MAX_INDENT;
  // Yours, on its way or not published: it says so, and only what can be done about it shows under it.
  const unsent = c.state === 'failed' ? unsentDraft(c) : undefined;
  return (
    <>
      <div ref={ref} className={clsx('comment', depth > 0 && 'reply', lit && 'focused', c.state)}>
        {gone || c.muted ? (
          <div className="grow" style={{ minWidth: 0 }}>
            <p className="faint comment-note">{gone ? t('Deleted comment') : t('Comment from a channel you hid')}</p>
            {!flat && <div className="replies">{replies}</div>}
          </div>
        ) : (
          <>
            <Link to={channelPath(c.name)} className="comment-avatar" tabIndex={-1} aria-hidden="true">
              <Avatar name={c.name} size={depth > 0 ? 28 : 36} ring="tap" />
            </Link>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="comment-head">
                <Link to={channelPath(c.name)} className={clsx('comment-name', c.name.toLowerCase() === thread.publisher.toLowerCase() && 'owner')}>
                  {c.name}
                </Link>
                {c.state ? (
                  <span className={c.state === 'failed' ? 'comment-unsent' : 'faint'} role="status">
                    {c.state === 'failed' ? (c.updated ? t('Change not saved') : tc('a comment', 'Not posted')) : c.updated ? t('Saving…') : t('Sending…')}
                  </span>
                ) : (
                  <span className="faint">
                    {timeAgo(c.created)}
                    {c.updated ? ` · ${tc('a comment', 'edited')}` : ''}
                    {c.pinned ? ` · ${tc('a comment', 'pinned')}` : ''}
                  </span>
                )}
                {c.legacy && (
                  <span className="comment-legacy" data-tip={t("From Q-Tube's older comments. You can answer it, but it can no longer be changed.")}>
                    {tc('an older comment', 'legacy')}
                  </span>
                )}
                {from ? (
                  <SourceLink to={from} name={c.app!} says={writtenText(c.app!, from)} className="comment-app" />
                ) : (
                  c.app && (
                    <span className="comment-app" data-tip={t('Written in {app}', { app: c.app })}>
                      {c.app}
                    </span>
                  )
                )}
                {!c.state && <VotedLabels c={c} to={to} thread={thread} />}
              </div>
              {flat && c.parent && (
                <p className="faint comment-to">
                  <T text="to <a>{name}</a>" tags={{ a: (x) => <Link to={channelPath(c.parent!.name)}>{x}</Link> }} vars={{ name: c.parent.name }} />
                </p>
              )}
              {folded ? (
                <p className="faint comment-note">
                  {thread.publisher ? t('Hidden by {name}.', { name: thread.publisher }) : t('Hidden by the publisher.')}{' '}
                  <button type="button" className="comment-show" onClick={() => setShown(true)}>
                    {tc('verb', 'Show')}
                  </button>
                </p>
              ) : editing ? (
                <Composer thread={thread} edit={unsent ? null : c} again={unsent} initial={unsent?.text ?? text ?? ''} autoFocus compact onDone={() => setEditing(false)} />
              ) : (
                <CommentText c={c} />
              )}
              {unsent && !editing && (
                <div className="comment-actions">
                  <button onClick={() => void sendComment(thread, unsent)}>
                    <RotateCcw /> {t('Try again')}
                  </button>
                  <button onClick={() => setEditing(true)}>
                    <PenLine /> {tc('verb', 'Edit')}
                  </button>
                  <button onClick={() => discardComment(c)}>
                    <X /> {t('Discard')}
                  </button>
                </div>
              )}
              {!editing && !folded && !c.state && (
                <div className="comment-actions">
                  <CommentVotes c={c} thread={thread} />
                  {!locked && (
                    <button onClick={() => setReplying((r) => !r)}>
                      <Reply /> {tc('verb', 'Reply')}
                    </button>
                  )}
                  {mine && (
                    <>
                      <button disabled={c.more && !body.data} onClick={() => setEditing(true)}>
                        <PenLine /> {tc('verb', 'Edit')}
                      </button>
                      <button onClick={() => void deleteCommentFlow(thread, c)}>
                        <Trash2 /> {t('Delete')}
                      </button>
                    </>
                  )}
                </div>
              )}
              {replying && <Composer thread={thread} replyTo={c} autoFocus compact onDone={() => setReplying(false)} />}
              {!flat && replies.length > 0 && <div className="replies">{replies}</div>}
            </div>
          </>
        )}
      </div>
      {flat && replies}
    </>
  );
}

const SHOWN_AT_FIRST = 50;

const NO_COMMENTS: QComment[] = [];

/** Votes that are read this soon after the comments came put them in order, unless you are at them already. */
const ORDER_SOON_MS = 2500;

/**
 * The comments by their votes, best first. The order is made once, when all votes are known
 * (`ready`), and kept until the page or the thread is opened again: a vote or new comments never
 * move what you read. Votes that arrive late, with the list on screen, wait until it is out of
 * sight. `list` goes on the element around the comments.
 */
function useVoteOrder(t: CommentThread | null, items: QComment[], ready: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const subject = t?.subject ?? '';
  const [made, setMade] = useState<{ subject: string; scores: Map<string, number> } | null>(null);
  const scores = made?.subject === subject ? made.scores : null;
  const waits = !scores && items.length > 0;
  /** When the list of `subject` came, and whether you scrolled or used it since. */
  const seen = useRef({ subject: '', at: 0, used: false });
  // Opened again after another one in the same place, it gets a new order.
  useEffect(() => () => setMade((m) => (m?.subject === subject ? null : m)), [subject]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!waits || !ready || !el) return;
    const make = () => {
      // Something is being written in it, or a button of it has the focus.
      if (el.contains(document.activeElement)) return;
      const S = threadKey(subject);
      setMade({
        subject,
        scores: scoresOf(items, (c) => {
          const v = voteState(c, S, null);
          return v.known ? v : null;
        }),
      });
    };
    const { subject: of, at, used } = seen.current;
    const r = el.getBoundingClientRect();
    if (of !== subject || r.top >= innerHeight || r.bottom <= 0 || (!used && Date.now() - at < ORDER_SOON_MS)) make();
    const out = new IntersectionObserver(([e]) => !e.isIntersecting && make());
    out.observe(el);
    return () => out.disconnect();
  }, [waits, ready, items, subject]);
  useEffect(() => {
    const el = list.current;
    if (!waits || !el) return;
    seen.current = { subject, at: Date.now(), used: false };
    const use = (e: Event) => {
      if (e.type === 'scroll' || el.contains(e.target as Node)) seen.current.used = true;
    };
    const uses = ['scroll', 'pointerdown', 'keydown'] as const;
    for (const e of uses) window.addEventListener(e, use, { capture: true, passive: true });
    return () => {
      for (const e of uses) window.removeEventListener(e, use, { capture: true });
    };
  }, [waits, subject]);
  return { list, items: useMemo(() => (scores ? byScore(items, scores, isMine) : items), [scores, items]) };
}

/**
 * A video's (or title's) comments, the same in Q-Tube, Torq and Subscreen, with Q-Tube's older ones
 * among them. With `thread`, exactly that thread; without, the video's own (its older keys are read
 * from the video's details once they are loaded).
 * A new comment can also be sent as a Super Like for `superlike`. Without it, that is the video
 * itself once its details are loaded (so the name to pay is known to be its publisher's); null
 * turns it off.
 */
export function Comments({ metadataId, owner, thread, superlike }: { metadataId: string; owner: string; thread?: CommentThread | null; superlike?: VideoRefInput | null }) {
  const video = useVideo(owner, metadataId, !thread);
  const shownThread = useVideoThread(owner, metadataId, thread);
  const created = video.data?.created ?? null;
  const own = video.data && shownThread?.primary === video.data.metadataId && video.data.metadataId === metadataId;
  const sl = useMemo<VideoRefInput | null>(() => (superlike !== undefined ? superlike : own ? { name: owner, metadataId, created } : null), [superlike, own, owner, metadataId, created]);
  const { data, isPending, isError, isFetching, dataUpdatedAt, refetch } = useComments(shownThread);
  // Answers to Super Likes show with the Super Likes; until those are here, nowhere.
  const likes = useSuperlikes(sl, false);
  const waiting = likes.isLoading || superlikesComing(likes);
  // Channels you hid: their comments and answers are left out, and the count with them.
  const hide = useHiddenKeys();
  const talk = useMemo(() => {
    if (!data) return null;
    const { items: all, count } = withSuperLikes(data, likes.data ?? []);
    const { items, removed } = withoutHiddenNames(all, (n) => isHiddenName(hide, n));
    const held = waiting ? items.filter((c) => c.to !== undefined) : [];
    return { items: items.filter((c) => !held.includes(c)), count: count - removed - held.filter((c) => !c.muted).length };
  }, [data, likes.data, waiting, hide]);
  const [all, setAll] = useState(false);
  const focus = useFocusParam();
  const inTime = talk?.items ?? NO_COMMENTS;
  const counted = useReadVotes(shownThread, inTime, SHOWN_AT_FIRST, dataUpdatedAt);
  // (Comments that did not load yet, or are being read again, would come later as new ones.)
  const { list, items } = useVoteOrder(shownThread, inTime, counted && !data?.partial && !isFetching);
  // A notification opened the page at one of them: none are left out.
  const shown = all || focus ? items : items.slice(0, SHOWN_AT_FIRST);
  const locked = Boolean(data?.locked);
  const voters = useVideoVoters(sl);
  return (
    <section className="comments">
      <h3 className="row gap-8">
        <MessageSquare />
        {talk && !(data?.partial && isFetching) ? tn(talk.count, '{n} comment', '{n} comments') : t('Comments')}
      </h3>
      {locked ? <p className="faint comment-note">{t('{name} closed the comments.', { name: shownThread?.publisher ?? '' })}</p> : shownThread && <Composer thread={shownThread} superlike={sl} onPosted={() => setAll(true)} />}
      {isPending ? (
        <div className="col gap-16 mt-16">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="row gap-12" style={{ alignItems: 'flex-start' }}>
              <Skeleton w={36} h={36} r={18} />
              <div className="grow col gap-8">
                <Skeleton h={12} w="30%" />
                <Skeleton h={12} w="80%" />
              </div>
            </div>
          ))}
        </div>
      ) : !data ? (
        <Banner
          tone="danger"
          action={
            <Button size="sm" onClick={() => void refetch()}>
              {t('Try again')}
            </Button>
          }
        >
          {t('The comments did not load.')}
        </Banner>
      ) : items.length === 0 ? (
        <div className="faint mt-16" style={{ fontSize: 13.5 }}>
          {data.partial ? t('The comments did not load.') : t('No comments yet. Be the first.')}
        </div>
      ) : (
        <div className="comment-list" ref={list}>
          <CommentFocus.Provider value={focus}>
            <VideoVoters.Provider value={voters}>
              {shown.map((c) => (
                <CommentItem key={`${c.name}/${c.identifier}`} c={c} thread={shownThread!} locked={locked} />
              ))}
            </VideoVoters.Provider>
          </CommentFocus.Provider>
        </div>
      )}
      {items.length > shown.length && (
        <div className="row mt-16" style={{ justifyContent: 'center' }}>
          <Button size="sm" onClick={() => setAll(true)}>
            {tc('comments', 'Show {n} more', { n: num(items.length - shown.length) })}
          </Button>
        </div>
      )}
      {data && (data.partial || isError) && !isFetching && (
        <div className="row gap-8 faint mt-16" style={{ fontSize: 13 }}>
          {data.partial ? t('Some comments did not load.') : t('New comments did not load.')}
          <Button size="sm" onClick={() => void refetch()}>
            {t('Try again')}
          </Button>
        </div>
      )}
      {isFetching && !isPending && (
        <div className="row faint mt-8" style={{ fontSize: 12 }}>
          <Spinner /> {t('Checking for new comments…')}
        </div>
      )}
    </section>
  );
}
