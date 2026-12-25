import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAction,
  classifyTrick,
  createConfig,
  createGame,
  createRng,
  currentPlayerId,
  gameMetrics,
  legalPlaysInState,
  summarizeMetrics,
} from '../src/index.ts';
import type { GameState } from '../src/index.ts';
import { jes, num, players, trick, wiz } from './helpers.ts';

/** A whole game with random legal moves (and every special step answered). */
function play(n: number, seed: number, opts = {}): GameState {
  const rng = createRng(seed);
  let s = createGame({ players: players(n), config: createConfig({ playerCount: n, ...opts }), seed });
  const must = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  };
  for (let guard = 0; s.phase !== 'gameOver'; guard++) {
    assert.ok(guard < 100_000);
    const pid = currentPlayerId(s)!;
    if (s.phase === 'roundOver') must({ type: 'startNextRound' });
    else if (s.phase === 'chooseTrump') must({ type: 'chooseTrump', playerId: pid, suit: 'clubs' });
    else if (s.phase === 'adjustBids') must({ type: 'skipAdjust', playerId: pid });
    else if (s.phase === 'duel') {
      const taken = new Set(Object.values(s.duel!.guesses));
      let g = 1;
      while (taken.has(g)) g++;
      must({ type: 'duelGuess', playerId: pid, guess: g });
    } else if (s.phase === 'bidding') {
      const bid = Math.floor(rng() * (s.round + 1));
      if (!applyAction(s, { type: 'bid', playerId: pid, bid }).ok) must({ type: 'bid', playerId: pid, bid: bid === 0 ? 1 : 0 });
      else must({ type: 'bid', playerId: pid, bid });
    } else {
      const legal = legalPlaysInState(s, pid);
      must({ type: 'play', playerId: pid, cardId: legal[Math.floor(rng() * legal.length)]!.id });
    }
  }
  return s;
}

describe('metrics (X03)', () => {
  test('how a trick was won: Sorcerer, trump, lead colour, or only Jesters', () => {
    const w = (cards: ReturnType<typeof trick>, winner: number) => ({ cards, winner: `p${winner}` });
    assert.equal(classifyTrick(w(trick(num('hearts', 3), wiz(), num('hearts', 13)), 1), 'hearts'), 'wizard');
    assert.equal(classifyTrick(w(trick(num('hearts', 3), num('spades', 2)), 1), 'spades'), 'trump');
    assert.equal(classifyTrick(w(trick(num('hearts', 3), num('hearts', 9)), 1), 'spades'), 'lead');
    assert.equal(classifyTrick(w(trick(jes(), jes()), 0), null), 'jester');
  });

  test('a whole game: every bid and every trick is counted once', () => {
    const s = play(4, 3);
    const m = gameMetrics(s);
    const rounds = s.config.rounds;
    assert.equal(m.bidCount, 4 * rounds);
    assert.equal(m.bids.zero + m.bids.one + m.bids.twoPlus, m.bidCount);
    const tricks = m.trickWins.wizard + m.trickWins.trump + m.trickWins.lead + m.trickWins.jester;
    assert.equal(tricks, (rounds * (rounds + 1)) / 2);
    // Exact bids are the rounds with a positive score.
    const positive = s.history.reduce((a, r) => a + s.players.filter((p) => r.scoreDelta[p.id]! > 0).length, 0);
    assert.equal(m.exact, positive);
    assert.deepEqual(m.finalScores, s.players.map((p) => s.scores[p.id]));
    assert.equal(m.scoreSpread, Math.max(...m.finalScores) - Math.min(...m.finalScores));
    assert.ok(m.winnerSeat !== null && m.winnerSeat >= 0);
    assert.equal(m.bidsByHand[1]!.zero + m.bidsByHand[1]!.one, 4, 'round 1: four bids of 0 or 1');
    assert.equal(JSON.stringify(m).includes('Player'), false, 'no player names');
  });

  test('under chaos a bid is judged on the tricks of the player holding the cards', () => {
    const s = play(4, 5, { modifiers: { chaos: true } });
    const m = gameMetrics(s);
    const hits = s.history.reduce((a, r) => a + s.players.filter((p) => r.chaos![p.id]!.asBidder > 0).length, 0);
    assert.equal(m.exact, hits);
    assert.deepEqual(m.modifiers, ['chaos']);
  });

  test('the summary averages several games into shares that add up to 1', () => {
    const sum = summarizeMetrics([gameMetrics(play(5, 1)), gameMetrics(play(5, 2))]);
    assert.equal(sum.games, 2);
    const close = (x: number) => assert.ok(Math.abs(x - 1) < 0.01, String(x));
    close(sum.bidShares.zero + sum.bidShares.one + sum.bidShares.twoPlus);
    close(sum.trickShares.wizard + sum.trickShares.trump + sum.trickShares.lead + sum.trickShares.jester);
    assert.ok(sum.exactRate > 0 && sum.exactRate < 1);
  });
});
