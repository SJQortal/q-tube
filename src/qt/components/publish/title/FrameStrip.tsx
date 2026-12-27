// The hover snapshots Q-Tube shows for one file (Subscreen FrameStrip): progress while they are
// read, then the four frames (a tap uses one as the poster), or a warning when the browser cannot
// decode the file.
import { AlertTriangle } from 'lucide-react';
import { t } from '../../../lib/i18n.ts';
import type { VideoFrames } from '../../../lib/subscreen/utils/videoExtracts';
import type { TitlePort } from './port';

export function FrameStrip({ port, frames, onUseAsPoster }: { port: TitlePort; frames?: VideoFrames; onUseAsPoster?: (image: string) => void }) {
  if (!frames) return null;
  if (frames.status !== 'done') {
    const total = port.frames.FRAME_TOTAL;
    return (
      <div className="pt-frames-busy" role="status" aria-live="polite">
        <span>{frames.status === 'pending' ? t('Waiting to read snapshots…') : t('Reading snapshots…')}</span>
        <span className="pub-bar" aria-hidden="true">
          <span style={{ width: `${Math.round((frames.progress / total) * 100)}%` }} />
        </span>
      </div>
    );
  }
  if (!frames.readable) {
    return (
      <div className="pub-note warning">
        <AlertTriangle aria-hidden="true" />
        <div>{t('This browser could not read the video, so snapshots and runtime will be missing. It may not play in Hub either; MP4 with AV1 video and Opus sound works best.')}</div>
      </div>
    );
  }
  const meta = [port.media.formatDuration(frames.duration), port.media.formatQuality(frames.quality)].filter(Boolean).join(' · ');
  return (
    <div className="pt-frames">
      <div className="pt-frames-row">
        {frames.extracts.map((image, i) =>
          onUseAsPoster ? (
            <button key={i} type="button" className="pt-frame" aria-label={t('Use snapshot {n} as the poster', { n: i + 1 })} onClick={() => onUseAsPoster(image)}>
              <img src={image} alt="" />
            </button>
          ) : (
            <span key={i} className="pt-frame">
              <img src={image} alt="" />
            </span>
          ),
        )}
      </div>
      <span className="pt-frames-meta">{[meta, onUseAsPoster ? t('Tap a snapshot to use it as the poster') : ''].filter(Boolean).join(' · ')}</span>
    </div>
  );
}
