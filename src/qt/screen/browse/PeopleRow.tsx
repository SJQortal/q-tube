import { useEffect, useMemo, useState } from 'react';
import { t } from '../../lib/i18n.ts';
import { Link } from '../../lib/router';
import { screenPersonPath } from '../../lib/subscreen';
import type { MergedPerson } from '../../lib/subscreen/types/title';
import { CREDIT_ROLE_LABELS } from '../../lib/subscreen/utils/credits';
import { personNameKey } from '../../lib/subscreen/utils/personName';
import type { NamedPerson } from '../person/peopleNamed';
import { personLinkProps } from '../person/personLink';
import { Portrait } from '../person/Portrait';

/** The people the text names: first those this device knows, a moment later with the node's. */
function useNamed(q: string): NamedPerson[] {
  const [found, setFound] = useState<{ q: string; people: NamedPerson[] }>({ q: '', people: [] });
  useEffect(() => {
    let live = true;
    // Not for every letter while the name is being typed.
    const timer = window.setTimeout(() => {
      void import('../person/peopleNamed')
        .then(({ peopleNamed }) => {
          const { here, node } = peopleNamed(q);
          const show = (people: NamedPerson[]) => void (live && setFound({ q, people }));
          return here.then((p) => (p.length ? show(p) : undefined)).then(() => node.then(show));
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);
  return useMemo(() => {
    const key = personNameKey(q);
    // Typing on: those who still fit stay until the next answer.
    return found.q === q ? found.people : found.people.filter((p) => personNameKey(p.displayName).includes(key));
  }, [found, q]);
}

/** "Cast & crew" above the list when the search text names people: each opens their page. `people`: what the text search itself found, much later. */
export function PeopleRow({ q, people: later }: { q: string; people: MergedPerson[] }) {
  const named = useNamed(q.trim());
  const people = useMemo(() => {
    const there = new Set(named.map((p) => personNameKey(p.displayName)));
    return [...named, ...later.filter((p) => !there.has(personNameKey(p.displayName)))].slice(0, 24);
  }, [named, later]);
  if (!people.length) return null;
  return (
    <section className="shelf scr-row scr-people" aria-label={t('Cast and crew')}>
      <div className="shelf-head">
        <h2>{t('Cast & crew')}</h2>
      </div>
      <div className="scr-row-track">
        {people.map((p) => (
          <Link key={`${p.ref.name}/${p.ref.identifier}/${p.displayName}`} to={screenPersonPath(p)} className="scr-people-card" title={p.displayName} {...personLinkProps(p)}>
            <Portrait name={p.displayName} shape="round" />
            <span className="scr-people-name">{p.displayName}</span>
            {p.roles?.length ? <span className="scr-people-roles">{p.roles.slice(0, 2).map((r) => CREDIT_ROLE_LABELS[r] ?? r).join(' · ')}</span> : null}
          </Link>
        ))}
      </div>
    </section>
  );
}
