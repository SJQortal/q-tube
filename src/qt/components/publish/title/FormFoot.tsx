// The forms' footer: what is still missing, or a summary, and the Review button. Review opens
// only when nothing required is missing (title, file, a confirmed and valid year) and nothing
// holds it back (a poster still being prepared).
import { ClipboardCheck } from 'lucide-react';
import { listed, t, tc } from '../../../lib/i18n.ts';

export function FormFoot({ missing, blocked, summary, busy, onReview }: { missing: string[]; blocked?: string; summary: string; busy: boolean; onReview: () => void }) {
  const ready = !missing.length && !blocked && !busy;
  return (
    <footer className="pub-foot pt-foot">
      <div className="pub-foot-info" role="status" aria-live="polite">
        {missing.length || blocked ? <span className="pt-missing">{missing.length ? t('Add {things} to continue.', { things: listed(missing) }) : blocked}</span> : <span>{summary}</span>}
      </div>
      <div className="pub-foot-actions">
        <button type="button" className="btn btn-primary pub-go" disabled={!ready} aria-disabled={!ready} onClick={() => ready && onReview()}>
          <ClipboardCheck aria-hidden="true" />
          {tc('verb', 'Review')}
        </button>
      </div>
    </footer>
  );
}

/** While the form's code arrives (or when it did not), in the same body and footer. */
export function FormLoading({ failed, retry }: { failed: boolean; retry: () => void }) {
  return (
    <>
      <div className="pub-body pt-body pt-loading">
        {failed ? (
          <div className="pub-note danger" role="alert">
            <div>
              {t('The form could not be loaded.')}{' '}
              <button type="button" className="pub-link" onClick={retry}>
                {t('Try again')}
              </button>
            </div>
          </div>
        ) : (
          <p className="pub-hint pub-center" role="status">
            <span className="spinner" aria-hidden="true" /> {t('Loading…')}
          </p>
        )}
      </div>
      <FormFoot missing={[]} summary="" busy onReview={() => undefined} />
    </>
  );
}
