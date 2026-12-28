import { useEffect, useRef, useState } from 'react';
import { t } from '../lib/i18n.ts';
import { writingOnPage } from '../lib/store';
import { Button } from './ui';

/** An unavailable entry is skipped after this long. */
const SKIP_AFTER_S = 6;

/** "Skipping unavailable video · Cancel", counting down over the player. `sound`: it is an episode of only sound. */
export function SkipNotice({ sound, onSkip, onCancel }: { sound: boolean; onSkip: () => void; onCancel: () => void }) {
  const [left, setLeft] = useState(SKIP_AFTER_S);
  const skip = useRef(onSkip);
  const cancel = useRef(onCancel);
  useEffect(() => {
    skip.current = onSkip;
    cancel.current = onCancel;
  });
  useEffect(() => {
    // As at the end of a video: a comment being written holds the count (the next entry would put
    // its comments in place of these), and once it is posted or left the playlist waits.
    let wrote = false;
    const timer = window.setInterval(() => {
      if (writingOnPage()) {
        wrote = true;
        setLeft(SKIP_AFTER_S);
      } else if (wrote) {
        clearInterval(timer);
        cancel.current();
      } else setLeft((n) => n - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left <= 0) skip.current();
  }, [left]);
  return (
    <div className="pl-skip" role="status">
      {sound ? (
        <span>{left > 0 ? t('Skipping unavailable episode in {seconds}', { seconds: left }) : t('Skipping unavailable episode…')}</span>
      ) : (
        <span>{left > 0 ? t('Skipping unavailable video in {seconds}', { seconds: left }) : t('Skipping unavailable video…')}</span>
      )}
      <Button size="sm" variant="ghost" onClick={onCancel}>
        {t('Cancel')}
      </Button>
    </div>
  );
}
