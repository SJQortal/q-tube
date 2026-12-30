// A title's rating on its page: the community score out of 10 in gold, the number of ratings, and
// your own score (1-10) with Subscreen's words, published under your name with one confirmation.
// The same documents as Subscreen's (subscreen_rating_<titleHash>), so both apps show one score.
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Star, X } from 'lucide-react';
import { useState, type JSX, type KeyboardEvent } from 'react';
import { T } from '../../components/T';
import { Button, Spinner } from '../../components/ui';
import { getText, HOST, search } from '../../lib/core';
import { locale, t, tc, tn } from '../../lib/i18n.ts';
import { useActiveName, useSession } from '../../lib/queries';
import { useRateTitle, useRatingSummary } from '../../lib/screenQueries';
import { noNameText, signIn } from '../../lib/service';
import { confirmDialog, toast } from '../../lib/store';
import type { TitleRef } from '../../lib/subscreen';
import { fetchResource, ratingHitCleared, ratingIdentifier, scoreFromRatingHit, type QdnSearchHit } from '../../lib/subscreen/utils/qdn';
import { formatAverage, RATING_MAX, RATING_WORDS } from '../../lib/subscreen/utils/ratingFormat';
import '../../styles/screen-title.css';

const SCORES = Array.from({ length: RATING_MAX }, (_, i) => i + 1);

/** QDN's fee for one publish in QORT (0.01 when the node does not say). */
async function publishFee(): Promise<number> {
  const said = await getText('/transactions/unitfee?txType=ARBITRARY', 8000).catch(() => null);
  const n = Number(said);
  return Number.isFinite(n) && n > 0 ? n / 1e8 : 0.01;
}

/**
 * The score `viewer` published earlier, 0 for none (or a cleared one). Asked before a first rating:
 * the summary shows no ratings also when the node could not be asked. Throws when it still cannot say.
 */
async function earlierScore(viewer: string, ref: TitleRef): Promise<number> {
  const identifier = ratingIdentifier(ref);
  const rows = await search({ service: 'DOCUMENT', name: viewer, identifier, exactmatchnames: true, includemetadata: true, limit: 5 });
  const row = rows.find((r) => r.identifier === identifier && r.name.toLowerCase() === viewer.toLowerCase());
  if (!row) return 0;
  const hit = row as unknown as QdnSearchHit;
  if (ratingHitCleared(hit)) return 0;
  const listed = scoreFromRatingHit(hit);
  if (listed) return listed;
  const doc = await fetchResource<{ score?: unknown }>({ service: 'DOCUMENT', name: row.name, identifier }, { fresh: true });
  if (doc.status === 'deleted') return 0;
  if (doc.status !== 'ok') throw new Error(t('You rated this title before, but your node has not got that rating yet. Try again in a minute.'));
  return Number(doc.data.score) || 0;
}

const qort = (n: number) => `${n.toLocaleString(locale(), { maximumFractionDigits: 8, useGrouping: false })} QORT`;

export function RatingBlock({ titleRef }: { titleRef: TitleRef }): JSX.Element {
  const session = useSession();
  const viewer = session ? session.primaryName || session.names[0] || null : null;
  const active = useActiveName();
  // A rating goes out under the primary name (one score per account, as in Subscreen): said where that is not the name you publish as.
  const as = viewer && active !== viewer ? <span className="truncate">· {tc('published', 'as {name}', { name: viewer })}</span> : null;
  const summary = useRatingSummary(titleRef);
  const rate = useRateTitle(titleRef);
  const { data: fee = 0.01 } = useQuery({ queryKey: ['scr', 'unitFee'], queryFn: publishFee, staleTime: 30 * 60_000 });
  const [hover, setHover] = useState(0);
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState(false);
  // The star the Tab key stops at: the one the arrow keys went to, else your score.
  const [stop, setStop] = useState(0);

  const s = summary.data;
  const mine = s?.userScore || 0;
  const pending = rate.isPending;
  const busy = pending || asking || checking;
  // Until your earlier score is known, a tap could replace it without asking.
  const locked = busy || summary.isLoading;
  const shown = hover || (pending ? (rate.variables ?? 0) : mine);
  // What a rating costs shows on a title nobody has rated yet, not beside ratings.
  const price = s && !s.count && !mine ? qort(fee) : null;

  const choose = async (score: number) => {
    if (locked || !viewer) return;
    if (score === mine) return;
    let earlier = mine;
    if (!earlier) {
      setChecking(true);
      try {
        earlier = await earlierScore(viewer, titleRef);
      } catch (e) {
        toast.fail(t('Could not check for an earlier rating of yours'), e);
        return;
      } finally {
        setChecking(false);
      }
      if (earlier) void summary.refetch();
      if (earlier === score) return;
    }
    if (earlier) {
      setAsking(true);
      const r = await confirmDialog(
        score
          ? {
              title: t('Change your rating from {old} to {score}?', { old: String(earlier), score: String(score) }),
              body: t('Your new rating replaces the old one on QDN under {name}. Subscreen shows it too.', { name: viewer }),
              confirmLabel: t('Rate {score}/10', { score: String(score) }),
            }
          : { title: t('Clear your rating of {score}?', { score: String(earlier) }), body: t('An empty rating replaces yours on QDN under {name}.', { name: viewer }), confirmLabel: t('Clear rating'), tone: 'danger' },
      );
      setAsking(false);
      if (!r.ok) return;
    }
    setHover(0);
    rate.mutate(score, {
      onSuccess: () => {
        if (score) toast.success(t('Rated {score}/10', { score: String(score) }), t('It may take a minute to show for others.'));
        else toast.info(t('Rating cleared'));
      },
    });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = Number((e.target as HTMLElement).dataset.score);
    if (!at) return;
    // Space presses the star. The player listens for it too: it must not pause.
    if (e.key === ' ') return e.stopPropagation();
    const to = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? at + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? at - 1 : e.key === 'Home' ? 1 : e.key === 'End' ? RATING_MAX : 0;
    if (!to && !e.key.startsWith('Arrow')) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLElement>(`[data-score="${Math.min(RATING_MAX, Math.max(1, to))}"]`)?.focus();
  };

  return (
    <section className="scr-rate" aria-label={t('Rating')} data-rating-busy={busy ? 'true' : undefined}>
      <div className="scr-rate-head">
        <Star className="scr-rate-star" aria-hidden="true" />
        {summary.isLoading ? (
          <span className="scr-rate-none">{t('Loading ratings…')}</span>
        ) : s && s.count > 0 ? (
          <>
            <b className="scr-rate-avg" data-rating-average={String(Math.round(s.average * 10) / 10)}>
              {formatAverage(s.average)}
            </b>
            <span className="scr-rate-of">/10</span>
            <span className="scr-rate-count">{tn(s.count, '{n} rating', '{n} ratings')}</span>
          </>
        ) : (
          <span className="scr-rate-none">{t('Not rated yet')}</span>
        )}
      </div>

      {viewer ? (
        <>
          <div className="scr-rate-picker" role="radiogroup" aria-label={price ? t('Your rating ({price} to publish)', { price }) : t('Your rating')} onMouseLeave={() => setHover(0)} onKeyDown={onKey}>
            {SCORES.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={mine === n}
                aria-label={`${t('{score} out of 10', { score: String(n) })} · ${RATING_WORDS[n]}`}
                data-score={n}
                className={clsx('scr-rate-pick', n <= shown && 'on', n === mine && 'mine')}
                tabIndex={n === (stop || mine || 1) ? 0 : -1}
                aria-disabled={locked || undefined}
                onMouseEnter={() => !locked && setHover(n)}
                onFocus={() => {
                  setStop(n);
                  if (!locked) setHover(n);
                }}
                onBlur={() => setHover(0)}
                onClick={() => void choose(n)}
              >
                <Star aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="scr-rate-foot" aria-live="polite">
            {pending ? (
              <span className="scr-rate-label">
                <Spinner /> {rate.variables ? t('Saving {score}/10… Confirm in {host} if asked.', { score: String(rate.variables), host: HOST }) : t('Saving your rating… Confirm in {host} if asked.', { host: HOST })}
              </span>
            ) : checking ? (
              <span className="scr-rate-label">
                <Spinner /> {t('Checking for an earlier rating of yours…')}
              </span>
            ) : hover ? (
              <span className="scr-rate-label">
                <b>{hover}</b> · {RATING_WORDS[hover]} {as}
              </span>
            ) : mine ? (
              <span className="scr-rate-label">
                <T text="You rated <b>{score}</b>" tags={{ b: (x) => <b>{x}</b> }} vars={{ score: String(mine) }} /> · {RATING_WORDS[mine]}
              </span>
            ) : (
              <span className="scr-rate-label faint">{price ? `${tc('verb', 'Rate')} · ${price}` : t('Your rating')} {as}</span>
            )}
            {mine > 0 && !pending && (
              <Button size="sm" variant="ghost" icon={<X />} disabled={busy} onClick={() => void choose(0)}>
                {tc('a rating', 'Clear')}
              </Button>
            )}
          </div>
        </>
      ) : session ? (
        <p className="scr-rate-hint faint">{noNameText(t('Your account needs a Qortal name to rate.'))}</p>
      ) : (
        <Button size="sm" icon={<Star />} onClick={() => void signIn().catch((e) => toast.fail(t('Could not sign in'), e))}>
          {t('Sign in to rate')}
        </Button>
      )}
    </section>
  );
}
