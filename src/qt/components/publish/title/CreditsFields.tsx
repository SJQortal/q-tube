// Cast & crew of a title being published (Subscreen PublishCreditsFields): one entry row to add
// people, the added ones as chips grouped by role; a tap on a chip edits it.
import clsx from 'clsx';
import { X } from 'lucide-react';
import { useState } from 'react';
import { t, tr } from '../../../lib/i18n.ts';
import type { CreditDraft } from '../../../lib/subscreen/types/publish';
import { CREDIT_ROLES, type CreditEntry } from '../../../lib/subscreen/types/title';
import { Avatar } from '../../ui';
import { CreditEntryRow, type CreditEntryValue } from './CreditEntryRow';
import type { TitlePort } from './port';

function asEntry(d: CreditDraft): CreditEntry {
  return { personRef: d.personRef ?? { name: '', identifier: '', service: 'DOCUMENT' }, role: d.role, displayName: d.displayName, character: d.character };
}

const draftLabel = (c: CreditDraft) => (c.role === 'actor' && c.character ? t('{name} as {character}', { name: c.displayName, character: c.character }) : c.displayName);

function alreadyAdded({ displayName: name, role }: CreditDraft): string {
  switch (role) {
    case 'actor':
      return t('{name} is already added as actor.', { name });
    case 'director':
      return t('{name} is already added as director.', { name });
    case 'writer':
      return t('{name} is already added as writer.', { name });
    case 'producer':
      return t('{name} is already added as producer.', { name });
    case 'composer':
      return t('{name} is already added as composer.', { name });
    case 'cinematographer':
      return t('{name} is already added as cinematographer.', { name });
    case 'editor':
      return t('{name} is already added as editor.', { name });
  }
}

export function CreditsFields({ port, credits, disabled, onChange }: { port: TitlePort; credits: CreditDraft[]; disabled?: boolean; onChange: (credits: CreditDraft[]) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const current = editing !== null ? credits[editing] : undefined;
  const key = (c: Pick<CreditDraft, 'role' | 'displayName'>) => `${c.role}:${port.people.personNameKey(c.displayName)}`;

  const toDraft = (v: CreditEntryValue): CreditDraft => ({
    displayName: v.displayName,
    role: v.role,
    character: v.role === 'actor' ? v.character : undefined,
    personRef: v.person?.ref,
  });
  const remember = (v: CreditEntryValue) => {
    const photo = v.person?.photo;
    if (photo) setPhotos((m) => ({ ...m, [key(v)]: photo }));
  };

  const add = (v: CreditEntryValue) => {
    const next = toDraft(v);
    // The same person in the same role (and, for actors, the same character) is listed once: the rule
    // of Subscreen's creditAlreadyListed, whose module reads QDN and would have to be loaded first.
    const index = credits.findIndex((c) => port.credits.sameCredit(asEntry(c), asEntry(next)));
    const character = (c: CreditDraft) => c.character?.trim().toLowerCase() || '';
    if (index >= 0 && (next.role !== 'actor' || character(credits[index]) === character(next))) return alreadyAdded(next);
    // A new character for someone already listed replaces the old one (one credit per person and role).
    onChange(index >= 0 ? credits.map((c, i) => (i === index ? next : c)) : [...credits, next]);
    remember(v);
    return true;
  };

  const save = (index: number, v: CreditEntryValue) => {
    const previous = credits[index];
    const next = toDraft(v);
    if (!next.personRef && previous && port.people.samePersonName(previous.displayName, next.displayName)) next.personRef = previous.personRef;
    if (credits.some((c, i) => i !== index && key(c) === key(next))) return alreadyAdded(next);
    onChange(credits.map((c, i) => (i === index ? next : c)));
    remember(v);
    setEditing(null);
    return true;
  };

  const remove = (index: number) => {
    onChange(credits.filter((_, i) => i !== index));
    if (editing === index) setEditing(null);
    else if (editing !== null && editing > index) setEditing(editing - 1);
  };

  const groups = CREDIT_ROLES.map((role) => ({
    role,
    label: tr(port.credits.CREDIT_ROLE_GROUP_LABELS[role]),
    items: credits.map((credit, index) => ({ credit, index })).filter((r) => r.credit.role === role),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="pt-credits">
      <p className="pt-muted">{t('Recommended. Pick a role, then search for a person or type a new name. Tap an added name to change it.')}</p>
      {current && editing !== null ? (
        <div className="pt-credit-edit">
          <span className="pt-muted">{t('Editing {name}', { name: draftLabel(current) })}</span>
          <CreditEntryRow key={`edit-${editing}`} port={port} initial={current} disabled={disabled} submitLabel={t('Save')} autoFocus onSubmit={(v) => save(editing, v)} onCancel={() => setEditing(null)} />
        </div>
      ) : (
        <CreditEntryRow key="add" port={port} disabled={disabled} submitLabel={t('Add')} onSubmit={add} />
      )}
      {groups.map((g) => (
        <div key={g.role} className="pt-credit-group">
          <span className="pt-credit-group-label">{g.label}</span>
          <ul className="pt-chips">
            {g.items.map(({ credit, index }) => {
              const label = draftLabel(credit);
              return (
                <li key={key(credit)} className={clsx('pt-chip', editing === index && 'active')}>
                  <button type="button" className="pt-chip-main" disabled={disabled} title={disabled ? label : t('Change {name}', { name: label })} onClick={() => setEditing(index)}>
                    <Avatar name={credit.displayName} src={photos[key(credit)]} size={22} ring={false} />
                    <span className="truncate">{label}</span>
                  </button>
                  <button type="button" className="pt-chip-x" disabled={disabled} aria-label={t('Remove {name}', { name: label })} onClick={() => remove(index)}>
                    <X aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
