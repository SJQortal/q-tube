// Where a menu opens (src/qt/lib/menuPlace.ts): below or above its button, always with all of it on
// the page, and scrolling when the page is too low for it.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-menu-place.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeMenu, scrollToEntry } from '../src/qt/lib/menuPlace.ts';

/** A button of 32 px, by its left upper corner. */
const at = (left, top) => ({ left, top, right: left + 32, bottom: top + 32 });
const place = (button, height, more = {}) =>
  placeMenu({
    button,
    menu: { width: 200, height },
    page: { width: 1000, height: 700 },
    hostTop: 0,
    align: 'right',
    ...more,
  });

test('below its button, and above it where there is more room', () => {
  assert.deepEqual(place(at(500, 100), 300), { left: 332, top: 140 });
  assert.deepEqual(place(at(500, 600), 300), { left: 332, top: 292 });
  // Asked to open up: only where it fits, or where that side has more room.
  assert.equal(place(at(500, 400), 300, { up: true }).top, 92);
  assert.equal(place(at(500, 100), 300, { up: true }).top, 140);
});

test('in line with its button, and never past the sides of the page', () => {
  assert.equal(place(at(500, 100), 300, { align: 'left' }).left, 500);
  assert.equal(place(at(500, 100), 300, { align: 'center' }).left, 416);
  assert.equal(place(at(20, 100), 300).left, 8);
  assert.equal(place(at(960, 100), 300, { align: 'left' }).left, 792);
});

test('beside its button where there is room at its left', () => {
  const beside = { beside: true };
  assert.deepEqual(place(at(500, 300), 200, beside), { left: 292, top: 216 });
  assert.equal(place(at(500, 20), 200, beside).top, 8);
  assert.equal(place(at(500, 660), 200, beside).top, 492);
  assert.deepEqual(place(at(100, 300), 200, beside), { left: 8, top: 340 });
});

test('one that is higher than the page scrolls, and none of it is off the page', () => {
  // The menu of a song on a phone held sideways: 377 px of entries on a page of 361.
  const page = { width: 740, height: 361 };
  for (const top of [0, 60, 164, 250, 329])
    for (const how of [{}, { up: true }, { beside: true }]) {
      const p = place(at(500, top), 377, { page, ...how });
      assert.equal(p.maxHeight, 345);
      assert.equal(p.top, 8, `${top} ${JSON.stringify(how)}`);
    }
  // It keeps clear of the bar the host has over the page.
  const under = place(at(500, 164), 377, { page, hostTop: 53 });
  assert.deepEqual([under.top, under.maxHeight], [61, 292]);
  // One that just fits does not scroll.
  assert.equal(place(at(500, 164), 345, { page }).maxHeight, undefined);
  assert.equal(place(at(500, 164), 346, { page }).maxHeight, 345);
});

test('the arrow keys bring an entry into the part that shows', () => {
  const menu = { top: 8, bottom: 353 };
  assert.equal(scrollToEntry({ top: 100, bottom: 144 }, menu), 0);
  assert.equal(scrollToEntry({ top: 335, bottom: 379 }, menu), 34);
  assert.equal(scrollToEntry({ top: -30, bottom: 14 }, menu), -46);
});
