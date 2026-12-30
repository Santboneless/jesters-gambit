// The tale of story mode in the other theme (D-193). The old kingdom's, and what both have in common: the engine's tale.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOSS_IDS, TALE_WORDS, taleTexts } from '@wizard/game-engine';
import { TALE } from '../src/themes/clockwork/tale.ts';

test('the Clockwork Court has a place and both texts for every boss, in the order of the way, and none is too long', () => {
  assert.deepEqual(Object.keys(TALE.stops), [...BOSS_IDS]);
  assert.equal(new Set(Object.values(TALE.stops).map((s) => s.place)).size, BOSS_IDS.length);
  assert.ok(TALE.begin.length >= 2 && TALE.end.length >= 2);
  for (const [where, text] of taleTexts(TALE)) {
    const words = text.split(/\s+/).length;
    assert.ok(words >= 12 && words <= TALE_WORDS && text.length <= 250, `${where}: ${words} words, ${text.length} letters`);
  }
});

test('it has a cast of its own: nobody from the old kingdom walks in, and its last boss has no name before she is met', () => {
  for (const [where, text] of taleTexts(TALE)) {
    assert.doesNotMatch(text, /Sorcerer|Jester|Grik|Clod|Bertram|Wanda|Ignara|Neferu|Mortimer|Vesper|Nerine/, where);
    if (!/^(wizard|end)/.test(where)) assert.doesNotMatch(text, /Inventor/, where);
  }
});
