import clsx from 'clsx';
import { NotebookText } from 'lucide-react';
import { useRef, useState } from 'react';
import { t, tc } from '../../lib/i18n.ts';
import { useSettings } from '../../lib/store';
import { useRunsPast } from '../../lib/useRunsPast';
import { RichText } from '../RichText';
import { Button } from '../ui';

/** So many lines at first. */
const LINES = 8;

/** What the publisher wrote about the episode in SubWire, where the description does not have it. */
export function ShowNotes({ text }: { text: string }) {
  const [open, setOpen] = useState(
    () => useSettings.getState().expandDescription
  );
  const body = useRef<HTMLDivElement>(null);
  const long = useRunsPast(body, LINES, text);
  return (
    <section
      className="pod-notes"
      aria-label={tc('noun, podcasts', 'Show notes')}
    >
      <h2>
        <NotebookText aria-hidden="true" /> {tc('noun, podcasts', 'Show notes')}
      </h2>
      <div className={clsx('pod-notes-text', long && !open && 'folded')}>
        <div ref={body}>
          <RichText text={text} mentions="known" />
        </div>
      </div>
      {long && (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t('Show less') : t('Show more')}
        </Button>
      )}
    </section>
  );
}
