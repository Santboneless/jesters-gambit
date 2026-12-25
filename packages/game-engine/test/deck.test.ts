import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balancedExpandedDeck, createConfig, createDeck, deckSize, ORIGINAL_DECK } from '../src/index.ts';

test('original deck: 60 unique cards, 4 × 13 + 4 Sorcerers + 4 Jesters', () => {
  const deck = createDeck(ORIGINAL_DECK);
  assert.equal(deck.length, 60);
  assert.equal(new Set(deck.map((c) => c.id)).size, 60);
  assert.equal(deck.filter((c) => c.kind === 'wizard').length, 4);
  assert.equal(deck.filter((c) => c.kind === 'jester').length, 4);
});

test('original rounds: 60 / P', () => {
  assert.deepEqual(
    [3, 4, 5, 6].map((p) => createConfig({ playerCount: p }).rounds),
    [20, 15, 12, 10],
  );
});

test('expanded "balanced" formula matches the design-notes table', () => {
  // players: [topRank, specials, deck, unused]
  const table: Record<number, [number, number, number, number]> = {
    7: [15, 5, 70, 0],
    8: [18, 5, 82, 2],
    9: [20, 5, 90, 0],
    10: [23, 5, 102, 2],
    11: [25, 6, 112, 2],
    12: [27, 6, 120, 0],
  };
  for (const [p, [rank, s, d, unused]] of Object.entries(table)) {
    const spec = balancedExpandedDeck(Number(p));
    assert.deepEqual(spec, { maxRank: rank, wizards: s, jesters: s }, `P=${p}`);
    assert.equal(deckSize(spec), d, `deck size P=${p}`);
    assert.equal(d - Number(p) * 10, unused, `unused P=${p}`);
  }
});

test('expanded decks: unique ids and final hand fits for every player count', () => {
  for (let p = 7; p <= 12; p++) {
    const cfg = createConfig({ playerCount: p });
    const deck = createDeck(cfg.deck);
    assert.equal(cfg.rounds, 10);
    assert.equal(deck.length, cfg.deckSize);
    assert.equal(new Set(deck.map((c) => c.id)).size, deck.length);
    assert.ok(p * cfg.rounds <= deck.length);
  }
});

test('12-player presets', () => {
  for (const preset of ['balanced', 'proportional', 'conservative']) {
    assert.equal(createConfig({ playerCount: 12, preset }).deckSize, 120, preset);
  }
  assert.throws(() => createConfig({ playerCount: 8, preset: 'proportional' }));
});

test('config guards', () => {
  assert.throws(() => createConfig({ playerCount: 2 }));
  assert.throws(() => createConfig({ playerCount: 13 }));
  assert.throws(() => createConfig({ playerCount: 7, mode: 'original' }));
  assert.throws(() => createConfig({ playerCount: 8, deck: { maxRank: 10, wizards: 0, jesters: 0 } }), /too small/);
  assert.equal(createConfig({ playerCount: 8, deck: { maxRank: 20, wizards: 4, jesters: 4 } }).preset, 'custom');
  assert.throws(() => createConfig({ playerCount: 4, trumpRule: 'other' as never }));
});
