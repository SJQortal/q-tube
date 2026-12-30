// A publish window that becomes another kind (Video, Movie, TV Series, Music, Podcast) takes along
// what was picked and typed: the files, title, description, genres and picture, and between a movie
// and a series also the year, trailer and cast & crew. What only the kind left behind has (a playlist,
// the episodes' numbers, a collection) waits here and is back when that kind is chosen again.
//
// Music and Podcast are the Video window with categories of their own: between those three only the
// categories change (changeFilings), and each has its own back when it is chosen again. What is there
// is what was picked in this window; what was picked the last time only fills a kind that nothing was
// picked for.
// Pure (no page, no node), so scripts/test-publish-kinds.mjs tests it on its own.
import {
  chosenGenres,
  filedAs,
  filedAsKind,
  filedBy,
  filedKind,
  filedWith,
  oldChoice,
  pickedGenres,
  talkOf,
  type Filed,
  type FiledKind,
  type VideoKind,
} from '../../lib/genres.ts';
import type { PublishDraft } from '../../lib/subscreen/types/publish';
import type { Item } from './items';
import type { ShareForm } from './sharePlan';

export type PublishKind = FiledKind;

/** The kinds that are published in the Video window. */
export const isVideoKind = (kind: string | null): kind is VideoKind =>
  kind === 'video' || kind === 'music' || kind === 'podcast';

/** What a page is about: Publish opened from Music starts with music. */
export const publishKindAt = (path: string): VideoKind =>
  /^\/music(\/|$)/.test(path)
    ? 'music'
    : /^\/podcasts?(\/|$)/.test(path)
      ? 'podcast'
      : 'video';

/** What was picked last, as whatever kind that was, and what the kind that is open now began with. */
interface Trip {
  picked?: Filed;
  began?: Filed;
}

/** The categories or genres of each kind it has been so far. */
export interface Filings extends Partial<Record<FiledKind, Filed>>, Trip {}

/** A picked video as every kind of window knows it. */
export interface CarriedVideo {
  file: File;
  title: string;
  description: string;
  cover: string | null;
  /** A song: no movie and no episode. */
  song?: boolean;
  /** The title is only the file's name, the picture only a moment of the video: nobody chose them. */
  made?: { title: boolean; cover: boolean };
}

/** What only the Video window has (as Music and Podcast too). */
export interface VideoForm {
  items: Item[];
  filings: Filings;
  /** "Add to a playlist": none, new, or one of `owner`'s by its identifier. */
  playlist: string;
  owner: string | null;
  plTitle: string;
  plDesc: string;
  /** "Also on Q-Share", once something was chosen there. */
  share?: ShareForm;
}

/** The Movie or TV Series window's form. */
export interface TitleForm {
  draft: PublishDraft;
  /** The draft kept from an earlier visit was continued or dropped (or there was none). */
  answered: boolean;
  /** Whose draft that was: another name has one of its own. */
  owner?: string | null;
  /** The title is a file's name, nobody typed it: a season and episode in it can go. */
  fileTitle?: boolean;
}

/** What a window opens with after a change of kind. */
export interface PublishForms extends Trip {
  /** The name to publish as. */
  name: string | null;
  /** The kind was chosen among the genres: their list opens again. */
  openGenres: boolean;
  videos: CarriedVideo[];
  /** Songs that were picked. In a movie or a series they wait here for a kind that takes them. */
  songs?: CarriedVideo[];
  video?: VideoForm;
  movie?: TitleForm;
  series?: TitleForm;
}

/** The choice for Q-Share as it is for a name: a collection that is there belongs to one. */
const shareOf = (
  { share, owner }: Pick<VideoForm, 'share' | 'owner'>,
  name: string | null
): Pick<VideoForm, 'share'> =>
  !share
    ? {}
    : owner === name || share.collection === 'new'
      ? { share }
      : { share: { ...share, collection: 'none', collectionTitle: '' } };

/** Another name was picked in the window: the one it came with does not come back. */
export const withoutName = (forms: PublishForms | null): PublishForms | null =>
  forms && { ...forms, name: null };

/** The window for a video that is on QDN already takes its place: the picked files do not come back. */
export const withoutFiles = (
  forms: PublishForms | null
): PublishForms | null =>
  forms && {
    ...forms,
    videos: [],
    songs: undefined,
    video: forms.video && { ...forms.video, items: [] },
  };

/** What the window says when it is left. */
export type LeftForm = Pick<PublishForms, 'name' | 'openGenres'> &
  (
    | { kind: VideoKind; videos: CarriedVideo[]; form: VideoForm }
    | {
        kind: 'movie' | 'series';
        form: TitleForm;
        /** The videos it was opened with are not episodes yet: they are not taken out, only not in. */
        waiting?: boolean;
      }
    /**
     * Nothing goes along: it was published, or given up. `songs`: only the ones that waited, which
     * were not in what was published.
     */
    | { kind: null; songs?: boolean }
  );

export const emptyDraft = (kind: 'movie' | 'series'): PublishDraft => ({
  kind,
  title: '',
  description: '',
  category: kind === 'movie' ? 1 : 2,
  episodes: [],
  credits: [],
});

const draftFiled = (d: PublishDraft): Filed =>
  d.genres?.length
    ? filedAs(d.kind, d.genres)
    : { category: d.kind === 'movie' ? 1 : 2, subcategory: d.subcategory };

const sameGenres = (a: Filed, b: Filed) =>
  chosenGenres(a).join() === chosenGenres(b).join();

/**
 * The genres for another kind. The ones it had before are back while the kind in between did not
 * change them: a video's "Qortal" is no movie genre, and is not lost on the way there and back.
 */
export function filedOn(kind: PublishKind, left: Filed, before?: Filed): Filed {
  if (before && sameGenres(filedAsKind(before, filedKind(left)), left))
    return before;
  const next = filedAsKind(left, kind);
  if (!before) return next;
  // Kinds of music say no more than Music elsewhere: no reason to lose what was picked there.
  if (filedKind(left) === 'music' && chosenGenres(before).length) return before;
  // None of the new ones exists here: the ones chosen here stay, rather than nothing.
  if (chosenGenres(left).length && !chosenGenres(next).length) return before;
  // An interview stays one about something else.
  return kind === 'podcast'
    ? filedAs(kind, [...chosenGenres(next), ...talkOf(before)])
    : next;
}

/** What a filing says, without what its kind says by itself. */
const told = (v: Filed): string => oldChoice(v)?.name ?? chosenGenres(v).join();

/**
 * What was picked last, now that a kind is left with these. One that nothing was changed in does not
 * count: what it has is from another kind, or from the last time.
 */
function pickedLast(left: Filed, { picked, began }: Trip): Filed | undefined {
  if (told(left) === told(began ?? {})) return picked;
  // Plain Music is what every music video is: it says nothing about another kind.
  if (filedKind(left) === 'music' && !chosenGenres(left).length)
    return picked && filedKind(picked) !== 'music' ? picked : undefined;
  return left;
}

/**
 * What a kind has when it is chosen. Its own from before (`own`) stays, unless the last pick of all
 * was made in the kind that is left. One that was not open yet has what goes along, else `last`: what
 * was picked for it before this window. Undefined when there is nothing.
 */
function filingFor(
  kind: PublishKind,
  left: Filed,
  picked: Filed | undefined,
  own?: Filed,
  last?: Filed
): Filed | undefined {
  if (own)
    return picked && filedKind(picked) === filedKind(left)
      ? filedOn(kind, left, own)
      : own;
  // Nothing was picked at all: the last time's for this kind, or else what the one that is left shows.
  const from = picked ?? left;
  if (last && told(last) && (!picked || filedKind(picked) === 'music'))
    return last;
  const next = filedAsKind(from, kind);
  const chosen = chosenGenres(next);
  if (!chosen.length) return last;
  return kind === 'podcast' && last
    ? filedWith(next, kind, chosen, talkOf(last))
    : next;
}

/** What the Video window opens with. `last`: what was picked for that kind before this window. */
export function openFilings(
  forms: PublishForms | null | undefined,
  kind: VideoKind,
  last: Filed
): Filings {
  const before = forms?.video?.filings;
  const now = before?.[kind] ?? last;
  return { ...before, [kind]: now, began: now, picked: forms?.picked };
}

/**
 * From one kind to another in the same form. `last`: what was picked for that one before this window.
 * `by`: the category it was chosen by, in the list of a video.
 */
export function changeFilings(
  filings: Filings,
  from: FiledKind,
  to: FiledKind,
  last?: Filed,
  by?: number
): Filings {
  const left = filings[from] ?? {};
  const picked = pickedLast(left, filings);
  let own = filings[to];
  // What only the last time says does not go with the one picked now.
  if (by !== undefined && own && last && told(own) === told(last))
    own = undefined;
  const now =
    filingFor(to, left, picked, own, by === undefined ? last : undefined) ??
    filedAs(to, []);
  return {
    ...filings,
    [to]: by === undefined ? now : filedBy(now, by),
    began: now,
    picked,
  };
}

const plainTitle = (file: File) => file.name.replace(/\.[^.\s]{2,4}$/, '');

/** The picked videos after a movie or a series was edited, with what was said about each before. */
function videosOf(d: PublishDraft, before: CarriedVideo[]): CarriedVideo[] {
  const known = (file: File) =>
    before.find((v) => v.file === file) ?? {
      file,
      title: plainTitle(file),
      description: '',
      cover: null,
    };
  if (d.kind === 'series') {
    // In the order they were picked, not the episodes'; those added since come last.
    const at = (file: File) => before.findIndex((v) => v.file === file) >>> 0;
    return d.episodes
      .map((e) => known(e.file))
      .sort((a, b) => at(a.file) - at(b.file));
  }
  // A movie is one video; the others that were picked wait for another kind.
  const others = before.slice(1).filter((v) => v.file !== d.file);
  if (!d.file) return others;
  const first = known(d.file);
  return [
    {
      ...first,
      title: d.title.trim() || first.title,
      description: d.description,
      ...(first.made && d.title.trim() && d.title.trim() !== first.title
        ? { made: { ...first.made, title: false } }
        : {}),
    },
    ...others,
  ];
}

function draftOn(
  kind: 'movie' | 'series',
  kept: PublishDraft | undefined,
  left: PublishDraft | null,
  /** Its genres, unless they are the ones it has. */
  filed: Filed | null,
  videos: CarriedVideo[],
  before: CarriedVideo[]
): PublishDraft {
  const base = kept ?? emptyDraft(kind);
  const first = videos[0];
  // Episodes that join a series on QDN take its details over: those belong to that series alone.
  const apart = Boolean(base.addTo || left?.addTo);
  const frames = (file: File) =>
    [left, kept]
      .map((d) =>
        d?.file === file
          ? d.movieFrames
          : d?.episodes.find((e) => e.file === file)?.frames
      )
      .find((f) => f?.status === 'done');
  const next: PublishDraft = { ...base };
  if (!base.addTo && filed) {
    const genres = pickedGenres(filed);
    next.genres = genres.length ? genres : undefined;
    next.subcategory = undefined;
  }
  if (left && !apart) {
    next.description = left.description;
    next.year = left.year;
    next.coverImage = left.coverImage;
    next.credits = left.credits;
    next.trailer = left.trailer;
  }
  if (kind === 'series') {
    if (!apart) next.title = base.title || left?.title || '';
    if (!left && !base.addTo && videos.length === 1)
      next.description = first.description || base.description;
    next.episodes = base.episodes.filter((e) =>
      videos.some((v) => v.file === e.file)
    );
    return next;
  }
  next.title = first?.title || (left && !apart ? left.title : '') || base.title;
  if (!left && first) {
    next.description = first.description;
    // A poster chosen for the movie stays; the video's own picture follows the video.
    const was = before.find((v) => v.file === first.file)?.cover;
    if (!base.coverImage || base.coverImage === was)
      next.coverImage = first.cover ?? undefined;
  }
  next.file = first?.file;
  next.movieFrames = first && frames(first.file);
  return next;
}

/** What the window of kind `to` opens with. */
export function changeKind(
  before: PublishForms | null,
  left: LeftForm,
  to: PublishKind
): PublishForms {
  const next: PublishForms = {
    name: left.name,
    openGenres: left.openGenres,
    videos: [],
  };
  if (left.kind === null) {
    const { songs, video } = before ?? {};
    if (left.songs && songs && video) {
      // As they were left. A playlist belongs to one name.
      const same = video.playlist === 'new' || video.owner === left.name;
      next.video = same
        ? video
        : {
            ...video,
            playlist: 'none',
            owner: left.name,
            ...shareOf(video, left.name),
          };
      if (isVideoKind(to)) next.videos = songs;
      else next.songs = songs;
    }
    return next;
  }
  const known = before?.videos ?? [];
  Object.assign(next, {
    video: before?.video,
    movie: before?.movie,
    series: before?.series,
  });
  if ('videos' in left) {
    next.video = left.form;
    next.videos = left.videos;
  } else {
    next[left.kind] = { ...left.form, owner: left.name };
    const now = videosOf(left.form.draft, known);
    next.videos = left.waiting
      ? [...known, ...now.filter((v) => !known.some((k) => k.file === v.file))]
      : now;
  }
  const picks = [...next.videos, ...(before?.songs ?? [])];
  const songs = picks.filter((v) => v.song);
  if (songs.length) {
    // In the order they were picked, once they are back.
    const at = (v: CarriedVideo) =>
      (next.video?.items ?? []).findIndex((it) => it.file === v.file) >>> 0;
    next.videos = isVideoKind(to)
      ? picks.sort((a, b) => at(a) - at(b))
      : picks.filter((v) => !v.song);
    if (!isVideoKind(to)) next.songs = songs;
  }
  const filed =
    'videos' in left
      ? (left.form.filings[left.kind] ?? {})
      : draftFiled(left.form.draft);
  const trip = 'videos' in left ? left.form.filings : (before ?? {});
  // The genres of a series that episodes join are that series' own.
  const isJoined = !('videos' in left) && Boolean(left.form.draft.addTo);
  const picked = isJoined ? trip.picked : pickedLast(filed, trip);
  next.picked = picked;
  if (isVideoKind(to)) {
    const v = next.video;
    // A playlist belongs to one name.
    const same = v && (v.playlist === 'new' || v.owner === left.name);
    next.video = {
      items: v?.items ?? [],
      // Without one for this kind nothing was picked for it, and the last time's fill it (openFilings).
      filings: {
        ...v?.filings,
        [to]: picked
          ? filingFor(to, filed, picked, v?.filings[to])
          : v?.filings[to],
      },
      playlist: same ? v.playlist : 'none',
      owner: left.name,
      plTitle: v?.plTitle ?? '',
      plDesc: v?.plDesc ?? '',
      ...(v && shareOf(v, left.name)),
    };
  } else {
    const kept = before?.[to];
    const leftDraft = 'videos' in left ? null : left.form.draft;
    const own = kept && draftFiled(kept.draft);
    const genres = filingFor(to, filed, picked, own) ?? {};
    next[to] = {
      draft: draftOn(
        to,
        kept?.draft,
        leftDraft,
        genres === own ? null : genres,
        next.videos,
        known
      ),
      answered: Boolean(kept?.answered && kept.owner === left.name),
      owner: left.name,
      fileTitle:
        to === 'series' &&
        !kept?.draft.title &&
        left.kind === 'movie' &&
        Boolean(left.form.fileTitle),
    };
    next.began = draftFiled(next[to].draft);
  }
  return next;
}

/** The form without what the app put in it by itself: a title from a file's name, a video's own picture. */
export function typedOnly(
  d: PublishDraft,
  videos: CarriedVideo[],
  namedByFile: (d: PublishDraft, file: File) => boolean
): PublishDraft {
  const files = [d.file, ...d.episodes.map((e) => e.file)];
  const title =
    files.some((f) => f && namedByFile(d, f)) ||
    videos.some((v) => v.made?.title && v.title === d.title);
  const cover = videos.some((v) => v.made?.cover && v.cover === d.coverImage);
  return {
    ...d,
    title: title ? '' : d.title,
    coverImage: cover ? undefined : d.coverImage,
  };
}

/** Something typed that the other kinds of window do not take along: worth a draft on this device. */
export const hasOwnDetails = (
  d: PublishDraft,
  videos: CarriedVideo[],
  /** The kind it becomes: a video takes the texts of a movie with a file, not of a series. */
  to?: PublishKind,
  /** The draft without what the app put in it (typedOnly). */
  typed = d
): boolean =>
  Boolean(
    (isVideoKind(to ?? null) &&
      (d.kind === 'series' || !d.file) &&
      (typed.title.trim() ||
        (d.description.trim() &&
          !videos.some((v) => v.description === d.description)))) ||
    d.year ||
    d.addTo ||
    d.collection ||
    (d.credits ?? []).some((c) => c.displayName.trim()) ||
    (d.coverImage && !videos.some((v) => v.cover === d.coverImage))
  );
