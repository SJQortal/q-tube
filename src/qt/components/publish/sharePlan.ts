// What the "Also on Q-Share" part of the publish window asks for, and the shares it makes of it:
// songs with the files that were picked, videos by the ones Q-Tube publishes.
import {
  GENRES_MAX,
  INTERVIEW,
  MUSIC_VIDEO_GENRES,
  talkOf,
  type Filed,
  type VideoKind,
} from '../../lib/genres';
import { t } from '../../lib/i18n.ts';
import {
  descriptionHtml,
  fullText,
  type PlannedVideo,
} from '../../lib/publishVideo';
import {
  albumText,
  buildShare,
  cleanFileName,
  collectionIdentifier,
  isAlbumFiling,
  newCollection,
  SHARE_FILES_MAX,
  shareFiling,
  type ShareFile,
} from '../../lib/qshare.ts';
import { folderOf } from './folders';
import { isReadSong, isSong, type Item } from './items';
import { shareThumb } from './media';
import {
  seriesName,
  shareGroups,
  shareModes,
  trackNumbers,
  type ShareGroup,
  type ShareMode,
} from './shareGroups.ts';
import { plannedShare, type SharePlan } from './shareSend';

export interface ShareForm {
  on: boolean;
  /** null: the usual one. */
  mode: ShareMode | null;
  /** Typed titles, by the key of their group. */
  titles: Record<string, string>;
  /** 'none', 'new', or the identifier of one. */
  collection: string;
  /** What that one is called, kept for as long as the list is read. */
  collectionTitle: string;
  /** null: the suggested one. */
  newTitle: string | null;
  /** Chosen in this window: it goes along to another kind, which else has its own of the last time. */
  picked?: boolean;
}

type Grouped = Item & { folder: string | null };

export const groupsOf = (
  kind: VideoKind,
  items: readonly Item[],
  form: Pick<ShareForm, 'mode'>
): ShareGroup<Grouped>[] =>
  shareGroups(kind, items.map(inFolder), form.mode);

export const modesOf = (kind: VideoKind, items: readonly Item[]): ShareMode[] =>
  shareModes(kind, items.map(inFolder));

const inFolder = (i: Item): Grouped => ({ ...i, folder: folderOf(i.file) });

export const titleOf = {
  share: (g: ShareGroup, form: Pick<ShareForm, 'titles'>): string =>
    // One of a single file goes by that file's title, always.
    g.album || g.items.length > 1 ? (form.titles[g.key] ?? g.title) : g.title,
  collection: (
    kind: VideoKind,
    items: readonly Item[],
    form: Pick<ShareForm, 'newTitle'>
  ): string => form.newTitle ?? seriesName(kind, items.map(inFolder)),
};

/** What is missing before it can be shared. */
export const shareLacks = (
  kind: VideoKind,
  items: readonly Item[],
  form: ShareForm
): boolean =>
  form.on &&
  (groupsOf(kind, items, form).some((g) => !titleOf.share(g, form).trim()) ||
    (form.collection === 'new' &&
      !titleOf.collection(kind, items, form).trim()));

/** How many resources it publishes, for the fee. */
export function shareCount(
  kind: VideoKind,
  items: readonly Item[],
  form: ShareForm
): number {
  if (!form.on || !items.length) return 0;
  return (
    items.filter(isSong).length +
    groupsOf(kind, items, form).reduce(
      (n, g) => n + (g.items.some((i) => i.cover) ? 2 : 1),
      0
    ) +
    (form.collection === 'none' ? 0 : 1)
  );
}

const endingOf = (name: string): string =>
  /\.[a-z0-9]{1,5}$/i.exec(name)?.[0].toLowerCase() ?? '';

/** `videos`: what Q-Tube publishes of each item, in the same order. */
export async function planShares(o: {
  name: string;
  kind: VideoKind;
  filed: Filed;
  items: readonly Item[];
  videos: readonly PlannedVideo[];
  form: ShareForm;
}): Promise<SharePlan> {
  const { name, kind, filed, items, videos, form } = o;
  const styles = (filed.genres ?? []).slice(0, GENRES_MAX).flatMap((id) => {
    const g = MUSIC_VIDEO_GENRES.find((x) => x.id === id);
    return g ? [g.name] : [];
  });
  const talk = talkOf(filed);
  const groups = groupsOf(kind, items, form);
  const big = groups.find((g) => g.items.length > SHARE_FILES_MAX);
  if (big)
    throw new Error(
      t('A share on Q-Share takes {n} files at most. Make more than one of them.', {
        n: SHARE_FILES_MAX,
      })
    );
  const shares = await Promise.all(
    groups.map(async (g) => {
      const title = titleOf.share(g, form).trim();
      const numbers = g.album ? trackNumbers(g.items) : [];
      const files = g.items.map((it, i): ShareFile => {
        const named = (ending: string) =>
          `${[numbers[i], cleanFileName(it.title)].filter(Boolean).join(' ')}${ending}`;
        if (isReadSong(it))
          return { file: it.file, filename: named(endingOf(it.file.name)) };
        const v = videos[items.findIndex((x) => x.key === it.key)];
        return {
          ref: {
            filename: named(endingOf(it.file.name) || '.mp4'),
            identifier: v.identifier,
            name,
            service: 'VIDEO',
            mimetype: v.video.file?.type || 'video/mp4',
            size: v.video.file?.size ?? 0,
          },
        };
      });
      const filing = shareFiling(
        kind,
        { category: filed.category ?? null, genres: filed.genres },
        {
          sound: g.items.some(isReadSong),
          interview: talk.length === 1 && talk[0] === INTERVIEW,
        }
      );
      const own = g.items.length === 1 ? fullText(g.items[0].description) : '';
      const text = [
        isAlbumFiling(filing)
          ? albumText({
              title,
              tracks: g.items.filter(isReadSong).length,
              duration: g.items.reduce((n, i) => n + i.duration, 0),
              styles,
            })
          : '',
        own,
      ]
        .filter(Boolean)
        .join('\n');
      const pictured = g.items.find((i) => i.cover);
      const thumb =
        pictured &&
        (await shareThumb(
          // The picture in a song's file itself, not the thumbnail made of it.
          pictured.cover === pictured.ownCover && pictured.song?.cover
            ? pictured.song.cover
            : pictured.cover!
        ).catch(() => null));
      return plannedShare(
        buildShare({
          name,
          title,
          text,
          html: descriptionHtml(text),
          filing,
          files,
          thumb,
        }),
        pictured?.cover ?? null,
        g.items.length
      );
    })
  );
  const sound = items.filter(isReadSong).length;
  const newTitle = titleOf.collection(kind, items, form).trim();
  return {
    name,
    shares,
    collection:
      form.collection === 'none'
        ? null
        : form.collection === 'new'
          ? {
              isNew: true,
              identifier: collectionIdentifier(newTitle),
              title: newTitle,
              body: newCollection({
                title: newTitle,
                // Its look there, when most of it is one kind.
                space:
                  sound >= 0.6 * items.length
                    ? 'music'
                    : sound <= 0.4 * items.length
                      ? 'cinema'
                      : null,
                now: Date.now(),
              }),
            }
          : {
              isNew: false,
              identifier: form.collection,
              title: form.collectionTitle || form.collection,
              body: null,
            },
  };
}

// ---------------------------------------------------------------- kept for the next publish

const prefsKey = (kind: VideoKind) => `qt.publish.share.${kind}`;

/** On when it was the last time, with the collection of then when it is of the same name. */
export function loadShareForm(kind: VideoKind, name: string | null): ShareForm {
  const form: ShareForm = {
    on: false,
    mode: null,
    titles: {},
    collection: 'none',
    collectionTitle: '',
    newTitle: null,
  };
  try {
    const p = JSON.parse(localStorage.getItem(prefsKey(kind)) ?? 'null') as {
      name?: unknown;
      collection?: unknown;
      title?: unknown;
    } | null;
    if (!p) return form;
    form.on = true;
    if (name && p.name === name && typeof p.collection === 'string') {
      form.collection = p.collection;
      form.collectionTitle = String(p.title ?? '');
    }
  } catch {
    /* storage unavailable, or not ours */
  }
  return form;
}

export function saveShareForm(kind: VideoKind, plan: SharePlan | null): void {
  try {
    if (!plan) localStorage.removeItem(prefsKey(kind));
    else
      localStorage.setItem(
        prefsKey(kind),
        JSON.stringify({
          name: plan.name,
          collection: plan.collection?.identifier,
          title: plan.collection?.title,
        })
      );
  } catch {
    /* storage unavailable */
  }
}
