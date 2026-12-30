// At the foot of the page for older titles (pages/OlderGenres.tsx): how many titles something is picked
// for, what publishing them costs and how often Hub asks, then how far it is, then how it ended.
import clsx from 'clsx';
import { X } from 'lucide-react';
import { HOST } from '../../lib/core';
import { num, qort } from '../../lib/format';
import { t, tc, tn, tr } from '../../lib/i18n.ts';
import {
  payable,
  requestsOf,
  resourcesOf,
  type Job,
} from '../../lib/olderGenres/picks';
import { publishGenres } from '../../lib/olderGenres/publish';
import {
  endSeen,
  isPageOpen,
  stopAfterThese,
  useGenreRun,
  type End,
  type Run,
} from '../../lib/olderGenres/run';
import { PER_REQUEST } from '../../lib/publishVideo';
import { queryClient, useBalance, useSession } from '../../lib/queries';
import { channelPath, navigate } from '../../lib/router';
import { toast } from '../../lib/store';
import { useUnitFee } from '../../lib/unitFee';
import { slowOkHint, useSlowOk } from '../publish/slowOk';
import { Button, IconButton, Progress } from '../ui';

/** How it ended, and what that means for the rest. */
function ending({ why, published, already, left, message }: End) {
  const title = published
    ? tn(published, '{n} title published', '{n} titles published')
    : already
      ? tn(
          already,
          '{n} title had new genres already',
          '{n} titles had new genres already'
        )
      : t('Nothing was published');
  const text = {
    all: left
      ? tn(
          left,
          '{n} title could not be published. The reason is beside it.',
          '{n} titles could not be published. The reason is beside each.'
        )
      : published
        ? t(
            'The new genres show once the network has confirmed them, in a few minutes.'
          )
        : t('Nothing had to be published.'),
    stopped: tn(
      left,
      'Stopped. One is still picked.',
      'Stopped. {n} are still picked.'
    ),
    declined: tn(
      left,
      'Declined in {host}. One is still picked.',
      'Declined in {host}. {n} are still picked.',
      { host: HOST }
    ),
    taken: t(
      'Stopped in {host} after some had gone out. Those do not open until you publish them again.',
      { host: HOST }
    ),
    quiet: t(
      '{host} did not answer. If its question is still open there, answer it first.',
      { host: HOST }
    ),
    busy: t(
      'The network is still confirming your earlier transactions. Try again in a few minutes.'
    ),
    away: t('Your node does not answer. Try again in a moment.'),
    failed: tr(message ?? ''),
  }[why];
  return { title, text, fine: why === 'all' && !left };
}

async function publish(
  name: string,
  jobs: readonly Job[],
  publicKey: string | undefined
): Promise<void> {
  try {
    const end = await publishGenres(name, jobs, publicKey);
    void queryClient.invalidateQueries({ queryKey: ['balance'] });
    // Its page tells it in the bar.
    if (!end || isPageOpen(name)) return;
    const { title, text, fine } = ending(end);
    if (fine) toast.success(title, text);
    else
      toast.info(title, text, {
        label: tc('verb', 'Open'),
        onClick: () => navigate(channelPath(name, 'genres')),
      });
  } catch (e) {
    toast.fail(t('Could not publish the genres'), e);
  }
}

function Running({ run, fee }: { run: Run; fee: number }) {
  const { step, of, done, from, to, count, through, stopping } = run;
  const asked = step === 'confirm' && !through;
  const slow = useSlowOk(asked, run.partsDone);
  const last = step === 'confirm' && run.last;
  return (
    <div className="og-bar">
      <div className="grow" role="status">
        <b>
          {step === 'confirm'
            ? of === 1
              ? t('Publishing one title')
              : from === 1 && to === of
                ? tn(of, 'Publishing {n} title', 'Publishing {n} titles')
                : from === to
                  ? t('Publishing title {from} of {all}', {
                      from: num(from),
                      all: num(of),
                    })
                  : t('Publishing titles {from} to {to} of {all}', {
                      from: num(from),
                      to: num(to),
                      all: num(of),
                    })
            : step === 'room'
              ? t('Waiting for the network')
              : t('Reading your titles…')}
        </b>
        <small>
          {step === 'room'
            ? tc(
                'the network',
                'It confirms your earlier transactions first, which takes about a minute.'
              )
            : asked
              ? t('Waiting for your OK in {host} ({fee}).', {
                  host: HOST,
                  fee: qort(fee * count),
                })
              : step === 'confirm'
                ? t('{done} of {all} sent.', {
                    done: num(through),
                    all: num(count),
                  })
                : t('{done} of {all} are done.', {
                    done: num(done),
                    all: num(of),
                  })}
          {stopping && !last && ` ${t('Stops after these.')}`}
          {slow && ` ${slowOkHint()}`}
        </small>
        <Progress value={(run.partsDone + through) / run.parts} />
      </div>
      {!last && (
        <Button disabled={stopping || step === 'read'} onClick={stopAfterThese}>
          {step === 'room' ? t('Stop') : t('Stop after these')}
        </Button>
      )}
    </div>
  );
}

export function PublishBar({
  name,
  jobs,
  asked,
  showing,
  onShow,
}: {
  name: string;
  /** What is picked and can be published now. */
  jobs: readonly Job[];
  /** How many more Hub was asked about before this page was closed, and may still send. */
  asked: number;
  /** The list has just those now. */
  showing: boolean;
  onShow: () => void;
}) {
  const session = useSession();
  const fee = useUnitFee();
  const balance = useBalance(Boolean(session)).data;
  const run = useGenreRun((s) => s.run);
  const mine = run?.name === name ? run : null;
  if (mine?.step) return <Running run={mine} fee={fee} />;

  const end = mine?.end && !mine.seen ? ending(mine.end) : null;
  if (!jobs.length && !end && !asked) return null;
  // As many titles as the balance pays for.
  const pays =
    typeof balance === 'number' ? Math.floor(balance / fee + 1e-6) : Infinity;
  const now = resourcesOf(jobs) > pays ? payable(jobs, pays) : jobs;
  const asks = requestsOf(now);
  const fees = {
    fees: qort(fee * resourcesOf(now)),
    host: HOST,
    max: PER_REQUEST,
  };
  const cost =
    asks === 1
      ? t('{fees} in fees. {host} asks once.', fees)
      : asks === 2
        ? t(
            '{fees} in fees. {host} asks twice, {max} titles each at most.',
            fees
          )
        : tn(
            asks,
            '{fees} in fees. {host} asks {n} time, {max} titles each at most.',
            '{fees} in fees. {host} asks {n} times, {max} titles each at most.',
            fees
          );
  const elsewhere = Boolean(run?.step);
  return (
    <div className={clsx('og-bar', end && 'ended')}>
      <div className="grow" role="status">
        <b>
          {end
            ? end.title
            : jobs.length
              ? tn(jobs.length, '{n} title picked', '{n} titles picked')
              : tn(
                  asked,
                  '{n} title is still with {host}',
                  '{n} titles are still with {host}',
                  { host: HOST }
                )}
        </b>
        {end?.text && <small>{end.text}</small>}
        {asked > 0 && (
          <small>
            {end || jobs.length
              ? tn(
                  asked,
                  '{n} title is still with {host}. What it has not sent after 10 minutes can be published again.',
                  '{n} titles are still with {host}. What it has not sent after 10 minutes can be published again.',
                  { host: HOST }
                )
              : tc(
                  'Qortal Hub',
                  'It may still send them. What it has not sent after 10 minutes can be published again.'
                )}
          </small>
        )}
        {jobs.length > 0 && (
          <small>
            {elsewhere
              ? t('The titles of {name} are still being published.', {
                  name: run?.name ?? '',
                })
              : now === jobs
                ? cost
                : now.length
                  ? t(
                      'Your balance of {balance} pays for {some} of {all}: {cost}',
                      {
                        balance: qort(balance),
                        some: num(now.length),
                        all: num(jobs.length),
                        cost,
                      }
                    )
                  : t(
                      'Your balance of {balance} is not enough: each title costs {fee}.',
                      { balance: qort(balance), fee: qort(fee) }
                    )}
          </small>
        )}
      </div>
      {jobs.length > 0 && (
        <>
          {!showing && (
            <Button variant="ghost" onClick={onShow}>
              {jobs.length === 1
                ? tc('a title', 'Show it')
                : tc('titles', 'Show them')}
            </Button>
          )}
          <Button
            variant="primary"
            disabled={!now.length || elsewhere}
            onClick={() => void publish(name, now, session?.publicKey)}
          >
            {tn(
              now.length || jobs.length,
              'Publish {n} title',
              'Publish {n} titles'
            )}
          </Button>
        </>
      )}
      {end && (
        <IconButton label={t('Close')} onClick={endSeen}>
          <X />
        </IconButton>
      )}
    </div>
  );
}
