// The videos that may be podcasts, as far as the node was asked for them: the newest at once, the
// older ones page by page, and those with some words when somebody looks for them. What was read once
// is kept while Q-Tube is open. Pure, so it can be tested on its own.
import { videoKeyOf } from '../music/videoQueue.ts';
import type { PodcastRow } from './episodes.ts';
import {
  FILED_SEARCH,
  MORE_SEARCHES,
  PODCAST_SEARCHES,
  searchesFor,
  type RowSearch,
} from './searches.ts';

export interface RowPage<R> {
  rows: R[];
  /** When the last one was published that the node listed; null: none. */
  last: number | null;
  /** There can be more. */
  more: boolean;
}
export interface KnownRows<R> {
  /** The newest first. */
  rows: readonly R[];
  /** Every search has come to its end. */
  whole: boolean;
  /** Another number when newer ones came: what only adds older ones leaves it. */
  fresh: number;
}

type Row = PodcastRow & { v: { size?: number } };

/** So many at a time. */
const PAGE = 1500;
/** A video can reach the node some time after it was published. */
const LATE = 2 * 24 * 3600_000;

export function podcastRows<R extends Row>(
  /** Its rows are those that the searches of Podcasts find too (isAskedFor). `later`: behind what a page needs. */
  ask: (search: RowSearch, later: boolean) => Promise<RowPage<R>>
) {
  const rows = new Map<string, R>();
  /** The searches that go on, and from when: a page has the ones before that. */
  let left: { search: RowSearch; before: number }[] = [];
  let now: KnownRows<R> = { rows: [], whole: false, fresh: 0 };
  let begun = false;
  let step: Promise<KnownRows<R>> | null = null;

  /** One that did not change stays the same object, and is not read again. */
  function add(found: readonly R[]): boolean {
    let changed = false;
    for (const row of found) {
      const key = videoKeyOf(row.v);
      const old = rows.get(key);
      if (
        old &&
        old.v.created === row.v.created &&
        old.v.size === row.v.size &&
        old.v.title === row.v.title &&
        old.about === row.about
      )
        continue;
      rows.set(key, row);
      changed = true;
    }
    return changed;
  }
  function known(changed: boolean, newer: boolean): KnownRows<R> {
    const whole = begun && !left.length;
    if (changed || whole !== now.whole)
      now = {
        rows: changed
          ? [...rows.values()].sort((a, b) => b.v.created - a.v.created)
          : now.rows,
        whole,
        fresh: now.fresh + (changed && newer ? 1 : 0),
      };
    return now;
  }

  return {
    now: () => now,
    /** The newest: a few searches the first time, then only what came since. */
    async newest(): Promise<KnownRows<R>> {
      if (begun) {
        // (Everything since then: that is little, and one search instead of eleven.)
        const after = (now.rows[0]?.v.created ?? 0) - LATE;
        const pages = await Promise.all(
          [FILED_SEARCH, { after, limit: FILED_SEARCH.limit }].map((s) =>
            ask(s, false)
          )
        );
        return known(add(pages.flatMap((p) => p.rows)), true);
      }
      const pages = await Promise.all(
        PODCAST_SEARCHES.map((s) => ask(s, false))
      );
      if (!begun)
        left = [
          ...pages.flatMap(({ more, last }, i) =>
            more && last !== null
              ? [{ search: PODCAST_SEARCHES[i], before: last }]
              : []
          ),
          ...MORE_SEARCHES.map((search) => ({ search, before: Infinity })),
        ];
      begun = true;
      return known(add(pages.flatMap((p) => p.rows)), true);
    },
    /**
     * One page more, of the search that is behind the others: so the list grows from the newest to the
     * oldest. The same page for all that ask while it is on its way.
     */
    older(): Promise<KnownRows<R>> {
      step ??= (async () => {
        const next = left.reduce<(typeof left)[0] | null>(
          (a, b) => (a && a.before >= b.before ? a : b),
          null
        );
        if (!begun || !next) return now;
        const { search, before } = next;
        const { rows, last, more } = await ask(
          {
            ...search,
            limit: PAGE,
            // (Others can have been published in the same moment.)
            ...(before < Infinity && { before: before + 1 }),
          },
          true
        );
        left = left.flatMap((x) =>
          x !== next
            ? x
            : more && last !== null && last < before
              ? { search, before: last }
              : []
        );
        return known(add(rows), false);
      })().finally(() => {
        step = null;
      });
      return step;
    },
    /** Those with these words, however old. False when there are too many for one answer. */
    async withWords(words: string): Promise<boolean> {
      const pages = await Promise.all(
        searchesFor(words).map((s) => ask(s, false))
      );
      known(add(pages.flatMap((p) => p.rows)), false);
      return pages.length > 0 && !pages[0].more;
    },
  };
}
