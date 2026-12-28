// Super Likes sent from here (src/qt/lib/superlikes.ts): one press pays at most once, what is paid is
// never lost, and a card is there once. The host is made up: each payment and each publish waits
// until the test answers it.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-superlikes.mjs
import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const kept = new Map();
/** Of the window itself: for when the device's is full. */
const keptHere = new Map();
let full = false;
let blocked = false;
const storage = (map, isFull) => ({
  getItem: (k) => map.get(k) ?? null,
  setItem: (k, v) => {
    if (blocked || (isFull() && String(v).length > (map.get(k) ?? '').length)) throw new Error('full');
    map.set(k, String(v));
  },
  removeItem: (k) => void map.delete(k),
});
globalThis.localStorage = storage(kept, () => full);
globalThis.sessionStorage = storage(keptHere, () => false);
const page = new EventTarget();
globalThis.addEventListener = page.addEventListener.bind(page);
const { asListed, isUnderWay, NoAnswer, ownSuperlikes, saysNoAnswer, timeLeft, tooLate } = await import('../src/qt/lib/superlikes.ts');

const KEY = 'qt.superlikes.paid.v1';
const MIN = 60_000;
const VIDEO = { name: 'Harbor Lane', metadataId: 'qtube_vid_knots_aaaaaa_metadata' };
const OTHER = { name: 'Harbor Lane', metadataId: 'qtube_vid_ropes_bbbbbb_metadata' };
const DECLINED = new Error('User declined request');
const written = () => JSON.parse(kept.get(KEY) ?? '[]');
/** So that everything that waits for an answer goes on. */
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

let made = 0;
const one = (more = {}) => ({ identifier: `qtube_superlike_${'h'.repeat(20)}_s${++made}`, address: 'Qann', name: 'Ann', video: VIDEO, amount: 5, comment: 'Well tied!', ...more });

/** Q-Tube opened once: its Super Likes, and a host that answers when told. */
function open(account = 'Qann') {
  const host = { account, paid: [], published: [], told: [], over: [], answers: [] };
  const ask = (list) => (s) =>
    new Promise((yes, no) => {
      list.push(s);
      host.answers.push({ yes, no });
    });
  host.here = ownSuperlikes({
    pay: ask(host.paid),
    publish: ask(host.published),
    account: () => host.account,
    isDecline: (e) => e === DECLINED,
    why: (e) => e.message,
    told: (s) => host.told.push(s.state),
    over: (s) => host.over.push(s.identifier),
  });
  const answer = (how) => async (x) => {
    host.answers.shift()[how](x);
    await settle();
  };
  host.yes = answer('yes');
  host.no = answer('no');
  /** The payment goes through now. */
  host.pays = () => host.yes({ signature: `${'5'.repeat(80)}${host.paid.length}`, at: Date.now() });
  host.states = (video = VIDEO, address = 'Qann') => host.here.own(address, video).map((s) => s.state);
  host.only = () => {
    const list = host.here.own('Qann', VIDEO);
    assert.equal(list.length, 1);
    return list[0];
  };
  return host;
}

mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_800_000_000_000 });
beforeEach(() => {
  kept.clear();
  keptHere.clear();
  full = blocked = false;
});

test('it is there from the press on: paid once, then published, then one like the others', async () => {
  const q = open();
  const s = one();
  assert.equal(q.here.send(s), true);
  assert.deepEqual(q.states(), ['paying']);
  assert.ok(isUnderWay(q.only()));
  // A second press, of the same or of another one for that video, does nothing.
  assert.equal(q.here.send(s), false);
  assert.equal(q.here.send(one()), false);
  assert.equal(q.here.again(s.identifier), false);
  await q.pays();
  assert.deepEqual(q.states(), ['publishing']);
  assert.equal(q.here.send(one()), false);
  mock.timers.tick(5000);
  await q.yes(Date.now());
  assert.deepEqual(q.states(), ['sent']);
  assert.equal(q.paid.length, 1);
  assert.equal(q.published.length, 1);
  assert.equal(q.published[0].paid.signature, asListed(q.only()).signature);
  assert.deepEqual(q.told, ['publishing', 'sent']);
  assert.deepEqual(written(), []);
  // The next one for that video can go now.
  assert.equal(q.here.send(one()), true);
});

test('one for another video does not wait', () => {
  const q = open();
  q.here.send(one());
  assert.equal(q.here.send(one({ video: OTHER })), true);
  assert.equal(q.paid.length, 2);
});

test('declined: nothing was paid; it can be tried again, changed or given up', async () => {
  const q = open();
  const s = one();
  q.here.send(s);
  await q.no(DECLINED);
  assert.equal(q.only().state, 'unpaid');
  assert.equal(q.only().why, undefined);
  assert.equal(isUnderWay(q.only()), false);
  assert.deepEqual(written(), []);
  assert.equal(q.published.length, 0);
  // Nothing pays by itself, however long it stays.
  mock.timers.tick(10 * MIN);
  await settle();
  assert.equal(q.paid.length, 1);
  assert.equal(q.here.again(s.identifier, { amount: 2, comment: 'Shorter', name: 'Ann Two' }), true);
  assert.equal(q.here.again(s.identifier), false);
  assert.deepEqual([q.paid[1].amount, q.paid[1].comment, q.paid[1].name, q.paid[1].identifier], [2, 'Shorter', 'Ann Two', s.identifier]);
  await q.no(new Error('Not enough QORT'));
  assert.equal(q.only().why, 'Not enough QORT');
  q.here.drop(s.identifier);
  assert.deepEqual(q.states(), []);
  assert.equal(q.paid.length, 2);
});

test('one that was not paid is not tried again while another one for the video is under way', async () => {
  const q = open();
  const s = one();
  q.here.send(s);
  await q.no(DECLINED);
  assert.equal(q.here.send(one()), true);
  assert.equal(q.here.again(s.identifier), false);
  assert.equal(q.paid.length, 2);
});

test('no answer about the payment is not "nothing was paid"', async () => {
  const q = open();
  q.here.send(one());
  await q.no(new NoAnswer('The request timed out'));
  assert.equal(q.only().state, 'unknown');
  assert.equal(q.paid.length, 1);
});

test('which words of the host about a payment are no answer', () => {
  for (const text of ['The request timed out', 'Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'Transaction was not able to be processed', 'Failed to parse response as both JSON and text.']) assert.ok(saysNoAnswer(text), text);
  // The node or the host refused, and says why.
  for (const text of ['User declined request', 'Insufficient funds', 'Transaction invalid: NO_BALANCE', 'Unable to fetch the balance']) assert.ok(!saysNoAnswer(text), text);
});

test('paid but not published: written down before the message is asked for, and only ever published again', async () => {
  const q = open();
  const s = one();
  q.here.send(s);
  await q.pays();
  assert.deepEqual(written().map((x) => [x.identifier, x.address, x.asked]), [[s.identifier, 'Qann', true]]);
  await q.no(DECLINED);
  assert.equal(q.only().state, 'unpublished');
  assert.equal(q.only().why, undefined);
  assert.equal(written()[0].asked, false);
  assert.equal(q.here.send(one()), false);
  mock.timers.tick(MIN);
  assert.equal(timeLeft(q.only()), 2 * MIN);
  // A change cannot touch what was paid.
  assert.equal(q.here.again(s.identifier, { amount: 50, comment: 'More', name: 'Ann Two' }), true);
  assert.equal(q.here.again(s.identifier), false);
  await q.no(new Error('No connection'));
  assert.equal(q.only().why, 'No connection');
  q.here.again(s.identifier);
  await q.yes(Date.now());
  assert.deepEqual(q.states(), ['sent']);
  assert.equal(q.paid.length, 1);
  assert.equal(q.published.length, 3);
  assert.equal(new Set(q.published.map((x) => `${x.identifier} ${x.paid.signature} ${x.amount} ${x.comment} ${x.name}`)).size, 1);
  assert.deepEqual(written(), []);
});

test('what goes wrong while the page is told does not keep a paid one from being published', async () => {
  const log = mock.method(console, 'error', () => undefined);
  const published = [];
  const here = ownSuperlikes({
    pay: async () => ({ signature: '5'.repeat(88), at: Date.now() }),
    publish: async (s) => (published.push(s), Date.now()),
    account: () => 'Qann',
    isDecline: () => false,
    why: String,
    told: () => {
      throw new Error('drawing failed');
    },
  });
  here.send(one());
  await settle();
  assert.equal(published.length, 1);
  assert.deepEqual(here.own('Qann', VIDEO).map((s) => s.state), ['sent']);
  assert.equal(log.mock.callCount(), 2);
  log.mock.restore();
});

test('after 3 minutes it is too late: told, not published any more, and in nobody’s way', async () => {
  const q = open();
  const s = one();
  let told = 0;
  q.here.send(s);
  await q.pays();
  await q.no(DECLINED);
  q.here.onChange(() => told++);
  mock.timers.tick(3 * MIN - 1);
  assert.equal(tooLate(q.only()), false);
  assert.equal(told, 0);
  mock.timers.tick(100);
  assert.equal(told, 1);
  assert.equal(tooLate(q.only()), true);
  assert.equal(isUnderWay(q.only()), false);
  assert.equal(q.here.again(s.identifier), false);
  assert.equal(q.published.length, 1);
  // Still written down, until it is dealt with.
  assert.equal(written().length, 1);
  assert.equal(q.here.send(one()), true);
  q.here.drop(s.identifier);
  assert.deepEqual(written().map((w) => w.identifier === s.identifier), [false]);
  assert.deepEqual(q.states(), ['paying']);
});

test('approved too late it is published, but no Super Like', async () => {
  const q = open();
  q.here.send(one());
  await q.pays();
  mock.timers.tick(3 * MIN + 1);
  await q.yes(Date.now());
  assert.equal(q.only().state, 'unpublished');
  assert.ok(tooLate(q.only()));
  // Asked for and made in time, but told late: the time of the message counts.
  const p = open();
  p.here.drop(p.only().identifier);
  p.here.send(one());
  await p.pays();
  const at = Date.now() + MIN;
  mock.timers.tick(4 * MIN);
  await p.yes(at);
  assert.equal(p.only().state, 'sent');
});

test('too late by the clock of the node, while the clock here says that there is time: not offered again', async () => {
  const q = open();
  const s = one();
  q.here.send(s);
  await q.pays();
  await q.yes(Date.now() + 3 * MIN + 1);
  assert.equal(q.only().state, 'unpublished');
  assert.equal(timeLeft(q.only()), 0);
  assert.ok(tooLate(q.only()));
  assert.equal(q.here.again(s.identifier), false);
  assert.equal(q.published.length, 1);
  // Nor after a reload.
  const p = open();
  assert.ok(tooLate(p.only()));
  assert.equal(p.here.again(s.identifier), false);
  // One that waits for its message is not in that case.
  assert.equal(p.here.send(one()), true);
  await p.pays();
  await p.no(DECLINED);
  assert.deepEqual(open().here.own('Qann', VIDEO).map((x) => tooLate(x)).sort(), [false, true]);
});

test('loaded again: a paid one is there and is published, never paid', async () => {
  const first = open();
  const s = one();
  first.here.send(s);
  first.here.send(one({ video: OTHER }));
  assert.equal(first.paid.length, 2);
  await first.pays();
  // Closed while the message was being published, and the other payment was still asked for.
  const q = open();
  assert.deepEqual([q.only().state, q.only().asked, q.only().amount, q.only().comment, q.only().name], ['unpublished', true, 5, 'Well tied!', 'Ann']);
  assert.deepEqual([q.paid.length, q.published.length], [0, 0]);
  q.here.again(s.identifier);
  assert.deepEqual([q.paid.length, q.published.length], [0, 1]);
  assert.equal(q.published[0].identifier, s.identifier);
  await q.yes(Date.now());
  assert.deepEqual(q.states(), ['sent']);
  assert.equal(open().here.own('Qann', VIDEO).length, 0);
});

test('loaded again before the answer about the payment: it may have gone out, and only a press pays again', async () => {
  const first = open();
  const s = one();
  first.here.send(s);
  // Closed while the host asked: whether the user said yes there is not known here.
  const q = open();
  assert.deepEqual([q.only().state, q.only().amount, q.only().comment, q.only().paid], ['unknown', 5, 'Well tied!', undefined]);
  mock.timers.tick(10 * MIN);
  await settle();
  assert.deepEqual([q.paid.length, q.published.length], [0, 0]);
  // In nobody's way, and another account does not see it.
  assert.equal(q.here.waitsFor('Qann', VIDEO), false);
  assert.deepEqual(q.states(VIDEO, 'Qbob'), []);
  assert.equal(q.here.again(s.identifier), true);
  assert.equal(q.paid.length, 1);
  await q.no(new NoAnswer('The request timed out'));
  assert.equal(open().only().state, 'unknown');
  q.here.drop(s.identifier);
  assert.deepEqual([open().states(), written()], [[], []]);
  // One that was declined is not kept, nor one that nobody dealt with for a day.
  q.here.send(one());
  await q.no(DECLINED);
  assert.deepEqual(written(), []);
  q.here.send(one({ video: OTHER }));
  mock.timers.tick(25 * 60 * MIN);
  assert.deepEqual(open().states(OTHER), []);
});

test('loaded again when its time is over, and a day later', async () => {
  const first = open();
  first.here.send(one());
  await first.pays();
  await first.no(DECLINED);
  mock.timers.tick(5 * MIN);
  assert.ok(tooLate(open().only()));
  mock.timers.tick(24 * 60 * MIN);
  assert.deepEqual(open().states(), []);
  assert.deepEqual(first.here.own('Qann', OTHER), []);
});

test('it belongs to the account that sent it', async () => {
  const q = open();
  const s = one();
  q.here.send(s);
  q.account = 'Qbob';
  await q.pays();
  // The other account is not asked to publish it.
  assert.equal(q.published.length, 0);
  assert.deepEqual(q.states(VIDEO, 'Qbob'), []);
  assert.deepEqual(q.states(), ['unpublished']);
  assert.equal(q.here.again(s.identifier), false);
  assert.equal(q.here.waitsFor('Qbob', VIDEO), false);
  assert.deepEqual(open('Qbob').states(VIDEO, 'Qbob'), []);
  q.account = 'Qann';
  assert.equal(q.here.again(s.identifier), true);
  assert.equal(q.published[0].address, 'Qann');
  // Nor does another account pay for one that was declined.
  const r = open();
  const x = one({ video: OTHER });
  r.here.send(x);
  await r.no(DECLINED);
  r.account = 'Qbob';
  assert.equal(r.here.again(x.identifier), false);
  assert.equal(r.paid.length, 1);
});

test('it is there once, whether the node lists it or not', async () => {
  const q = open();
  const older = { name: 'Cid', identifier: 'qtube_superlike_x_1', amount: 1, comment: '', created: Date.now() - MIN, signature: '1'.repeat(80) };
  q.here.send(one());
  const list = [older];
  assert.equal(q.here.withSent(VIDEO, list), list);
  await q.pays();
  mock.timers.tick(1000);
  await q.yes(Date.now());
  // Read again before the node lists it: still there, on top.
  assert.deepEqual(q.here.withSent({ ...VIDEO, name: 'HARBOR LANE' }, list).map((l) => l.name), ['Ann', 'Cid']);
  assert.equal(q.here.withSent(OTHER, list), list);
  // Listed: the node's own from then on. The page is told once it has that list, not before.
  const listed = [{ ...asListed(q.only()), created: Date.now() + 500 }, older];
  let told = 0;
  q.here.onChange(() => told++);
  assert.equal(q.here.withSent(VIDEO, listed), listed);
  assert.deepEqual(q.states(), []);
  await settle();
  assert.equal(told, 0);
  mock.timers.tick(1);
  assert.equal(told, 1);
  assert.equal(q.here.withSent(VIDEO, list), list);
});

test('one the node never lists goes after an hour', async () => {
  const q = open();
  q.here.send(one());
  await q.pays();
  await q.yes(Date.now());
  mock.timers.tick(61 * MIN);
  assert.deepEqual(q.here.withSent(VIDEO, []), []);
});

test('listed before the host answers: it went through, whatever the host says then', async () => {
  for (const [how, x] of [['no', new Error('The request timed out')], ['yes', 1_800_000_000_000]]) {
    const q = open();
    q.here.send(one());
    await q.pays();
    q.here.withSent(VIDEO, [asListed(q.only())]);
    assert.deepEqual(q.states(), []);
    assert.deepEqual(written(), []);
    await q[how](x);
    assert.deepEqual(q.states(), []);
    assert.deepEqual(written(), []);
  }
});

test('found among those listed after a reload, it is not offered to be published', async () => {
  const first = open();
  first.here.send(one());
  await first.pays();
  const q = open();
  // Published by an older Q-Tube under another identifier: the same payment.
  q.here.withSent(VIDEO, [{ ...asListed(q.only()), identifier: 'qtube_superlike_other_1' }]);
  assert.deepEqual(q.states(), []);
  assert.deepEqual(written(), []);
});

test('another window of Q-Tube: what it dealt with goes, what it could not publish shows', async () => {
  const wrote = (oldValue = null) => page.dispatchEvent(Object.assign(new Event('storage'), { key: KEY, oldValue }));
  const a = open();
  const b = open();
  const s = one();
  a.here.send(s);
  await a.pays();
  wrote();
  assert.deepEqual(b.states(), []);
  await a.no(DECLINED);
  wrote();
  assert.deepEqual(b.states(), ['unpublished']);
  a.here.again(s.identifier);
  wrote();
  assert.deepEqual(b.over, []);
  const before = kept.get(KEY);
  await a.yes(Date.now());
  wrote(before);
  assert.deepEqual(b.states(), []);
  assert.equal(b.paid.length + b.published.length, 0);
  // It is told to read the list again, which has that one now.
  assert.deepEqual(b.over, [s.identifier]);
});

test('another window that is opened while the payment is asked for goes by what comes of it', async () => {
  const wrote = () => page.dispatchEvent(Object.assign(new Event('storage'), { key: KEY }));
  const a = open();
  const s = one();
  a.here.send(s);
  const b = open();
  assert.deepEqual(b.states(), ['unknown']);
  await a.pays();
  wrote();
  assert.deepEqual([a.states(), b.states()], [['publishing'], []]);
  await a.no(DECLINED);
  wrote();
  assert.deepEqual([a.states(), b.states()], [['unpublished'], ['unpublished']]);
  assert.equal(b.paid.length + b.published.length, 0);
});

test('the storage of the device is full: a paid one is still there after a reload', async () => {
  const s = one();
  const q = open();
  q.here.send(s);
  full = true;
  await q.pays();
  await q.no(DECLINED);
  const p = open();
  assert.deepEqual([p.only().state, p.only().paid.signature], ['unpublished', q.only().paid.signature]);
  p.here.again(s.identifier);
  await p.yes(Date.now());
  assert.deepEqual([p.states(), p.paid.length, kept.size, keptHere.size], [['sent'], 0, 0, 0]);
});

test('another app empties the storage: what is paid stays, and is written down again', async () => {
  const q = open();
  const s = one();
  const x = one({ video: OTHER });
  q.here.send(s);
  await q.pays();
  await q.no(DECLINED);
  q.here.send(x);
  await q.pays();
  q.here.send(one({ video: { ...OTHER, metadataId: 'qtube_vid_boats_cccccc_metadata' } }));
  kept.clear();
  page.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
  assert.deepEqual([q.states(), q.states(OTHER)], [['unpublished'], ['publishing']]);
  // (Those of the tests before are written down again too.)
  const ours = written().filter((w) => [s.identifier, x.identifier].includes(w.identifier));
  assert.deepEqual(ours.map((w) => [w.identifier, w.asked]), [[s.identifier, false], [x.identifier, true]]);
});

test('what does not look like a paid Super Like is left out', () => {
  const paid = { signature: '5'.repeat(88), at: Date.now() };
  const good = { ...one(), at: Date.now(), paid };
  const wrong = [{ paid: undefined }, { paid: undefined, state: 'paying', at: '1' }, { paid: undefined, state: 'unpublished' }, { paid: { ...paid, signature: 'short' } }, { paid: { ...paid, at: null } }, { identifier: 'qc_v1_qtube_comment' }, { video: { name: VIDEO.name } }, { amount: '5' }, { comment: null }, { name: '' }];
  const bad = [null, 7, {}, ...wrong.map((x) => ({ ...one(), at: Date.now(), paid, ...x }))];
  kept.set(KEY, JSON.stringify([...bad, good]));
  assert.equal(open().only().identifier, good.identifier);
  for (const text of ['{', '{}', 'null']) {
    kept.set(KEY, text);
    assert.deepEqual(open().states(), []);
  }
});

test('a browser that keeps nothing: the same, until Q-Tube is loaded again', async () => {
  blocked = true;
  const q = open();
  const s = one();
  q.here.send(s);
  await q.pays();
  await q.no(DECLINED);
  page.dispatchEvent(Object.assign(new Event('storage'), { key: KEY }));
  assert.equal(q.only().state, 'unpublished');
  q.here.again(s.identifier);
  await q.yes(Date.now());
  assert.deepEqual([q.paid.length, q.published.length], [1, 2]);
  assert.deepEqual(q.states(), ['sent']);
});
