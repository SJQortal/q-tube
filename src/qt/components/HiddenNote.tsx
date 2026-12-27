import { EyeOff } from 'lucide-react';
import { HIDDEN_CHANNELS_PATH } from '../lib/hidden';
import { t, tn } from '../lib/i18n.ts';
import { Link } from '../lib/router';

/**
 * What a list holds from channels you hid is left out; this says how much, and where to show them
 * again. `what` is what is counted ("video", "items"); without it the channels themselves are.
 */
export function HiddenNote({ n, what }: { n: number; what?: 'video' | 'videos' | 'item' | 'items' }) {
  if (!n) return null;
  return (
    <p className="faint hidden-note">
      <EyeOff />{' '}
      {!what
        ? tn(n, '{n} channel you hid is not shown.', '{n} channels you hid are not shown.')
        : what === 'video' || what === 'videos'
          ? tn(n, '{n} video from channels you hid is not shown.', '{n} videos from channels you hid are not shown.')
          : tn(n, '{n} item from channels you hid is not shown.', '{n} items from channels you hid are not shown.')}{' '}
      <Link to={HIDDEN_CHANNELS_PATH}>{t('Hidden channels')}</Link>
    </p>
  );
}
