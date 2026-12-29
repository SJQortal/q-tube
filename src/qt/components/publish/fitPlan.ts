// Keeps every listing of a publish well under the 1 MiB public nodes take in one request.
import { CLIP_DOCUMENT_BUDGET } from '../../lib/hoverClip';
import { t } from '../../lib/i18n.ts';
import {
  DOCUMENT_BUDGET,
  playlistResource,
  type PlaylistChoice,
  type PublishPlan,
  type PublishResource,
  type VideoInput,
} from '../../lib/publishVideo';
import { framesBesideClip, SHRINK_STEPS, shrinkPicture } from './media';

const tooBig = (r: PublishResource, budget = DOCUMENT_BUDGET) =>
  (r.data64?.length ?? 0) > budget;

/** What `build` makes of `given`, its hover frames and then its thumbnail encoded smaller until it fits. */
export async function fitListing<
  T extends Pick<VideoInput, 'cover' | 'extracts'>,
  L extends { title: string; document: PublishResource },
>(build: (v: T) => L, given: T): Promise<L> {
  let made = build(given);
  for (let i = 0; tooBig(made.document); i++) {
    const step = SHRINK_STEPS[i];
    if (!step)
      throw new Error(
        t('The details of “{title}” are too large to publish. Choose a simpler thumbnail.', { title: made.title })
      );
    made = build({
      ...given,
      extracts: await Promise.all(
        given.extracts.map((x) => shrinkPicture(x, step.extract))
      ),
      cover: step.cover
        ? await shrinkPicture(given.cover, step.cover)
        : given.cover,
    });
  }
  return made;
}

/**
 * The plan with listings that fit. A video with a hover clip gets smaller hover frames beside it;
 * still too large, its clip goes first. Then, as without one, the hover frames and after them the
 * thumbnail are encoded smaller until it fits (from the pictures as first taken).
 */
export async function fitPlan(
  build: (videos: VideoInput[], playlist: PlaylistChoice) => PublishPlan,
  given: VideoInput[],
  playlist: PlaylistChoice
): Promise<PublishPlan> {
  const plain = given.map((v): VideoInput => ({ ...v, hoverClip: null }));
  const videos = await Promise.all(
    given.map(async (v, k) => {
      if (!v.hoverClip) return plain[k];
      // The clip is an extra: whatever is wrong here, the video goes without it.
      const extracts = await framesBesideClip(v.extracts).catch(() => null);
      return extracts ? { ...v, extracts } : plain[k];
    })
  );
  let plan = build(videos, playlist);
  for (let k = 0; k < videos.length; k++) {
    if (videos[k].hoverClip) {
      if (!tooBig(plan.videos[k].document, CLIP_DOCUMENT_BUDGET)) continue;
      videos[k] = plain[k];
      plan = build(videos, playlist);
    }
    if (tooBig(plan.videos[k].document))
      await fitListing((v) => {
        videos[k] = v;
        plan = build(videos, playlist);
        return plan.videos[k];
      }, plain[k]);
  }
  if (playlist.kind === 'new') {
    // A new playlist's picture is the first video's thumbnail.
    const original = playlist.cover;
    const sizes = SHRINK_STEPS.flatMap((s) => (s.cover ? [s.cover] : []));
    for (const size of sizes) {
      if (!tooBig(playlistResource(plan, plan.videos))) break;
      playlist = { ...playlist, cover: await shrinkPicture(original, size) };
      plan = build(videos, playlist);
    }
  }
  return plan;
}
