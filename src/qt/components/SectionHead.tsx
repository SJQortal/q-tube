import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../lib/i18n.ts';
import { goBack } from '../lib/router';
import { IconButton } from './ui';

/**
 * A full page's title with its row's icon. Its own Back is for wide screens with a mouse, where
 * the top bar has none (phones and tablets have the top bar's); `back={false}`: a page of the side
 * panel, which has none either.
 */
export function SectionHead({
  icon,
  title,
  sub,
  actions,
  iconClass = 'section-page-icon',
  back = true,
}: {
  icon: ReactNode;
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
  iconClass?: string;
  back?: boolean;
}) {
  return (
    <div className="page-head section-page-head">
      {back && (
        <IconButton
          className="section-back"
          label={t('Back')}
          onClick={() => goBack()}
        >
          <ArrowLeft />
        </IconButton>
      )}
      <div className="titles">
        <h1>
          <span className={iconClass} aria-hidden="true">
            {icon}
          </span>
          {title}
        </h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
