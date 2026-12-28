// The Publish button's menu: Video, Movie, TV Series, Rev, Podcast and Music as tiles with an icon of
// their own, on every page in this order. A popover under the top bar's button; on phones a panel above the bottom bar, over a shade.
import { Clapperboard, Film, Mic, Music, Tv, Video } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { FiledKind } from '../lib/genres';
import { msg, t, tc, tr } from '../lib/i18n.ts';
import { openQuickRev } from '../lib/rev';
import { useUi } from '../lib/store';
import '../styles/publish-menu.css';
import { Menu } from './ui';

type Kind = 'rev' | FiledKind;

const KINDS: { id: Kind; label: () => string; hint: string; icon: typeof Video }[] = [
  { id: 'video', label: () => t('Video'), hint: msg('For your channel'), icon: Video },
  { id: 'movie', label: () => t('Movie'), hint: msg('With poster and genre'), icon: Film },
  { id: 'series', label: () => tc('one series', 'TV Series'), hint: msg('Seasons and episodes'), icon: Tv },
  { id: 'rev', label: () => 'Rev', hint: msg('Short and vertical'), icon: Clapperboard },
  { id: 'podcast', label: () => t('Podcast'), hint: msg('Talks and interviews'), icon: Mic },
  { id: 'music', label: () => t('Music'), hint: msg('Songs, music videos and concerts'), icon: Music },
];
const COLS = 3;

/** Arrow keys move over the tiles as they lie (three in a row); Home, End and Tab are the menu's. */
function onGridKey(e: KeyboardEvent<HTMLDivElement>) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key];
  if (!step) return;
  const tiles = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const at = tiles.indexOf(document.activeElement as HTMLElement);
  e.preventDefault();
  e.stopPropagation();
  tiles[at < 0 ? 0 : (at + step + tiles.length) % tiles.length]?.focus({ preventScroll: true });
}

export function PublishMenu({ trigger, up }: { trigger: (toggle: () => void, open: boolean) => ReactNode; up?: boolean }) {
  const openStudio = useUi((s) => s.openStudio);
  const pick = (kind: Kind) => {
    if (kind === 'rev') openQuickRev();
    else openStudio({ kind: 'upload', type: kind });
  };
  return (
    <Menu trigger={trigger} up={up} align={up ? 'center' : 'right'} className="publish-menu" label={t('Publish')}>
      {(close) => (
        <>
          {/* Phones: a tap beside the panel only closes it. */}
          <div className="publish-shade" aria-hidden="true" onClick={close} />
          <div className="publish-panel" role="none">
            <div className="publish-title" aria-hidden="true">
              {t('What do you want to publish?')}
            </div>
            <div className="publish-tiles" role="none" onKeyDown={onGridKey}>
              {KINDS.map(({ id, label, hint, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="publish-tile"
                  data-kind={id}
                  onClick={() => {
                    close();
                    pick(id);
                  }}
                >
                  <span className="publish-icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <span className="publish-label">{label()}</span>
                  <span className="publish-hint">{tr(hint)}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </Menu>
  );
}
