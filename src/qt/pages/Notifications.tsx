// Notifications: who liked, Super Liked or commented on what the account published, who answered
// its comments and Rev replies, and who mentioned it in a comment anywhere. Newest first, by day;
// likes of the same thing are one row. The rows are components/NoteList.tsx, which the list under
// the bell shows too.
import { CheckCheck, Settings as SettingsIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { NoteSections, NotesGate, noNotes, useNotesView } from '../components/NoteList';
import { SaveList } from '../components/SaveList';
import { Button } from '../components/ui';
import { timeAgo } from '../lib/format';
import { t, tn } from '../lib/i18n.ts';
import { checkNow, markAllRead, NOTIFY_SETTINGS_PATH } from '../lib/notify';
import { Link } from '../lib/router';
import { usePullRefresh } from '../lib/touchGestures';

export function NotificationsPage() {
  const v = useNotesView();
  const { names, state, checking, missed, unread } = v;
  usePullRefresh(checkNow, Boolean(v.session?.names.length && v.on));

  const head = (actions?: ReactNode) => (
    <div className="page-head notify-head">
      <div className="titles">
        <h1>{t('Notifications')}</h1>
        {names.length > 0 && (
          <p>
            {names.length === 1
              ? t('For {name}', { name: names[0] })
              : tn(names.length, 'For your {n} name', 'For your {n} names')}
          </p>
        )}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );

  if (noNotes(v))
    return (
      <>
        {head()}
        <SaveList />
        <NotesGate v={v} />
      </>
    );

  return (
    <>
      {head(
        <>
          <Button
            size="sm"
            icon={<CheckCheck />}
            disabled={!unread}
            onClick={markAllRead}
          >
            {t('Mark all read')}
          </Button>
          <Link
            to={NOTIFY_SETTINGS_PATH}
            className="icon-btn"
            aria-label={t('Notification settings')}
            data-tip={t('Settings')}
          >
            <SettingsIcon />
          </Link>
        </>
      )}
      <SaveList />
      <NoteSections v={v} />
      {state && (
        <p className="note-foot">
          {checking
            ? t('Checking…')
            : missed
              ? t('Your node did not answer')
              : state.lastCheck
                ? t('Checked {when}', { when: timeAgo(state.lastCheck) })
                : t('Not checked yet')}
          {' · '}
          <button
            type="button"
            className="link-btn"
            disabled={checking}
            onClick={() => void checkNow()}
          >
            {missed && !checking ? t('Try again') : t('Check now')}
          </button>
        </p>
      )}
    </>
  );
}
