// Why a download failed, in Notifications (src/qt/lib/saveNotes.ts): kept for a week, and said in the
// language of then.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-save-notes.mjs
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

const kept = new Map();
globalThis.localStorage = {
  getItem: (k) => kept.get(k) ?? null,
  setItem: (k, v) => void kept.set(k, String(v)),
  removeItem: (k) => void kept.delete(k),
};
globalThis.document = { documentElement: { dataset: {} } };
const { phrase, PhraseError, setTexts, tp } =
  await import('../src/qt/lib/i18n.ts');
const { addSave, clearSaves, finishSave, useSaveNotes } =
  await import('../src/qt/lib/saveNotes.ts');
const { waitForFile } = await import('../src/qt/lib/saveWait.ts');
const { FileChanged } = await import('../src/qt/lib/steadyRead.ts');
const { errorPhrase, errorText } = await import('../src/qt/lib/store.ts');

const GONE = 'This video is not on the network (it may have been removed).';
const CODEC =
  'Its sound is {codec}, which cannot go in an .m4a file without converting.';
const DE = { [GONE]: 'Nicht im Netzwerk.', [CODEC]: 'Der Ton ist {codec}.' };

afterEach(() => {
  setTexts('en');
  clearSaves();
});

/** A save that failed with `e`: how Notifications says why, now or after a reload. */
function failed(e) {
  const target = { what: 'video', service: 'VIDEO', name: 'Publisher' };
  const id = addSave({ ...target, identifier: 'x', title: 'One' }, () => {});
  finishSave(id, { stage: 'failed', error: errorPhrase(e) });
  return () => [
    tp(useSaveNotes.getState().notes[0].error),
    tp(JSON.parse(kept.get('qt.saves.v1'))[0].error),
  ];
}

test('a reason of ours follows the language', async () => {
  const gone = await waitForFile({
    ask: async () => ({ status: 'NOT_PUBLISHED' }),
    fetchIt: () => {},
    report: () => {},
    wait: async () => {},
  }).catch((e) => e);
  assert.equal(gone.final, true);
  const why = failed(gone);
  assert.deepEqual(why(), [GONE, GONE]);
  setTexts('de', DE);
  assert.deepEqual(why(), Array(2).fill('Nicht im Netzwerk.'));
});

test('one with something filled in, made in another language than it is shown in', () => {
  setTexts('de', DE);
  const e = new PhraseError(phrase(CODEC, { codec: 'ac-3' }));
  assert.deepEqual(
    [e.message, errorText(e)],
    Array(2).fill('Der Ton ist ac-3.')
  );
  const why = failed(e);
  setTexts('en');
  assert.deepEqual(why(), Array(2).fill(CODEC.replace('{codec}', 'ac-3')));
});

test('what the host said, and what the version before kept, stay as they are', () => {
  setTexts('de', DE);
  assert.deepEqual(failed(new Error(GONE))(), [GONE, GONE]);
  assert.deepEqual(failed({ error: 'Disk full' })()[0], 'Disk full');
  assert.equal(tp('Nicht im Netzwerk.'), 'Nicht im Netzwerk.');
});

test('an error that says nothing, and a file published again', () => {
  setTexts('de', { 'It did not go through.': 'Hat nicht geklappt.' });
  assert.equal(errorText({}), 'Hat nicht geklappt.');
  assert.deepEqual(errorPhrase({}), { text: 'It did not go through.' });
  assert.match(new FileChanged().message, /published again/);
});
