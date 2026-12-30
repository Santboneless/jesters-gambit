// The tale of story mode (D-193): complete, short enough for a phone, and it goes from one boss to the next. The other
// theme's tale: apps/web/test/tale.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOSS_IDS, TALE, TALE_WORDS, taleTexts } from '../src/index.ts';

test('every boss has its place, what you find there and what comes after, in the order of the way', () => {
  assert.deepEqual(Object.keys(TALE.stops), [...BOSS_IDS]);
  const places = Object.values(TALE.stops).map((s) => s.place);
  assert.equal(new Set(places).size, BOSS_IDS.length);
  for (const p of places) assert.match(p, /^The .{3,18}$/);
  assert.ok(TALE.begin.length >= 2 && TALE.end.length >= 2);
});

test('nothing in it is longer than a few lines', () => {
  for (const [where, text] of taleTexts(TALE)) {
    const words = text.split(/\s+/).length;
    assert.ok(words >= 12 && words <= TALE_WORDS && text.length <= 250, `${where}: ${words} words, ${text.length} letters`);
  }
});

test('the one behind the Jester is only hinted at: his name is nowhere before he is met', () => {
  for (const [where, text] of taleTexts(TALE)) assert.doesNotMatch(text, /Sorcerer|Wizard/i, where);
});
