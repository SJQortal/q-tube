import { Hand, Keyboard } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { t, tc } from '../lib/i18n.ts';
import '../styles/player-keys-list.css';
import { T } from './T';
import { Modal } from './ui';

// The player's keys and gestures in one window (Shift+? on the player, its right-click menu, or
// Settings, which is the way in on a phone). Loaded the first time it opens.

type Row = [keys: ReactNode, what: ReactNode];

const k = (...keys: string[]) =>
  keys.map((x, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <kbd>{x}</kbd>
    </Fragment>
  ));
const or = (a: ReactNode, b: ReactNode) => <T text="{keys} <s>or</s> {others}" tags={{ s: (x) => <span className="faint">{x}</span> }} vars={{ keys: a, others: b }} />;
const ctrl = (key: string) => t('Ctrl + {key}', { key });
const shift = (key: string) => t('Shift + {key}', { key });

/** `gestures`: opened on a touch screen (from Settings), so its gestures come first. Shift+? and the right-click menu are a keyboard's and a mouse's. */
export default function PlayerKeys({ step, gestures = false, onClose }: { step: number; gestures?: boolean; onClose: () => void }) {
  const sections: [string, Row[]][] = [
    [
      t('Play and seek'),
      [
        [or(k('k'), k(tc('key', 'Space'))), t('Play or pause')],
        [k('j', 'l'), t('Back or forward {n} s', { n: step })],
        [k('←', '→'), t('Back or forward {n} s', { n: 5 })],
        [k(',', '.'), t('One frame back or forward (pauses the video)')],
        [k(tc('key', 'Home'), tc('key', 'End')), t('The start or the end')],
        [k('0–9'), t('Jump to 0 % … 90 % of the video')],
        [k(ctrl('←'), ctrl('→')), t('The previous or next chapter (when the description lists chapters)')],
        [k(ctrl('Z')), t('Back to where you were before a jump (while its mark shows)')],
      ],
    ],
    [
      t('Speed'),
      [
        [or(k('<', '>'), k(shift(','), shift('.'))), t('Slower or faster, in 0.25× steps from 0.25× to 4×')],
        [null, t('The speed button has 3× and 4×, and Custom for any speed in 0.05× steps')],
      ],
    ],
    [
      t('Videos'),
      [
        [k(shift('N')), t('The next video (in a playlist, or Up next)')],
        [k(shift('P')), t('The previous video in a playlist')],
        [or(k('/'), k(ctrl('K'))), tc('verb', 'Search')],
        [k(shift('?')), t('This list')],
        [null, t('A link with t=1m30s (or t=90, t=1:30) opens the video at that moment')],
        [null, t('Show transcript, at the end of the description, opens beside the player (or right under it) and lists what is said: a line plays from there, and it has its own search')],
      ],
    ],
    [
      t('Sound and view'),
      [
        [k('m'), t('Mute or unmute')],
        [k('↑', '↓'), t('Volume up or down 5 % (click the player first, or in full screen)')],
        [k('f'), t('Full screen')],
        [k('t'), t('Theater mode')],
        [k('i'), t('Mini player (i again opens the video)')],
        [k('c'), t('Subtitles on or off')],
        [k(shift('C')), t('The subtitles menu')],
        [k('+', '-'), t('Bigger or smaller subtitles')],
        [k(tc('key', 'Esc')), t('Closes a menu')],
      ],
    ],
    [
      t('Mouse and touch'),
      [
        [t('Click, double click'), t('Play or pause; full screen')],
        [t('Right-click the video'), t('Loop, copy its link (also at this moment), picture in picture, this list')],
        [or(k(tc('key', 'Menu')), k(shift('F10'))), t('The same menu, once the player was clicked')],
        [t('Press and hold the video'), t('2× speed until you let go')],
        [t('Drag the seek bar, then move up'), t('Finer seeking, finer still higher up')],
        [t('Double-tap the left or right side'), t('Back or forward {n} s; more taps skip further', { n: step })],
        [t('Double-tap the middle'), t('Full screen')],
        [t('Drag the video down (phones and tablets)'), t('Mini player')],
      ],
    ],
  ];
  if (gestures) sections.unshift(...sections.splice(sections.length - 1));
  return (
    <Modal open onClose={onClose} title={gestures ? t('Player gestures and keys') : t('Keyboard shortcuts')} icon={gestures ? <Hand /> : <Keyboard />} wide>
      <div className="qp-keys">
        {sections.map(([title, rows]) => (
          <section key={title}>
            <h3>{title}</h3>
            <dl>
              {rows.map(([keys, what], i) => (
                <div key={i} className={keys == null ? 'note' : undefined}>
                  {keys != null && <dt>{keys}</dt>}
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
