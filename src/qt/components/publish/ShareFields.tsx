// "Also on Q-Share" in the publish window: whether what is published is shared there too, as which
// shares (one for each album, usually), and in which collection of yours.
import clsx from 'clsx';
import { Disc3, Files, FolderHeart } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import type { VideoKind } from '../../lib/genres';
import { bytes } from '../../lib/format';
import { t, tn } from '../../lib/i18n.ts';
import { COLLECTION_TITLE_MAX, SHARE_TITLE_MAX } from '../../lib/qshare.ts';
import { ownCollections } from '../../lib/qshareCollections';
import '../../styles/publish-share.css';
import { isSong, type Item } from './items';
import type { ShareMode } from './shareGroups.ts';
import { groupsOf, modesOf, titleOf, type ShareForm } from './sharePlan';

const MODES: Record<ShareMode, () => string> = {
  album: () => t('One share for each album'),
  each: () => t('One share for each file'),
  all: () => t('All in one share'),
};

export function ShareFields({
  kind,
  items,
  name,
  form,
  onChange,
  showErrors,
}: {
  kind: VideoKind;
  /** Those that can be published. */
  items: Item[];
  name: string | null;
  form: ShareForm;
  onChange: (next: ShareForm) => void;
  showErrors: boolean;
}) {
  const ids = useId();
  const { on } = form;
  const songs = items.filter(isSong).length;
  const collections = useQuery({
    queryKey: ['qshare', 'collections', name],
    queryFn: () => ownCollections(name!),
    enabled: on && Boolean(name),
    staleTime: 2 * 60_000,
  });
  const set = (patch: Partial<ShareForm>) => onChange({ ...form, ...patch });
  const groups = on ? groupsOf(kind, items, form) : [];
  // A share of one file has the title of that file, which stands above.
  const named = groups.filter((g) => g.album || g.items.length > 1);
  const modes = modesOf(kind, items);
  const mode = form.mode && modes.includes(form.mode) ? form.mode : modes[0];
  const newTitle = titleOf.collection(kind, items, form);
  const newError =
    showErrors && form.collection === 'new' && !newTitle.trim()
      ? t('Name the new collection.')
      : null;
  return (
    <section className={clsx('pub-share', on && 'on')}>
      <div className="pub-share-head">
        <span className="pub-share-icon" aria-hidden="true">
          <FolderHeart />
        </span>
        <div className="pub-share-say">
          <span id={`${ids}-on`} className="pub-share-name">
            {t('Also on Q-Share')}
          </span>
          <span id={`${ids}-about`} className="pub-hint">
            {!songs
              ? t('Listed there too, to watch and download. Nothing is uploaded twice.')
              : kind === 'music'
                ? t('Shares the original files there too, as albums to play and download.')
                : t('Shares the original files there too, to play and download.')}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={on}
          aria-labelledby={`${ids}-on`}
          aria-describedby={`${ids}-about`}
          onClick={() => set({ on: !on })}
        />
      </div>
      {on && (
        <div className="pub-share-body">
          {modes.length > 1 && (
            <div className="pub-share-modes" role="group" aria-label={t('How to share them')}>
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="chip"
                  aria-pressed={m === mode}
                  onClick={() => set({ mode: m })}
                >
                  {MODES[m]()}
                </button>
              ))}
            </div>
          )}
          {named.length > 0 && (
            <ul className="pub-share-list">
              {named.map((g) => {
                const title = titleOf.share(g, form);
                const cover = g.items.find((i) => i.cover)?.cover;
                const bad = showErrors && !title.trim();
                const size = g.items.reduce((n, i) => n + i.file.size, 0);
                const n = g.items.length;
                return (
                  <li key={g.key}>
                    {cover ? (
                      <img className="pub-share-cover" src={cover} alt="" />
                    ) : (
                      <span className="pub-share-cover" aria-hidden="true">
                        {g.album ? <Disc3 /> : <Files />}
                      </span>
                    )}
                    <div className="pub-field">
                      <input
                        className={clsx('input', bad && 'invalid')}
                        value={title}
                        maxLength={SHARE_TITLE_MAX}
                        autoComplete="off"
                        aria-label={t('Title on Q-Share')}
                        placeholder={t('Title on Q-Share')}
                        aria-invalid={bad}
                        data-pub-invalid={bad ? 'true' : undefined}
                        onChange={(e) =>
                          set({
                            titles: {
                              ...form.titles,
                              [g.key]: e.target.value.replace(/[\r\n]+/g, ''),
                            },
                          })
                        }
                      />
                      {bad ? (
                        <p className="pub-error">{t('Give this share a title.')}</p>
                      ) : (
                        <span className="pub-hint">
                          {g.items.every(isSong) && kind === 'music'
                            ? tn(n, '{n} song', '{n} songs')
                            : tn(n, '{n} file', '{n} files')}{' '}
                          · {bytes(size)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="pub-share-into">
            <div className="pub-field">
              <label htmlFor={`${ids}-col`}>
                {t('Q-Share collection')}{' '}
                <span className="pub-optional">{t('optional')}</span>
              </label>
              <select
                id={`${ids}-col`}
                className="select"
                value={form.collection}
                onChange={(e) => set({ collection: e.target.value })}
              >
                <option value="none">{t('No collection')}</option>
                <option value="new">{t('New collection…')}</option>
                {/* The one of last time, before the list is there. */}
                {!collections.data &&
                  form.collection !== 'none' &&
                  form.collection !== 'new' && (
                    <option value={form.collection}>{form.collectionTitle}</option>
                  )}
                {(collections.data ?? []).length > 0 && (
                  <optgroup label={t('Your collections')}>
                    {(collections.data ?? []).map((c) => (
                      <option key={c.identifier} value={c.identifier}>
                        {c.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {collections.isLoading && (
                <p className="pub-hint">{t('Looking for your collections…')}</p>
              )}
              {collections.isError && (
                <p className="pub-hint">{t('Could not list your collections.')}</p>
              )}
            </div>
            {form.collection === 'new' && (
              <div className="pub-field">
                <label htmlFor={`${ids}-new`}>{t('Collection name')}</label>
                <input
                  id={`${ids}-new`}
                  className={clsx('input', newError && 'invalid')}
                  value={newTitle}
                  maxLength={COLLECTION_TITLE_MAX}
                  autoComplete="off"
                  aria-invalid={Boolean(newError)}
                  aria-describedby={newError ? `${ids}-new-err` : undefined}
                  data-pub-invalid={newError ? 'true' : undefined}
                  onChange={(e) =>
                    set({ newTitle: e.target.value.replace(/[\r\n]+/g, '') })
                  }
                />
                {newError && (
                  <p id={`${ids}-new-err`} className="pub-error">
                    {newError}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
