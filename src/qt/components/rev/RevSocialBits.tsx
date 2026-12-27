// The small Rev likes and replies pieces outside the feed, loaded after the page shows: the counts
// on a Rev card (with who likes it and the newest replies beside them), the "waiting" note on the
// Revs row, and "From watching Revs", which saves the likes and reactions given while watching
// with one approval.
import clsx from 'clsx';
import { Heart, MessageCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { HOST } from '../../lib/core';
import { compact } from '../../lib/format';
import { listed, t, tn } from '../../lib/i18n.ts';
import {
  useHold,
  useLikersCard,
  type LikersCardControl,
} from '../../lib/likers';
import { openVideoActions, videoTargetAt } from '../../lib/longPress';
import type { Rev } from '../../lib/rev';
import {
  useRevCounts,
  useRevPending,
  useRevPendingNames,
  useRevSummary,
} from '../../lib/revQueries';
import {
  closeRevSummary,
  discardRevPendingFor,
  openRevSummary,
  saveRevPending,
} from '../../lib/revSocial';
import { errorText, toast } from '../../lib/store';
import { T } from '../T';
import { Banner, Button, Modal } from '../ui';
import { RevLikesCard, RevRepliesCard } from './RevCountCards';

/** The cards open after the mouse or the focus rests this long on a count; their code is here already. */
const PEEK = { wait: 300, load: () => undefined };

/** A count's props: the card after a rest of the mouse or the focus, or a finger held on it. */
function countProps(
  card: LikersCardControl,
  hold: ReturnType<typeof useHold>,
  onOpen: () => void
) {
  return {
    ...card.anchorProps,
    ...hold,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      card.anchorProps.onPointerDown(e);
      hold.onPointerDown(e);
    },
    // A finger held on it: the card at once. A right click or the menu key: the Rev's own menu, as
    // on the Rev card under it.
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
      hold.onContextMenu(e);
      if (e.defaultPrevented) return;
      const hit = videoTargetAt(
        e.currentTarget.closest('.rev-card-box')?.querySelector('.rev-card') ??
          null
      );
      if (!hit) return;
      e.preventDefault();
      card.close();
      const r = hit.el.getBoundingClientRect();
      const key = !e.clientX && !e.clientY;
      openVideoActions({
        ...hit,
        via: key ? 'keyboard' : 'mouse',
        x: key ? r.left + Math.min(16, r.width / 2) : e.clientX,
        y: key ? r.top + Math.min(r.height, 48) : e.clientY,
      });
    },
    // A press does what a press on the Rev card does.
    onClick: () => {
      card.close();
      onOpen();
    },
  };
}

/**
 * Likes and replies on a Rev card; nothing while they are not known, or none. `id`: the card's
 * description (its name does not read them). Each count opens its card: who likes it, the newest
 * replies. A press on one opens the Revs, as a press on the Rev card does. Screen readers are
 * told both, and that the down arrow key goes into the card.
 */
export function RevCardCounts({
  rev,
  id,
  onOpen,
}: {
  rev: Rev;
  id?: string;
  onOpen: () => void;
}) {
  const c = useRevCounts(rev);
  const likes = c?.likes ?? 0;
  const replies = c?.replies ?? 0;
  const likeCard = useLikersCard(likes > 0, PEEK);
  const replyCard = useLikersCard(replies > 0, PEEK);
  const likeHold = useHold(likes > 0, likeCard.show, PEEK.load);
  const replyHold = useHold(replies > 0, replyCard.show, PEEK.load);
  const hint = useId();
  // None left to show (a channel was hidden meanwhile): a card open for them closes, and stays closed.
  const closeLikes = likeCard.close;
  const closeReplies = replyCard.close;
  useEffect(() => {
    if (!likes) closeLikes();
  }, [likes, closeLikes]);
  useEffect(() => {
    if (!replies) closeReplies();
  }, [replies, closeReplies]);
  if (!c || (!likes && !replies)) return null;
  return (
    <>
      <span className="rev-card-counts" id={id}>
        {likes ? (
          <button
            type="button"
            className={clsx('rev-card-count', c.liked && 'on')}
            aria-expanded={likeCard.open}
            aria-keyshortcuts="ArrowDown"
            aria-describedby={`${hint}-likes`}
            {...countProps(likeCard, likeHold, onOpen)}
          >
            <Heart aria-hidden />{' '}
            <T
              n={likes}
              one="<b>{n}</b> <word>like</word>"
              text="<b>{n}</b> <word>likes</word>"
              tags={{
                // The short form of the number: 1.2K.
                b: () => compact(likes),
                word: (x) => <span className="sr-only">{x}</span>,
              }}
            />
          </button>
        ) : null}
        {replies ? (
          <button
            type="button"
            className="rev-card-count"
            aria-expanded={replyCard.open}
            aria-keyshortcuts="ArrowDown"
            aria-describedby={`${hint}-replies`}
            {...countProps(replyCard, replyHold, onOpen)}
          >
            <MessageCircle aria-hidden />{' '}
            <T
              n={replies}
              one="<b>{n}</b> <word>reply</word>"
              text="<b>{n}</b> <word>replies</word>"
              tags={{
                b: () => compact(replies),
                word: (x) => <span className="sr-only">{x}</span>,
              }}
            />
          </button>
        ) : null}
        {likes > 0 && likeCard.open && (
          <RevLikesCard rev={rev} card={likeCard} />
        )}
        {replies > 0 && replyCard.open && (
          <RevRepliesCard rev={rev} card={replyCard} onOpen={onOpen} />
        )}
      </span>
      {/* Outside the counts, so the Rev card's description does not read them. */}
      {likes > 0 && (
        <span id={`${hint}-likes`} hidden>
          {t('Opens the Rev. The down arrow key shows who liked it.')}
        </span>
      )}
      {replies > 0 && (
        <span id={`${hint}-replies`} hidden>
          {t('Opens the Rev. The down arrow key shows the newest replies.')}
        </span>
      )}
    </>
  );
}

/**
 * On the Revs row: likes and reactions given while watching that wait for approval, under any of
 * your names (each name's are saved on their own). `alone`: on Home without that row.
 */
export function RevPendingNotice({ alone }: { alone?: boolean }) {
  const p = useRevPendingNames();
  if (!p.count) return null;
  const button = (
    <button
      type="button"
      className="btn btn-sm btn-ghost rev-pending-note"
      data-tip={t('Likes and reactions waiting for your approval')}
      onClick={() => openRevSummary(false, p.names)}
    >
      <Heart />
      <span>
        {alone
          ? tn(
              p.count,
              'From watching Revs: {n} waiting',
              'From watching Revs: {n} waiting'
            )
          : tn(p.count, '{n} waiting', '{n} waiting')}
      </span>
    </button>
  );
  return alone ? <div className="rev-pending-alone">{button}</div> : button;
}

type Saving = 'idle' | 'saving' | 'declined' | 'failed';

/**
 * "From watching Revs": opened as the Revs close when likes or reactions were given meanwhile
 * (it saves them at once, one approval), or from the row's note. Declined or failed ones keep
 * waiting on this device.
 */
export function RevSummaryHost() {
  const { open, auto, name, seq } = useRevSummary();
  const p = useRevPending(name);
  const [state, setState] = useState<Saving>('idle');
  const [error, setError] = useState<unknown>(null);
  // Each time it opens (for the next name too) it starts afresh.
  const [wasSeq, setWasSeq] = useState(seq);
  if (wasSeq !== seq) {
    setWasSeq(seq);
    setState('idle');
    setError(null);
  }
  const save = async () => {
    setState('saving');
    const out = await saveRevPending(p.name);
    if (out.result === 'saved' || out.result === 'nothing') {
      if (out.result === 'saved') toast.success(t('Saved on QDN'));
      closeRevSummary();
      setState('idle');
    } else {
      setState(out.result);
      setError(out.error ?? null);
    }
  };
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  // Opened as the Revs closed: saves at once.
  useEffect(() => {
    if (open && auto) void saveRef.current();
  }, [open, auto, seq]);
  // Nothing left (saved or discarded elsewhere): it closes.
  useEffect(() => {
    if (open && !p.count && !p.saving) closeRevSummary();
  }, [open, p.count, p.saving]);

  if (!open || !p.count) return null;
  const likes = Object.entries(p.set.likes);
  const reactions = p.set.reactions;
  const busy = state === 'saving' || p.saving;
  return (
    <Modal
      open
      onClose={closeRevSummary}
      closeOnBackdrop={!busy}
      icon={<Heart />}
      title={t('From watching Revs')}
      footer={
        <>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (discardRevPendingFor(p.name)) closeRevSummary();
            }}
          >
            {t('Discard')}
          </Button>
          <Button variant="ghost" onClick={closeRevSummary}>
            {t('Not now')}
          </Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            {t(state === 'failed' ? 'Try again' : 'Save')}
          </Button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        <T
          n={p.count}
          one="{what} as <b>{name}</b>, saved together with one approval: {n} small publish fee."
          text="{what} as <b>{name}</b>, saved together with one approval: {n} small publish fees."
          tags={{ b: (x) => <b>{x}</b> }}
          vars={{
            what: listed(
              [
                likes.length ? tn(likes.length, '{n} like', '{n} likes') : '',
                reactions.length
                  ? tn(reactions.length, '{n} reaction', '{n} reactions')
                  : '',
              ].filter(Boolean)
            ),
            name: p.name,
          }}
        />
      </p>
      <ul className="rev-summary-list">
        {likes.map(([id, l]) => (
          <li key={id}>
            <span className="rev-summary-mark" aria-hidden>
              {l.emoji ?? '❤️'}
            </span>
            {t('Liked {name}’s Rev', { name: l.revName })}
          </li>
        ))}
        {reactions.map((r) => (
          <li key={r.id}>
            <span className="rev-summary-mark" aria-hidden>
              {r.emoji}
            </span>
            {t('Reacted to {name}’s Rev', { name: r.revName })}
          </li>
        ))}
      </ul>
      {busy ? (
        <Banner tone="info">
          {t('Approve in {host} to save them all at once.', { host: HOST })}
        </Banner>
      ) : state === 'declined' ? (
        <Banner tone="warning">
          {t(
            'Not saved yet. They wait on this device: save them at the top of Home.'
          )}
        </Banner>
      ) : state === 'failed' ? (
        <Banner tone="danger">
          {t('Could not save them: {why} They wait on this device.', {
            why: errorText(error),
          })}
        </Banner>
      ) : null}
    </Modal>
  );
}
