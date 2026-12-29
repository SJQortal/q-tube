// Who a publish goes out as: the name, with a switch to another of yours; or what is missing to have one.
import { AlertTriangle, Info } from 'lucide-react';
import { HOST } from '../../lib/core';
import { t } from '../../lib/i18n.ts';
import { useRecentNames, useSession } from '../../lib/queries';
import { noNameText, signIn } from '../../lib/service';
import { NameSwitch } from '../NameSwitch';

export function PublishAs({ name, onChange, disabled }: { name: string | null; onChange: (name: string) => void; disabled?: boolean }) {
  const session = useSession();
  const recent = useRecentNames();
  if (!session)
    return (
      <div className="pub-note info">
        <Info aria-hidden="true" />
        <div>
          {t('Sign in with {host} to publish.', { host: HOST })}{' '}
          <button type="button" className="pub-link" onClick={() => void signIn()}>
            {t('Sign in')}
          </button>
        </div>
      </div>
    );
  if (!name)
    return (
      <div className="pub-note warning">
        <AlertTriangle aria-hidden="true" />
        <div>{noNameText(t('Publishing needs a Qortal name. Register one in {host}, then come back.', { host: HOST }))}</div>
      </div>
    );
  return (
    <div className="pub-as">
      <span className="pub-as-label">{t('Publish as')}</span>
      <NameSwitch value={name} names={session.names} primary={session.primaryName} recent={recent} onChange={onChange} disabled={disabled} />
    </div>
  );
}
