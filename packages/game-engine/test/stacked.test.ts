// Stacked decks (EX10, D-190): two or three decks in one, two cards from everybody to every trick, and of equal cards the first one counts.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAction, cardsInRound, cardsPlayedThisRound, chooseBotMove, createConfig, createDeck, createGame, createRng, createScenario, currentPlayerId, getPlayerView, legalPlaysInState, roundLimits, trickWinnerIndex,
  tricksInRound,
} from '../src/index.ts';
import type { Action, Card, ConfigOptions, GameState } from '../src/index.ts';
import { players } from './helpers.ts';

const stacked = (playerCount: number, more: Partial<ConfigOptions> = {}) => createConfig({ playerCount, ...more, modifiers: { ...more.modifiers, stacked: true } });
function must(s: GameState, a: Action): GameState {
  const r = applyAction(s, a);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.state;
}
const three = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
/** One round with these cards, everybody has bid; `a` leads. */
function round(hands: Record<string, string[]>, turnUp = 'S6'): GameState {
  let s = createScenario({ players: three, dealer: 2, rules: { modifiers: { stacked: true } }, turnUp, hands });
  for (const p of ['a', 'b', 'c']) s = must(s, { type: 'bid', playerId: p, bid: 0 });
  return s;
}
const play = (s: GameState, ...cards: string[]) => cards.reduce((g, cardId) => must(g, { type: 'play', playerId: currentPlayerId(g)!, cardId }), s);

describe('stacked decks (EX10)', () => {
  test('every coloured card is there two or three times with an id of its own, but there are never more than four Sorcerers and four Jesters', () => {
    for (const decks of [2, 3]) {
      const cards = createDeck(stacked(4, { decks }).deck);
      assert.equal(cards.length, 52 * decks + 8);
      assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
      const kings = cards.filter((c): c is Extract<Card, { kind: 'number' }> => c.kind === 'number' && c.suit === 'hearts' && c.rank === 12);
      assert.deepEqual(kings.map((c) => c.id), ['H12', 'H12b', 'H12c'].slice(0, decks));
      for (const n of [3, 6, 7, 12]) for (const preset of n === 12 ? ['balanced', 'proportional', 'conservative'] : [undefined]) {
        const { deck, deckSize } = stacked(n, { decks, ...(preset ? { preset } : {}) });
        const all = createDeck(deck);
        assert.deepEqual([all.length, all.filter((c) => c.kind === 'wizard').length, all.filter((c) => c.kind === 'jester').length], [deckSize, 4, 4], `${n} players, ${preset}`);
      }
    }
    assert.equal(createDeck(createConfig({ playerCount: 4, decks: 3 }).deck).length, 60); // only with the mode
    assert.throws(() => stacked(4, { decks: 4 }));
  });

  test('a round has as many tricks as its number, twice as many cards, and nobody ever holds more than twenty', () => {
    for (let n = 3; n <= 12; n++) for (const decks of [2, 3]) {
      const c = stacked(n, { decks });
      assert.ok(c.rounds >= 5 && c.rounds <= 10, `${n} players: ${c.rounds} rounds`);
      assert.deepEqual([tricksInRound(c, 5), cardsInRound(c, 5)], [5, 10]);
      assert.ok(cardsInRound(c, c.rounds) <= 20 && cardsInRound(c, c.rounds) * n <= c.deckSize);
      const { most } = roundLimits({ playerCount: n, decks, modifiers: { stacked: true } });
      assert.equal(stacked(n, { decks, rounds: most }).rounds, most);
      assert.throws(() => stacked(n, { decks, rounds: most + 1 }));
    }
    const s = createGame({ players: players(4), config: stacked(4, { hands: [3, 1] }), seed: 5 });
    assert.deepEqual(Object.values(s.hands).map((h) => h.length), [6, 6, 6, 6]);
    const v = getPlayerView(s, currentPlayerId(s)!);
    assert.deepEqual([v.handSize, v.tricks], [6, 3]);
  });

  test('a bid is a number of tricks, not of cards', () => {
    let s = createGame({ players: players(3), config: stacked(3, { hands: [2], forbidBidSumEqualsHandSize: true }), seed: 9 });
    while (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: currentPlayerId(s)!, suit: 'hearts' });
    const bid = (n: number) => applyAction(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: n });
    assert.equal(bid(3).ok, false);
    s = must(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: 1 });
    s = must(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: 0 });
    assert.equal(bid(1).ok, false); // 1 + 0 + 1 are the two tricks
    assert.equal(bid(2).ok, true);
  });

  test('everybody plays once, then once more in the same order; only then is the trick decided', () => {
    let s = round({ a: ['H5', 'D2'], b: ['H9', 'S3'], c: ['H7', 'C1'] });
    s = play(s, 'H5', 'H9', 'H7');
    assert.deepEqual([s.phase, s.completedTricks.length, s.currentTrick.length, currentPlayerId(s)], ['playing', 0, 3, 'a']);
    s = play(s, 'D2');
    assert.equal(currentPlayerId(s), 'b');
    s = play(s, 'S3', 'C1'); // b is ahead with the 9 already, and the trump wins
    assert.equal(s.completedTricks.length, 1);
    assert.deepEqual([s.completedTricks[0]!.winner, s.completedTricks[0]!.cards.length, s.tricksWon], ['b', 6, { a: 0, b: 1, c: 0 }]);
    assert.equal(s.phase, 'roundOver');
  });

  test('of equal cards the first one counts: coloured cards, trumps, Sorcerers and Jesters', () => {
    const winner = (...cards: [string, string, string, string, string, string]) => {
      const [a, b, c, a2, b2, c2] = cards;
      return play(round({ a: [a, a2], b: [b, b2], c: [c, c2] }), ...cards).completedTricks[0]!.winner;
    };
    assert.equal(winner('H13b', 'H13', 'H2', 'D1', 'D2', 'D3'), 'a');
    assert.equal(winner('H2', 'H13', 'H13b', 'D1', 'D2', 'D3'), 'b');
    assert.equal(winner('H2', 'S13b', 'H3', 'S13', 'D2', 'D3'), 'b'); // the twin of the second time round comes too late
    assert.equal(winner('H2', 'H3', 'Z4', 'Z1', 'Z2', 'Z3'), 'c');
    assert.equal(winner('N3', 'N1', 'N2', 'N4', 'H4', 'H4b'), 'b');
    assert.equal(winner('N2', 'N1', 'N3', 'Z1', 'N4', 'Z2'), 'a');
    const s = round({ a: ['H2', 'S13'], b: ['S13b', 'D1'], c: ['H3', 'D2'] });
    const done = play(s, 'H2', 'S13b', 'H3', 'S13', 'D1', 'D2').completedTricks[0]!;
    assert.equal(done.cards[trickWinnerIndex(done.cards, 'spades')]!.card.id, 'S13b');
  });

  test('the first coloured card of the trick has to be followed both times round', () => {
    let s = round({ a: ['H5', 'C2', 'H1', 'C3'], b: ['H9', 'H4', 'D8', 'C4'], c: ['D7', 'D1', 'C5', 'S2'] });
    s = play(s, 'H5', 'H9', 'D7', 'H1');
    assert.deepEqual(legalPlaysInState(s, 'b').map((c) => c.id), ['H4']);
    s = play(s, 'H4');
    assert.deepEqual(legalPlaysInState(s, 'c').length, 3); // no Crimson: anything
  });

  test('bots play whole games of it, alone and together with every other mode, and every trick is won', () => {
    let games = 0;
    for (const n of [3, 4, 5, 8, 12]) for (const [i, modifiers] of [{}, { halfBlind: true, sideBets: true }, { chaos: true, doubleEdge: true }, { wild: true, ...(n % 2 ? {} : { teams: true }) }].entries()) {
      const decks = 2 + (i % 2);
      let s = createGame({ players: players(n), config: stacked(n, { modifiers, decks, rounds: Math.min(5, stacked(n, { decks }).rounds) }), seed: 100 * n + i });
      for (let step = 0; s.phase !== 'gameOver'; step++) {
        assert.ok(step < 5000);
        if (s.phase === 'roundOver') { s = must(s, { type: 'startNextRound' }); continue; }
        const id = currentPlayerId(s)!;
        const move = chooseBotMove(getPlayerView(s, id), (['easy', 'medium', 'hard'] as const)[step % 3]!, { rng: createRng(step), seen: cardsPlayedThisRound(s) });
        s = must(s, { ...move, playerId: id } as Action);
        assert.ok(s.currentTrick.length < 2 * n);
      }
      for (const r of s.history) assert.equal(Object.values(r.tricksWon).reduce((a, b) => a + b, 0), r.round);
      games++;
    }
    assert.equal(games, 20);
  });
});
