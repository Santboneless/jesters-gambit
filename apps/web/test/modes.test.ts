// The modes have one name each, wherever they stand (D-172).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXTRA_MODES, MODE_LESSONS, SHOWCASES } from '@wizard/game-engine';
import { SEALED, TWISTS, modeName } from '../src/modes.ts';
import { WILD_INFO } from '../src/wildinfo.ts';

test('the same full name in the lessons, the examples, the achievements and on the wheel', () => {
  for (const { mode, id, title } of MODE_LESSONS) if (id === mode) assert.equal(title, modeName(mode));
  for (const { id, title } of SHOWCASES) if (id !== 'round' && id !== 'story' && id !== 'road') assert.equal(title, modeName(id));
  assert.deepEqual(EXTRA_MODES, { halfBlind: modeName('halfblind'), teams: modeName('teams'), sideBets: modeName('sidebets'), doubleEdge: modeName('sword'), chaos: modeName('chaos'), wild: modeName('wheel'), stacked: modeName('stacked'), extreme: SEALED.name });
  assert.deepEqual(Object.values(WILD_INFO).map((w) => w.name), ['Half-blind bidding', 'Side bets', 'Double-edged sword', 'Absolute chaos', 'Double points']);
});

test('what a mode is fits in two short sentences, and what it means now in a few words', () => {
  for (const t of TWISTS) {
    assert.ok(t.line.length <= 85, `${t.id}: ${t.line.length}`);
    for (const n of [3, 4, 7, 12]) assert.ok(t.on(n).length <= 24, `${t.id}: ${t.on(n)}`);
  }
});
