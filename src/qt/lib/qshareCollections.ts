// The Q-Share collections of a name, to add shares to: their list, and one as it is now.
import { getJson, resourceUrl, search } from './core';
import { t } from './i18n.ts';
import {
  COLLECTION_BASE,
  readCollection,
  type CollectionBody,
} from './qshare.ts';

export interface OwnCollection {
  identifier: string;
  title: string;
}

/** A deleted one is published again without its shares: only a small one can be that. */
const SMALL = 400;

/** Published from here: the node lists a new one only after a while. */
const sent = new Map<string, CollectionBody>();
const keyOf = (name: string, identifier: string) =>
  `${name.toLowerCase()}/${identifier}`;

export const rememberCollection = (
  name: string,
  identifier: string,
  body: CollectionBody
): void => {
  sent.set(keyOf(name, identifier), body);
};

const updatedAt = (body: CollectionBody): number =>
  typeof body.updated === 'number' ? body.updated : 0;

const bodyOf = (name: string, identifier: string) =>
  getJson<unknown>(resourceUrl('DOCUMENT', name, identifier), 45_000);

/** Those of this name, the ones changed last first. */
export async function ownCollections(name: string): Promise<OwnCollection[]> {
  const rows = await search({
    service: 'DOCUMENT',
    identifier: COLLECTION_BASE,
    prefix: true,
    name,
    exactmatchnames: true,
    includemetadata: true,
    mode: 'ALL',
    limit: 200,
    reverse: true,
  });
  const listed = await Promise.all(
    rows
      .filter((r) => r.identifier.startsWith(COLLECTION_BASE))
      .sort(
        (a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0)
      )
      .map(async (r): Promise<OwnCollection | null> => {
        const title = r.metadata?.title?.trim() || r.identifier;
        const deleted =
          r.size <= SMALL &&
          // One that cannot be read now stays: adding to it reads it again.
          (await bodyOf(name, r.identifier).then(
            (doc) => !readCollection(doc),
            () => false
          ));
        return deleted ? null : { identifier: r.identifier, title };
      })
  );
  const known = listed.filter((c) => c !== null);
  const made = [...sent]
    .filter(([key]) => key.startsWith(`${name.toLowerCase()}/`))
    .map(([key, body]) => ({
      identifier: key.slice(name.length + 1),
      title: body.title,
    }))
    .filter((c) => !known.some((k) => k.identifier === c.identifier));
  return [...made.reverse(), ...known];
}

/** A collection as it is on QDN now, with the description it is listed with. */
export async function collectionNow(
  name: string,
  identifier: string
): Promise<{ body: CollectionBody; description: string | null }> {
  const [doc, rows] = await Promise.all([
    bodyOf(name, identifier).catch(() => null),
    search({
      service: 'DOCUMENT',
      identifier,
      name,
      exactmatchnames: true,
      includemetadata: true,
      mode: 'ALL',
      limit: 5,
    }).catch(() => []),
  ]);
  const read = readCollection(doc);
  const own = sent.get(keyOf(name, identifier));
  // The node can still have the one from before the last change.
  const body = own && (!read || updatedAt(read) < updatedAt(own)) ? own : read;
  if (!body)
    throw new Error(
      t('Could not read that Q-Share collection. Try again in a moment.')
    );
  const row = rows.find((r) => r.identifier === identifier);
  return { body, description: row?.metadata?.description ?? null };
}
