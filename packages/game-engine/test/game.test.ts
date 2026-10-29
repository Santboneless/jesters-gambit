import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAction,
  createConfig,
  createGame,
  createRng,
  currentPlayerId,
  getPlayerView,
  legalPlays,
} from '../src/index.ts';
import type { Action, GameState } from '../src/index.ts';
import { players } from './helpers.ts';

function must(state: GameState, action: Action): GameState {
  const r = applyAction(state, action);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.state;
}

/** Find a seed whose round-1 turn-up satisfies `pred`. */
function seedWhere(n: number, pred: (s: GameState) => boolean, opts = {}): GameState {
  for (let seed = 1; seed < 10_000; seed++) {
    const s = createGame({ players: players(n), config: createConfig({ playerCount: n, ...opts }), seed });
    if (pred(s)) return s;
  }
  throw new Error('no seed found');
}

/** Play a whole game with random legal moves; returns the final state. */
function simulate(n: number, seed: number, opts = {}): GameState {
  const rng = createRng(seed * 7919);
  let s = createGame({ players: players(n), config: createConfig({ playerCount: n, ...opts }), seed });
  let guard = 0;
  while (s.phase !== 'gameOver') {
    if (++guard > 100_000) throw new Error('game did not terminate');
    const pid = currentPlayerId(s);
    if (s.phase === 'roundOver') s = must(s, { type: 'startNextRound' });
    else if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid!, suit: 'clubs' });
    else if (s.phase === 'bidding') {
      let r = applyAction(s, { type: 'bid', playerId: pid!, bid: Math.floor(rng() * (s.round + 1)) });
      if (!r.ok) r = applyAction(s, { type: 'bid', playerId: pid!, bid: 0 });
      if (!r.ok) r = applyAction(s, { type: 'bid', playerId: pid!, bid: 1 });
      assert.ok(r.ok);
      s = r.state;
    } else {
      const legal = legalPlays(s.hands[pid!]!, s.currentTrick);
      const card = legal[Math.floor(rng() * legal.length)]!;
      s = must(s, { type: 'play', playerId: pid!, cardId: card.id });
    }
  }
  return s;
}

describe('deal and turn order', () => {
  test('round 1: dealer is seat 0, bidding and first lead start left of dealer', () => {
    const s = seedWhere(4, (g) => g.phase === 'bidding');
    assert.equal(s.round, 1);
    assert.equal(s.dealerIndex, 0);
    assert.equal(currentPlayerId(s), 'p1');
    for (const p of s.players) assert.equal(s.hands[p.id]!.length, 1);
    assert.equal(s.stock.length, 60 - 4);
  });

  test('dealer rotates each round', () => {
    let s = seedWhere(3, (g) => g.phase === 'bidding');
    const dealers = [s.dealerIndex];
    for (let i = 0; i < 3; i++) {
      // play the round out quickly
      while (s.phase !== 'roundOver') {
        const pid = currentPlayerId(s)!;
        if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid, suit: 'hearts' });
        else if (s.phase === 'bidding') s = must(s, { type: 'bid', playerId: pid, bid: 0 });
        else s = must(s, { type: 'play', playerId: pid, cardId: legalPlays(s.hands[pid]!, s.currentTrick)[0]!.id });
      }
      s = must(s, { type: 'startNextRound' });
      dealers.push(s.dealerIndex);
    }
    assert.deepEqual(dealers, [0, 1, 2, 0]);
  });

  test('same seed → identical deal (deterministic)', () => {
    const cfg = createConfig({ playerCount: 5 });
    const a = createGame({ players: players(5), config: cfg, seed: 42 });
    const b = createGame({ players: players(5), config: cfg, seed: 42 });
    assert.deepEqual(a, b);
  });
});

describe('trump determination', () => {
  test('number card turned up sets the trump suit', () => {
    const s = seedWhere(4, (g) => g.stock[0]!.kind === 'number');
    assert.equal(s.trump.suit, (s.stock[0] as { suit: string }).suit);
    assert.equal(s.phase, 'bidding');
  });
  test('Jester turned up: no trump', () => {
    const s = seedWhere(4, (g) => g.stock[0]!.kind === 'jester');
    assert.equal(s.trump.suit, null);
    assert.equal(s.phase, 'bidding');
  });
  test('Wizard turned up: only the dealer chooses, then bidding starts left of dealer', () => {
    const s = seedWhere(4, (g) => g.stock[0]!.kind === 'wizard');
    assert.equal(s.phase, 'chooseTrump');
    assert.equal(currentPlayerId(s), 'p0');
    const wrong = applyAction(s, { type: 'chooseTrump', playerId: 'p1', suit: 'hearts' });
    assert.equal(!wrong.ok && wrong.error.code, 'NOT_YOUR_TURN');
    const bad = applyAction(s, { type: 'chooseTrump', playerId: 'p0', suit: 'stars' as never });
    assert.equal(!bad.ok && bad.error.code, 'INVALID_SUIT');
    const ok = must(s, { type: 'chooseTrump', playerId: 'p0', suit: 'diamonds' });
    assert.equal(ok.trump.suit, 'diamonds');
    assert.equal(ok.trump.chosenByDealer, true);
    assert.equal(currentPlayerId(ok), 'p1');
  });
  test('final round has no trump (original: all cards dealt)', () => {
    const s = simulateUntilRound(6, 10);
    assert.equal(s.stock.length, 0);
    assert.equal(s.trump.suit, null);
  });
  test('expanded final round has no trump even with undealt cards (8 players)', () => {
    const s = simulateUntilRound(8, 10);
    assert.equal(s.stock.length, 2);
    assert.equal(s.trump.suit, null);
    assert.equal(s.trump.card, null);
  });
});

function simulateUntilRound(n: number, target: number): GameState {
  let s = createGame({ players: players(n), config: createConfig({ playerCount: n }), seed: 99 });
  while (s.round < target) {
    const pid = currentPlayerId(s);
    if (s.phase === 'roundOver') s = must(s, { type: 'startNextRound' });
    else if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid!, suit: 'hearts' });
    else if (s.phase === 'bidding') s = must(s, { type: 'bid', playerId: pid!, bid: 0 });
    else s = must(s, { type: 'play', playerId: pid!, cardId: legalPlays(s.hands[pid!]!, s.currentTrick)[0]!.id });
  }
  return s;
}

describe('bidding', () => {
  const start = () => seedWhere(3, (g) => g.phase === 'bidding');
  test('rejects out-of-turn, out-of-range and non-integer bids without changing state', () => {
    const s = start();
    const snapshot = structuredClone(s);
    for (const [action, code] of [
      [{ type: 'bid', playerId: 'p2', bid: 0 }, 'NOT_YOUR_TURN'],
      [{ type: 'bid', playerId: 'p1', bid: 2 }, 'INVALID_BID'],
      [{ type: 'bid', playerId: 'p1', bid: -1 }, 'INVALID_BID'],
      [{ type: 'bid', playerId: 'p1', bid: 0.5 }, 'INVALID_BID'],
      [{ type: 'bid', playerId: 'ghost', bid: 0 }, 'UNKNOWN_PLAYER'],
      [{ type: 'play', playerId: 'p1', cardId: 'H1' }, 'WRONG_PHASE'],
      [{ type: 'startNextRound' }, 'WRONG_PHASE'],
    ] as const) {
      const r = applyAction(s, action as Action);
      assert.equal(!r.ok && r.error.code, code, JSON.stringify(action));
    }
    assert.deepEqual(s, snapshot, 'input state must never be mutated');
  });

  test('after the dealer bids, play starts left of the dealer', () => {
    let s = start();
    s = must(s, { type: 'bid', playerId: 'p1', bid: 1 });
    s = must(s, { type: 'bid', playerId: 'p2', bid: 0 });
    s = must(s, { type: 'bid', playerId: 'p0', bid: 1 });
    assert.equal(s.phase, 'playing');
    assert.equal(currentPlayerId(s), 'p1');
  });

  test('optional house rule: dealer may not make bids sum to hand size', () => {
    let s = seedWhere(3, (g) => g.phase === 'bidding', { forbidBidSumEqualsHandSize: true });
    s = must(s, { type: 'bid', playerId: 'p1', bid: 1 });
    s = must(s, { type: 'bid', playerId: 'p2', bid: 0 });
    const r = applyAction(s, { type: 'bid', playerId: 'p0', bid: 0 });
    assert.equal(!r.ok && r.error.code, 'BID_SUM_FORBIDDEN');
    assert.ok(applyAction(s, { type: 'bid', playerId: 'p0', bid: 1 }).ok);
  });
});

describe('playing', () => {
  test('rejects a card not in hand and a card that fails to follow suit', () => {
    // Find a 3-player game in round 1 … play out to round 2+ until a follow-suit situation arises.
    let s = createGame({ players: players(3), config: createConfig({ playerCount: 3 }), seed: 5 });
    let sawFollowRejection = false;
    let guard = 0;
    while (s.phase !== 'gameOver' && !sawFollowRejection && guard++ < 5000) {
      const pid = currentPlayerId(s);
      if (s.phase === 'roundOver') { s = must(s, { type: 'startNextRound' }); continue; }
      if (s.phase === 'chooseTrump') { s = must(s, { type: 'chooseTrump', playerId: pid!, suit: 'hearts' }); continue; }
      if (s.phase === 'bidding') { s = must(s, { type: 'bid', playerId: pid!, bid: 0 }); continue; }
      const hand = s.hands[pid!]!;
      const legal = new Set(legalPlays(hand, s.currentTrick).map((c) => c.id));
      const illegal = hand.find((c) => !legal.has(c.id));
      if (illegal) {
        const r = applyAction(s, { type: 'play', playerId: pid!, cardId: illegal.id });
        assert.equal(!r.ok && r.error.code, 'MUST_FOLLOW_SUIT');
        sawFollowRejection = true;
      }
      const notMine = s.players.map((p) => p.id).filter((id) => id !== pid).flatMap((id) => s.hands[id]!)[0];
      if (notMine) {
        const r = applyAction(s, { type: 'play', playerId: pid!, cardId: notMine.id });
        assert.equal(!r.ok && r.error.code, 'CARD_NOT_IN_HAND');
      }
      s = must(s, { type: 'play', playerId: pid!, cardId: [...legal][0]! });
    }
    assert.ok(sawFollowRejection);
  });

  test('trick winner leads the next trick', () => {
    let s = simulateUntilRound(4, 3);
    while (s.phase !== 'playing') {
      const pid = currentPlayerId(s)!;
      s = s.phase === 'chooseTrump'
        ? must(s, { type: 'chooseTrump', playerId: pid, suit: 'hearts' })
        : must(s, { type: 'bid', playerId: pid, bid: 1 });
    }
    for (let i = 0; i < 4; i++) {
      const pid = currentPlayerId(s)!;
      s = must(s, { type: 'play', playerId: pid, cardId: legalPlays(s.hands[pid]!, s.currentTrick)[0]!.id });
    }
    assert.equal(s.completedTricks.length, 1);
    assert.equal(currentPlayerId(s), s.completedTricks[0]!.winner);
  });
});

describe('full games (random legal play)', () => {
  for (const n of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    test(`${n} players: game ends with consistent scores`, () => {
      const s = simulate(n, n * 31);
      assert.equal(s.history.length, s.config.rounds);
      for (const r of s.history) {
        const tricks = Object.values(r.tricksWon).reduce((a, b) => a + b, 0);
        assert.equal(tricks, r.round, 'every trick has exactly one winner');
      }
      for (const p of s.players) {
        const sum = s.history.reduce((a, r) => a + r.scoreDelta[p.id]!, 0);
        assert.equal(s.scores[p.id], sum);
        assert.equal(s.hands[p.id]!.length, 0);
      }
      assert.equal(applyAction(s, { type: 'startNextRound' }).ok, false);
    });
  }
  test('12 players, every preset, with the bid-sum house rule', () => {
    for (const preset of ['balanced', 'proportional', 'conservative']) {
      const s = simulate(12, 7, { preset, forbidBidSumEqualsHandSize: true });
      assert.equal(s.phase, 'gameOver');
      for (const r of s.history) {
        const bids = Object.values(r.bids).reduce((a, b) => a + b, 0);
        assert.notEqual(bids, r.round);
      }
    }
  });
});

describe('player view (no hidden information leaks)', () => {
  test('a player sees only their own hand; no seed or stock', () => {
    const s = simulateUntilRound(5, 4);
    const view = getPlayerView(s, 'p2');
    assert.deepEqual(view.hand, s.hands['p2']);
    const json = JSON.stringify(view);
    assert.ok(!('seed' in view) && !('stock' in view) && !('hands' in view));
    for (const id of ['p0', 'p1', 'p3', 'p4']) {
      for (const card of s.hands[id]!) {
        const visible = s.currentTrick.some((t) => t.card.id === card.id) || s.trump.card?.id === card.id;
        if (!visible) assert.ok(!json.includes(`"id":"${card.id}"`), `leaked ${card.id} of ${id}`);
      }
    }
    assert.equal(view.players.find((p) => p.id === 'p0')!.handCount, s.hands['p0']!.length);
  });
  test('legalCardIds only for the player whose turn it is to play', () => {
    let s = simulateUntilRound(3, 2);
    while (s.phase !== 'playing') {
      const pid = currentPlayerId(s)!;
      s = s.phase === 'chooseTrump'
        ? must(s, { type: 'chooseTrump', playerId: pid, suit: 'hearts' })
        : must(s, { type: 'bid', playerId: pid, bid: 0 });
    }
    const toAct = currentPlayerId(s)!;
    assert.ok(getPlayerView(s, toAct).legalCardIds.length > 0);
    for (const p of s.players.filter((p) => p.id !== toAct)) {
      assert.deepEqual(getPlayerView(s, p.id).legalCardIds, []);
    }
    assert.deepEqual(getPlayerView(s, null).hand, []);
  });
});
