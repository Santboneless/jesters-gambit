import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAction,
  chooseBotMove,
  createConfig,
  createGame,
  createRng,
  currentPlayerId,
  getPlayerView,
  legalPlays,
  chaosScores,
  createDeck,
  legalPlaysInState,
  scoreForRound,
  roundLimits,
  scoreSideBet,
  withDuel,
} from '../src/index.ts';
import type { Action, CoinSide, GameState } from '../src/index.ts';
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

/** A finished game that goes on to the coin between the given seats, as if they had tied. */
function duelBetween(seats: number[], n = 4, seed = 3): GameState {
  const s = structuredClone(simulate(n, seed));
  const ids = seats.map((i) => s.players[i]!.id);
  for (const id of ids) s.scores[id] = 500;
  return withDuel(s, ids);
}

/** Play a whole game with random legal moves; returns the final state. */
function simulate(n: number, seed: number, opts = {}): GameState {
  return simulateUntil(n, seed, (s) => s.phase === 'gameOver', opts);
}

/** Play random legal moves (calls of the coin included) until `stop` holds. */
function simulateUntil(n: number, seed: number, stop: (s: GameState) => boolean, opts = {}, bots: readonly string[] = []): GameState {
  const rng = createRng(seed * 7919);
  let s = createGame({ players: players(n).map((p) => (bots.includes(p.id) ? { ...p, bot: true as const } : p)), config: createConfig({ playerCount: n, ...opts }), seed });
  let guard = 0;
  while (!stop(s)) {
    if (++guard > 100_000) throw new Error('game did not terminate');
    const pid = currentPlayerId(s);
    if (s.phase === 'roundOver') s = must(s, { type: 'startNextRound' });
    else if (s.phase === 'duel') s = must(s, { type: 'callCoin', playerId: pid!, side: 'crown' });
    else if (s.phase === 'adjustBids') s = must(s, { type: 'skipAdjust', playerId: pid! });
    else if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid!, suit: 'clubs' });
    else if (s.phase === 'bidding') {
      let r = applyAction(s, { type: 'bid', playerId: pid!, bid: Math.floor(rng() * (s.round + 1)) });
      if (!r.ok) r = applyAction(s, { type: 'bid', playerId: pid!, bid: 0 });
      if (!r.ok) r = applyAction(s, { type: 'bid', playerId: pid!, bid: 1 });
      assert.ok(r.ok);
      s = r.state;
    } else {
      const legal = legalPlaysInState(s, pid!);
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
        else s = must(s, { type: 'play', playerId: pid, cardId: legalPlaysInState(s, pid)[0]!.id });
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
  test('standard rule — Jester turned up: no trump', () => {
    const s = seedWhere(4, (g) => g.stock[0]!.kind === 'jester', { trumpRule: 'standard' });
    assert.equal(s.trump.eachTrickLead, false);
    assert.equal(s.trump.suit, null);
    assert.equal(s.phase, 'bidding');
  });
  test('standard rule — Sorcerer turned up: only the dealer chooses, then bidding starts left of dealer', () => {
    const s = seedWhere(4, (g) => g.stock[0]!.kind === 'wizard', { trumpRule: 'standard' });
    assert.equal(s.phase, 'chooseTrump');
    assert.equal(currentPlayerId(s), 'p0');
    const wrong = applyAction(s, { type: 'chooseTrump', playerId: 'p1', suit: 'hearts' });
    assert.equal(!wrong.ok && wrong.error.code, 'NOT_YOUR_TURN');
    const bad = applyAction(s, { type: 'chooseTrump', playerId: 'p0', suit: 'stars' as never });
    assert.equal(!bad.ok && bad.error.code, 'INVALID_SUIT');
    const ok = must(s, { type: 'chooseTrump', playerId: 'p0', suit: 'diamonds' });
    assert.equal(ok.trump.suit, 'diamonds');
    assert.equal(ok.trump.decidedBy, 'dealer');
    assert.equal(currentPlayerId(ok), 'p1');
  });
  test('standard rule — final round has no trump (original: all cards dealt)', () => {
    const s = simulateUntilRound(6, 10, { trumpRule: 'standard' });
    assert.equal(s.stock.length, 0);
    assert.equal(s.trump.suit, null);
  });
  test('standard rule — expanded final round has no trump even with undealt cards (8 players)', () => {
    const s = simulateUntilRound(8, 10, { trumpRule: 'standard' });
    assert.equal(s.stock.length, 2);
    assert.equal(s.trump.suit, null);
    assert.equal(s.trump.card, null);
  });
});

function simulateUntilRound(n: number, target: number, opts = {}): GameState {
  let s = createGame({ players: players(n), config: createConfig({ playerCount: n, ...opts }), seed: 99 });
  while (s.round < target) {
    const pid = currentPlayerId(s);
    if (s.phase === 'roundOver') s = must(s, { type: 'startNextRound' });
    else if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid!, suit: 'hearts' });
    else if (s.phase === 'bidding') s = must(s, { type: 'bid', playerId: pid!, bid: 0 });
    else s = must(s, { type: 'play', playerId: pid!, cardId: legalPlaysInState(s, pid!)[0]!.id });
  }
  return s;
}

describe('trump rule "leadEachTrick" (default house rule)', () => {
  /** Bid 0 for everyone, then return the state at the start of play. */
  const toPlay = (g: GameState): GameState => {
    let s = g;
    while (s.phase === 'bidding') s = must(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: 0 });
    return s;
  };

  test('is the default', () => {
    assert.equal(createConfig({ playerCount: 4 }).trumpRule, 'leadEachTrick');
    assert.equal(createConfig({ playerCount: 9 }).trumpRule, 'leadEachTrick');
  });

  for (const kind of ['wizard', 'jester'] as const) {
    test(`${kind} turned up: nobody chooses (not even the dealer), bidding starts, no fixed trump`, () => {
      const s = seedWhere(4, (g) => g.stock[0]!.kind === kind);
      assert.equal(s.phase, 'bidding');
      assert.equal(currentPlayerId(s), 'p1');
      assert.deepEqual([s.trump.suit, s.trump.eachTrickLead, s.trump.decidedBy], [null, true, null]);
      const r = applyAction(s, { type: 'chooseTrump', playerId: 'p0', suit: 'hearts' });
      assert.equal(!r.ok && r.error.code, 'WRONG_PHASE');
    });
  }

  test('number card turned up: trump is fixed for the round as usual', () => {
    const s = seedWhere(4, (g) => g.stock[0]!.kind === 'number');
    assert.equal(s.trump.eachTrickLead, false);
    assert.equal(s.trump.decidedBy, 'turnedUp');
  });

  test('final round: no card turned up, each trick decided by its lead colour', () => {
    const s = simulateUntilRound(6, 10);
    assert.equal(s.trump.card, null);
    assert.equal(s.trump.eachTrickLead, true);
  });

  test('each trick is won by the highest card of the colour its leader opened with; trump never becomes fixed', () => {
    let checkedTricks = 0;
    for (let seed = 1; seed < 400 && checkedTricks < 40; seed++) {
      let s = createGame({ players: players(4), config: createConfig({ playerCount: 4 }), seed });
      while (s.round < 4) s = must(finishRound(s), { type: 'startNextRound' });
      if (!s.trump.eachTrickLead) continue;
      s = toPlay(s);
      const leadColours = new Set<string>();
      while (s.phase === 'playing') {
        const pid = currentPlayerId(s)!;
        const legal = legalPlaysInState(s, pid);
        // Prefer an off-colour card when allowed, so non-lead colours get a chance to "win".
        const lead = s.currentTrick.find((p) => p.card.kind === 'number')?.card;
        const off = legal.find((c) => c.kind === 'number' && lead?.kind === 'number' && c.suit !== lead.suit);
        s = must(s, { type: 'play', playerId: pid, cardId: (off ?? legal[0]!).id });
        assert.equal(s.trump.suit, null, 'no fixed trump during the round');
        if (s.currentTrick.length === 0) {
          const t = s.completedTricks.at(-1)!;
          const wizard = t.cards.find((p) => p.card.kind === 'wizard');
          const firstNumber = t.cards.find((p) => p.card.kind === 'number');
          let expected: string;
          if (wizard) expected = wizard.playerId;
          else if (!firstNumber) expected = t.cards[0]!.playerId; // all Jesters
          else {
            const colour = (firstNumber.card as { suit: string }).suit;
            leadColours.add(colour);
            expected = t.cards
              .filter((p) => p.card.kind === 'number' && p.card.suit === colour)
              .sort((x, y) => (y.card as { rank: number }).rank - (x.card as { rank: number }).rank)[0]!.playerId;
          }
          assert.equal(t.winner, expected);
          checkedTricks++;
        }
      }
    }
    assert.ok(checkedTricks >= 40, `checked ${checkedTricks} tricks`);
  });
});

/** Play out the current round with first-legal-card play and bids of 0. */
function finishRound(g: GameState): GameState {
  let s = g;
  while (s.phase !== 'roundOver' && s.phase !== 'gameOver') {
    const pid = currentPlayerId(s)!;
    if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid, suit: 'hearts' });
    else if (s.phase === 'bidding') s = must(s, { type: 'bid', playerId: pid, bid: 0 });
    else s = must(s, { type: 'play', playerId: pid, cardId: legalPlaysInState(s, pid)[0]!.id });
  }
  return s;
}

describe('house rule: trump instead of following', () => {
  /** Find a moment where the player to act holds the led suit AND a trump of another colour. */
  function findTrumpChoice(opts: object): { s: GameState; pid: string; trumpCard: string } {
    for (let seed = 1; seed < 500; seed++) {
      let s = createGame({ players: players(3), config: createConfig({ playerCount: 3, ...opts }), seed });
      while (s.round < 6) s = must(finishRound(s), { type: 'startNextRound' });
      while (s.phase === 'bidding' || s.phase === 'chooseTrump') {
        const pid = currentPlayerId(s)!;
        s = s.phase === 'chooseTrump'
          ? must(s, { type: 'chooseTrump', playerId: pid, suit: 'hearts' })
          : must(s, { type: 'bid', playerId: pid, bid: 0 });
      }
      while (s.phase === 'playing') {
        const pid = currentPlayerId(s)!;
        const led = s.currentTrick.find((p) => p.card.kind === 'number')?.card;
        const trump = s.trump.suit;
        const hand = s.hands[pid]!;
        if (led?.kind === 'number' && trump && led.suit !== trump && !s.currentTrick.some((p) => p.card.kind === 'wizard')) {
          const hasLed = hand.some((c) => c.kind === 'number' && c.suit === led.suit);
          const t = hand.find((c) => c.kind === 'number' && c.suit === trump);
          if (hasLed && t) return { s, pid, trumpCard: t.id };
        }
        s = must(s, { type: 'play', playerId: pid, cardId: legalPlaysInState(s, pid)[0]!.id });
      }
    }
    throw new Error('no situation found');
  }

  test('is on by default', () => {
    assert.equal(createConfig({ playerCount: 4 }).mayTrumpInsteadOfFollowing, true);
  });
  test('on: a player holding the led suit may play a trump instead', () => {
    const { s, pid, trumpCard } = findTrumpChoice({});
    assert.ok(getPlayerView(s, pid).legalCardIds.includes(trumpCard));
    assert.ok(applyAction(s, { type: 'play', playerId: pid, cardId: trumpCard }).ok);
  });
  test('off (official rules): the same play is rejected', () => {
    const { s, pid, trumpCard } = findTrumpChoice({ mayTrumpInsteadOfFollowing: false });
    assert.ok(!getPlayerView(s, pid).legalCardIds.includes(trumpCard));
    const r = applyAction(s, { type: 'play', playerId: pid, cardId: trumpCard });
    assert.equal(!r.ok && r.error.code, 'MUST_FOLLOW_SUIT');
  });
});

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
      const legal = new Set(legalPlaysInState(s, pid!).map((c) => c.id));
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
      s = must(s, { type: 'play', playerId: pid, cardId: legalPlaysInState(s, pid)[0]!.id });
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
  for (const n of [3, 6, 8, 12]) {
    test(`${n} players, standard trump rule: game ends consistently`, () => {
      const s = simulate(n, n * 17, { trumpRule: 'standard' });
      assert.equal(s.history.length, s.config.rounds);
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

describe('tie-break with the coin (RULES.md §8)', () => {
  test('a tie for first place after the last round goes to the coin, with the tied players only', () => {
    let found: GameState | null = null;
    for (let seed = 1; seed < 400 && !found; seed++) {
      const s = simulateUntil(3, seed, (g) => g.phase === 'duel' || g.phase === 'gameOver');
      if (s.phase === 'duel') found = s;
    }
    assert.ok(found, 'no tied game found');
    const best = Math.max(...Object.values(found.scores));
    const tied = found.players.filter((p) => found!.scores[p.id] === best).map((p) => p.id);
    assert.ok(tied.length >= 2);
    assert.deepEqual(found.duel!.players, tied);
    assert.deepEqual([...found.duel!.callers, ...found.duel!.others].sort(), [...tied].sort());
    assert.equal(currentPlayerId(found), tied[0]);
    assert.ok(found.duel!.callers.includes(tied[0]!));
    assert.equal(getPlayerView(found, null).winner, null);
  });

  test('without a tie the game simply ends, and the winner is the top scorer', () => {
    for (let seed = 1; seed < 50; seed++) {
      const s = simulateUntil(3, seed, (g) => g.phase === 'duel' || g.phase === 'gameOver');
      if (s.phase !== 'gameOver') continue;
      assert.equal(s.duel, null);
      const top = [...s.players].sort((a, b) => s.scores[b.id]! - s.scores[a.id]!)[0]!;
      assert.equal(getPlayerView(s, null).winner, top.id);
      return;
    }
    assert.fail('no untied game found');
  });

  /** To the end; `call`: what is called each time. */
  const toss = (s: GameState, call: (n: number) => CoinSide = () => 'crown'): GameState => {
    for (let n = 0; s.phase === 'duel'; n++) {
      assert.ok(n < 12);
      s = must(s, { type: 'callCoin', playerId: currentPlayerId(s)!, side: call(n) });
    }
    return s;
  };

  test('people call before bots do, wherever they sit', () => {
    for (let seed = 1; seed < 400; seed++) {
      const s = simulateUntil(3, seed, (g) => g.phase === 'duel' || g.phase === 'gameOver', {}, ['p0', 'p1']);
      if (s.phase !== 'duel' || !s.duel!.players.includes('p2')) continue;
      assert.equal(s.duel!.players[0], 'p2');
      assert.equal(currentPlayerId(s), 'p2');
      return;
    }
    assert.fail('no tied game found');
  });

  test('two players: the first calls crown or cap, and one toss decides', () => {
    const s = duelBetween([1, 3]);
    assert.deepEqual([s.duel!.callers, s.duel!.others], [['p1'], ['p3']]);
    for (const id of ['p3', 'p0']) assert.equal(applyAction(s, { type: 'callCoin', playerId: id, side: 'crown' }).ok, false);
    for (const bad of ['', 'heads', 1, null]) {
      const r = applyAction(s, { type: 'callCoin', playerId: 'p1', side: bad as CoinSide });
      assert.equal(!r.ok && r.error.code, 'INVALID_CALL');
    }
    assert.equal(applyAction(s, { type: 'startNextRound' }).ok, false);
    const [crown, cap] = (['crown', 'cap'] as const).map((side) => must(s, { type: 'callCoin', playerId: 'p1', side }));
    // The coin falls as it falls, whatever is called.
    assert.equal(crown!.duel!.tosses[0]!.result, cap!.duel!.tosses[0]!.result);
    assert.notEqual(crown!.duel!.winner, cap!.duel!.winner);
    for (const e of [crown!, cap!]) {
      const { callers, others, call, result } = e.duel!.tosses[0]!;
      assert.equal(e.phase, 'gameOver');
      assert.equal(e.duel!.winner, (call === result ? callers : others)[0]);
      assert.equal(getPlayerView(e, 'p1').winner, e.duel!.winner);
      assert.equal(currentPlayerId(e), null);
    }
  });

  test('more players: two halves, one of them out with every toss, so that even twelve are done after four at most', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { duel } = toss(duelBetween(Array.from({ length: 12 }, (_, i) => i), 12, seed), (n) => ((n + seed) % 2 ? 'cap' : 'crown'));
      let left = duel!.players;
      for (const t of duel!.tosses) {
        assert.deepEqual([...t.callers, ...t.others].sort(), [...left].sort());
        assert.ok(Math.abs(t.callers.length - t.others.length) <= 1);
        assert.ok(t.callers.includes(left[0]!));
        left = t.call === t.result ? t.callers : t.others;
      }
      assert.deepEqual(left, [duel!.winner]);
      assert.ok(duel!.tosses.length <= 4 && duel!.tosses.length >= 3);
    }
  });

  test('it is fair: everybody wins equally often, whether two, three or five are tied', () => {
    for (const n of [2, 3, 5]) {
      const wins = new Map<string, number>();
      const base = duelBetween(Array.from({ length: n }, (_, i) => i), 5);
      const games = 6000;
      for (let seed = 1; seed <= games; seed++) {
        const { winner } = toss(withDuel({ ...base, seed }, base.duel!.players), (k) => ((seed >> k) % 2 ? 'cap' : 'crown')).duel!;
        wins.set(winner!, (wins.get(winner!) ?? 0) + 1);
      }
      for (let i = 0; i < n; i++) assert.ok(Math.abs((wins.get(`p${i}`) ?? 0) / games - 1 / n) < 0.025, `${n} tied: ${JSON.stringify([...wins])}`);
    }
  });

  test('the same seed and the same calls give the same tosses', () => {
    assert.deepEqual(toss(duelBetween([0, 1, 2])).duel, toss(duelBetween([0, 1, 2])).duel);
  });
});

describe('half-blind bidding (EX4)', () => {
  const blind = { modifiers: { halfBlind: true } };
  /** The state at the start of bidding in round `r` (round 1 = after createGame). */
  const atRound = (r: number, opts: object = blind, seed = 9) =>
    simulateUntil(4, seed, (s) => s.round === r && s.phase !== 'roundOver', opts);

  test('is off by default: nothing hidden', () => {
    const s = atRound(4, {});
    assert.deepEqual(s.hidden, {});
    assert.equal(getPlayerView(s, 'p0').hiddenCount, 0);
  });

  test('hides ⌊round / 2⌋ of each hand: none in round 1, one in rounds 2–3, two in rounds 4–5', () => {
    for (const [round, count] of [[1, 0], [2, 1], [3, 1], [4, 2], [5, 2]] as const) {
      const s = atRound(round);
      for (const p of s.players) {
        const ids = s.hidden?.[p.id] ?? [];
        assert.equal(ids.length, count, `round ${round}`);
        for (const id of ids) assert.ok(s.hands[p.id]!.some((c) => c.id === id));
      }
    }
  });

  test('you see the others\' hidden cards but not your own', () => {
    const s = atRound(5);
    const v = getPlayerView(s, 'p1');
    const own = s.hidden!['p1']!;
    assert.equal(v.hiddenCount, 2);
    assert.equal(v.hand.length, 3);
    assert.ok(!JSON.stringify(v).includes(`"${own[0]}"`) && !JSON.stringify(v).includes(`"${own[1]}"`));
    assert.deepEqual(Object.keys(v.othersHidden).sort(), ['p0', 'p2', 'p3']);
    for (const id of ['p0', 'p2', 'p3']) assert.deepEqual(v.othersHidden[id]!.map((c) => c.id).sort(), [...s.hidden![id]!].sort());
  });

  test('everything is revealed once the last bid is in', () => {
    let s = atRound(4);
    while (s.phase === 'bidding' || s.phase === 'chooseTrump') {
      const pid = currentPlayerId(s)!;
      s = s.phase === 'chooseTrump'
        ? must(s, { type: 'chooseTrump', playerId: pid, suit: 'hearts' })
        : applyAction(s, { type: 'bid', playerId: pid, bid: 0 }).ok ? must(s, { type: 'bid', playerId: pid, bid: 0 }) : must(s, { type: 'bid', playerId: pid, bid: 1 });
    }
    assert.equal(s.phase, 'playing');
    assert.deepEqual(s.hidden, {});
    const v = getPlayerView(s, 'p2');
    assert.equal(v.hiddenCount, 0);
    assert.equal(v.hand.length, 4);
    assert.deepEqual(v.othersHidden, {});
  });

  test('the deal is the same with or without the modifier', () => {
    assert.deepEqual(atRound(6, blind, 21).hands, atRound(6, {}, 21).hands);
  });

  test('a whole game with the modifier ends consistently', () => {
    const s = simulate(5, 77, blind);
    assert.equal(s.phase, 'gameOver');
    assert.equal(s.history.length, s.config.rounds);
  });
});

describe('teams (EX6)', () => {
  const teams = { modifiers: { teams: true } };

  test('need an even number of players', () => {
    assert.throws(() => createConfig({ playerCount: 5, ...teams }), /even number/);
    assert.equal(createConfig({ playerCount: 6, ...teams }).modifiers?.teams, true);
  });

  test('seat i plays with seat i + n/2; team totals are the sum of the partners', () => {
    const s = simulateUntil(6, 4, (g) => g.round === 3 && g.phase === 'bidding', teams);
    const v = getPlayerView(s, 'p0');
    assert.deepEqual(v.players.map((p) => p.team), [0, 1, 2, 0, 1, 2]);
    assert.deepEqual(v.teamScores, [0, 1, 2].map((t) => s.scores[`p${t}`]! + s.scores[`p${t + 3}`]!));
    assert.equal(getPlayerView(simulateUntil(4, 4, (g) => g.round === 2, {}), 'p0').teamScores, null);
  });

  test('the best team wins; a tie between two teams is one toss, whoever is in them', () => {
    let untied: GameState | null = null;
    let tied: GameState | null = null;
    for (let seed = 1; seed < 600 && !(untied && tied); seed++) {
      const s = simulateUntil(4, seed, (g) => g.phase === 'duel' || g.phase === 'gameOver', teams);
      if (s.phase === 'gameOver' && !untied) untied = s;
      if (s.phase === 'duel' && !tied) tied = s;
    }
    assert.ok(untied && tied, 'need one untied and one tied game');

    const totals = getPlayerView(untied, 'p0').teamScores!;
    const v = getPlayerView(untied, 'p0');
    assert.equal(v.winnerTeam, totals.indexOf(Math.max(...totals)));
    assert.equal(v.players.find((p) => p.id === v.winner)!.team, v.winnerTeam);

    // Both teams tied: all four players are in the duel (individual scores may differ).
    const tv = getPlayerView(tied, 'p0');
    assert.equal(tv.teamScores![0], tv.teamScores![1]);
    assert.deepEqual(tied.duel!.players, ['p0', 'p1', 'p2', 'p3']);
    let s = tied;
    assert.deepEqual([tied.duel!.callers, tied.duel!.others], [['p0', 'p2'], ['p1', 'p3']]);
    s = must(s, { type: 'callCoin', playerId: 'p0', side: 'cap' });
    assert.equal(s.phase, 'gameOver');
    const end = getPlayerView(s, 'p0');
    assert.equal(end.winnerTeam, end.players.find((p) => p.id === s.duel!.winner)!.team);
  });
});

describe('side bets (EX5)', () => {
  const bets = { modifiers: { sideBets: true } };
  const atBidding = (opts: object, seed = 5) => simulateUntil(4, seed, (g) => g.round === 3 && g.phase === 'bidding', opts);

  test('scoring: a flat 10 either way (round 3: bid 1 for yourself, 0 on Anna)', () => {
    const total = (won: number, annaWon: number) => {
      return scoreForRound(1, won) + scoreSideBet(0, annaWon);
    };
    assert.equal(total(2, 0), 0); // −10 + 10
    assert.equal(total(1, 0), 40); // +30 + 10
    assert.equal(total(0, 1), -20); // −10 − 10
    assert.equal(scoreSideBet(0, 3), -10, 'the stake is the same however far off'); // D-068
  });

  test('invalid side bets are refused: modifier off, on yourself, unknown player, too many tricks', () => {
    const off = atBidding({});
    const me = currentPlayerId(off)!;
    const other = off.players.find((p) => p.id !== me)!.id;
    const code = (s: GameState, sideBet: { target: string; tricks: number }) => {
      const r = applyAction(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: 0, sideBet });
      return !r.ok && r.error.code;
    };
    assert.equal(code(off, { target: other, tricks: 1 }), 'INVALID_SIDE_BET');
    const on = atBidding(bets);
    const actor = currentPlayerId(on)!;
    const target = on.players.find((p) => p.id !== actor)!.id;
    assert.equal(code(on, { target: actor, tricks: 1 }), 'INVALID_SIDE_BET');
    assert.equal(code(on, { target: 'nobody', tricks: 1 }), 'INVALID_SIDE_BET');
    assert.equal(code(on, { target, tricks: 4 }), 'INVALID_SIDE_BET');
    assert.ok(applyAction(on, { type: 'bid', playerId: actor, bid: 0, sideBet: { target, tricks: 3 } }).ok);
  });

  test('secret until the round ends, then scored and shown in the round result', () => {
    let s = atBidding(bets);
    const bettor = currentPlayerId(s)!;
    const target = s.players.find((p) => p.id !== bettor)!.id;
    s = must(s, { type: 'bid', playerId: bettor, bid: 1, sideBet: { target, tricks: 1 } });
    assert.deepEqual(getPlayerView(s, bettor).mySideBet, { target, tricks: 1 });
    for (const p of s.players.filter((p) => p.id !== bettor)) {
      const v = getPlayerView(s, p.id);
      assert.equal(v.mySideBet, null);
      assert.ok(!JSON.stringify(v).includes(`"tricks":1`), 'no one else sees the side bet');
    }
    while (s.phase !== 'roundOver') {
      const pid = currentPlayerId(s)!;
      if (s.phase === 'bidding') s = applyAction(s, { type: 'bid', playerId: pid, bid: 0 }).ok ? must(s, { type: 'bid', playerId: pid, bid: 0 }) : must(s, { type: 'bid', playerId: pid, bid: 1 });
      else if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: pid, suit: 'clubs' });
      else s = must(s, { type: 'play', playerId: pid, cardId: legalPlaysInState(s, pid)[0]!.id });
    }
    const r = s.history.at(-1)!;
    const bet = r.sideBets![bettor]!;
    const points = scoreSideBet(1, r.tricksWon[target]!);
    assert.deepEqual(bet, { target, tricks: 1, points });
    assert.equal(r.scoreDelta[bettor], scoreForRound(1, r.tricksWon[bettor]!) + points);
    // Players without a side bet score as usual, and the next round starts with no side bets.
    for (const p of s.players.filter((p) => p.id !== bettor)) assert.equal(r.scoreDelta[p.id], scoreForRound(r.bids[p.id]!, r.tricksWon[p.id]!));
    assert.deepEqual(must(s, { type: 'startNextRound' }).sideBets, {});
  });
});

/** Place the given bids in bidding order (choosing trump first if a Sorcerer was turned up). */
function bidInOrder(state: GameState, bids: number[]): GameState {
  let s = state;
  if (s.phase === 'chooseTrump') s = must(s, { type: 'chooseTrump', playerId: currentPlayerId(s)!, suit: 'clubs' });
  for (const bid of bids) s = must(s, { type: 'bid', playerId: currentPlayerId(s)!, bid });
  return s;
}
/** Play the round out with the first legal card each time. */
function playOut(state: GameState): GameState {
  let s = state;
  while (s.phase === 'playing') {
    const pid = currentPlayerId(s)!;
    s = must(s, { type: 'play', playerId: pid, cardId: legalPlaysInState(s, pid)[0]!.id });
  }
  return s;
}
const biddingIn = (g: GameState, r: number) => g.round === r && (g.phase === 'bidding' || g.phase === 'chooseTrump');

describe('double-edged sword (EX7)', () => {
  const sword = { modifiers: { doubleEdge: true } };
  const atRound = (r: number, opts: object = sword, n = 3) => simulateUntil(n, 8, (g) => biddingIn(g, r), opts);

  test('not in rounds 1 and 2: play starts right after the bids', () => {
    assert.equal(bidInOrder(atRound(2), [0, 1, 1]).phase, 'playing');
  });

  test('the last bidder swings first; round 4: 2 / 1 / 0, the last bidder gives the second +1 → 2 / 2 / 2', () => {
    let s = bidInOrder(atRound(4), [2, 1, 0]);
    assert.equal(s.phase, 'adjustBids');
    assert.equal(s.adjust!.order[0], s.players[s.dealerIndex]!.id, 'the dealer bid last and swings first (D-068)');
    const [a, b, c] = s.adjust!.order as [string, string, string];
    assert.equal(currentPlayerId(s), a);
    s = must(s, { type: 'adjustBid', playerId: a, target: b, delta: 1 });
    assert.deepEqual([s.bids[a], s.bids[b], s.bids[c]], [2, 2, 2]);
    s = must(s, { type: 'skipAdjust', playerId: b });
    s = must(s, { type: 'skipAdjust', playerId: c });
    assert.equal(s.phase, 'playing');
    const r = playOut(s).history.at(-1)!;
    assert.deepEqual(r.originalBids, { [a]: 0, [b]: 1, [c]: 2 });
    assert.deepEqual(r.bidChanges, [{ by: a, target: b, delta: 1 }]);
    for (const id of [a, b, c]) assert.equal(r.scoreDelta[id], scoreForRound(2, r.tricksWon[id]!), 'scored on the changed bids');
  });

  test('refused: out of turn, yourself, 0, a bid below 0 or above the hand size (yours or theirs)', () => {
    const s = bidInOrder(atRound(4), [2, 1, 0]);
    const [a, b, c] = s.adjust!.order as [string, string, string];
    const code = (playerId: string, target: string, delta: number) => {
      const r = applyAction(s, { type: 'adjustBid', playerId, target, delta });
      return !r.ok && r.error.code;
    };
    assert.equal(code(b, c, 1), 'NOT_YOUR_TURN');
    assert.equal(code(a, a, 1), 'INVALID_ADJUST');
    assert.equal(code(a, b, 0), 'INVALID_ADJUST');
    assert.equal(code(a, b, -1), 'INVALID_ADJUST'); // a: 0 − 2 < 0
    assert.equal(code(a, c, 3), 'INVALID_ADJUST'); // c: 2 + 3 > 4
    assert.equal(code(a, b, 3), 'INVALID_ADJUST'); // a: 0 + 6 > 4
    assert.ok(applyAction(s, { type: 'adjustBid', playerId: a, target: c, delta: 2 }).ok); // a 4, c 4
  });

  test('"at most once per round": a player who was targeted cannot be targeted again', () => {
    let s = bidInOrder(atRound(4, { modifiers: { doubleEdge: true, doubleEdgeOnce: true } }), [1, 1, 1]);
    const [a, b, c] = s.adjust!.order as [string, string, string];
    s = must(s, { type: 'adjustBid', playerId: a, target: c, delta: 1 });
    const r = applyAction(s, { type: 'adjustBid', playerId: b, target: c, delta: 1 });
    assert.equal(!r.ok && r.error.code, 'INVALID_ADJUST');
    // Unlimited (the default) allows it.
    let u = bidInOrder(atRound(4), [1, 1, 1]);
    u = must(u, { type: 'adjustBid', playerId: a, target: c, delta: 1 });
    assert.ok(applyAction(u, { type: 'adjustBid', playerId: b, target: c, delta: 1 }).ok);
  });

  test('the bid-sum house rule only checks the original bids', () => {
    // Round 4: 1 + 0 + 0 = 1 is allowed. The last bidder gives the second +1: 2 + 1 + 1 = 4, the hand size,
    // which the house rule would forbid for an original bid; after the bids it is allowed.
    let s = bidInOrder(atRound(4, { modifiers: { doubleEdge: true }, forbidBidSumEqualsHandSize: true }), [1, 0, 0]);
    const [a, b] = s.adjust!.order as [string, string, string];
    s = must(s, { type: 'adjustBid', playerId: a, target: b, delta: 1 });
    assert.equal(Object.values(s.bids).reduce((x, y) => x! + y!, 0), 4);
  });
});

describe('half-blind in long rounds (D-068)', () => {
  test('never more than three hidden cards', () => {
    for (const [round, hidden] of [[5, 2], [6, 3], [7, 3], [12, 3]] as const) {
      const g = simulateUntil(4, 3, (x) => biddingIn(x, round), { modifiers: { halfBlind: true } });
      for (const p of g.players) assert.equal(getPlayerView(g, p.id).hiddenCount, hidden, `round ${round}`);
    }
  });
});

describe('absolute chaos (EX8)', () => {
  const chaos = { modifiers: { chaos: true } };

  test('scoring examples from the roadmap (bid 1, played by the left neighbour)', () => {
    assert.deepEqual(chaosScores(1, 0), { bidder: -10, holder: 0 });
    assert.deepEqual(chaosScores(1, 1), { bidder: 30, holder: 30 });
    assert.deepEqual(chaosScores(1, 2), { bidder: 0, holder: -10 });
  });

  test('after the bids every hand passes to the left, and the bid goes with it', () => {
    const before = simulateUntil(4, 6, (g) => biddingIn(g, 3), chaos);
    const handsBefore = structuredClone(before.hands);
    const s = bidInOrder(before, [0, 1, 2, 1]);
    assert.equal(s.phase, 'playing');
    s.players.forEach((p, seat) => {
      const holder = s.players[(seat + 1) % 4]!.id;
      assert.deepEqual(s.hands[holder], handsBefore[p.id]);
      assert.equal(s.handFrom![holder], p.id);
    });
    const v = getPlayerView(s, 'p1');
    assert.equal(v.players[1]!.holdsHandOf, 'p0');
    assert.equal(v.players[1]!.playBid, s.bids['p0']);
  });

  test('everyone scores as bidder and as holder', () => {
    const end = playOut(bidInOrder(simulateUntil(4, 6, (g) => biddingIn(g, 3), chaos), [0, 1, 2, 1]));
    const r = end.history.at(-1)!;
    for (const [holder, bidder] of Object.entries(r.handFrom!)) {
      const { bidder: b, holder: h } = chaosScores(r.bids[bidder]!, r.tricksWon[holder]!);
      assert.equal(r.chaos![bidder]!.asBidder, b);
      assert.equal(r.chaos![holder]!.asHolder, h);
    }
    for (const p of end.players) assert.equal(r.scoreDelta[p.id], r.chaos![p.id]!.asBidder + r.chaos![p.id]!.asHolder);
  });

  test('half-blind cards are revealed before the hands pass', () => {
    const s = bidInOrder(simulateUntil(4, 6, (g) => biddingIn(g, 4), { modifiers: { chaos: true, halfBlind: true } }), [1, 1, 1, 0]);
    assert.equal(s.phase, 'playing');
    assert.equal(getPlayerView(s, 'p2').hiddenCount, 0);
    assert.equal(getPlayerView(s, 'p2').hand.length, 4);
  });

  test('every modifier at once: whole games end consistently', () => {
    for (const seed of [1, 2, 3]) {
      const g = simulate(4, seed, { modifiers: { halfBlind: true, teams: true, sideBets: true, doubleEdge: true, chaos: true } });
      assert.equal(g.phase, 'gameOver');
      assert.equal(g.history.length, g.config.rounds);
      for (const p of g.players) assert.equal(g.scores[p.id], g.history.reduce((a, r) => a + r.scoreDelta[p.id]!, 0));
    }
  });
});

describe('extra colours (EX2), cards per colour (EX3) and fewer rounds', () => {
  test('both extra colours with 4 players: 6 × 13 + 4 + 4 = 86 cards; as many rounds as a plain game, up to 20 if asked for (D-068)', () => {
    const c = createConfig({ playerCount: 4, extraSuits: ['white', 'black'] });
    assert.equal(c.mode, 'original');
    assert.equal(c.preset, 'custom');
    assert.equal(c.deckSize, 86);
    assert.equal(c.rounds, 15);
    assert.equal(createConfig({ playerCount: 4, extraSuits: ['white', 'black'], rounds: 20 }).rounds, 20);
    assert.throws(() => createConfig({ playerCount: 4, extraSuits: ['white', 'black'], rounds: 21 }), /from 1 to 20/);
    assert.deepEqual(roundLimits({ playerCount: 4, extraSuits: ['white', 'black'] }), { standard: 15, most: 20 });
    assert.deepEqual(roundLimits({ playerCount: 3, cardsPerColour: 30 }), { standard: 20, most: 20 });
    assert.deepEqual(roundLimits({ playerCount: 6, cardsPerColour: 5 }), { standard: 4, most: 4 });
  });

  test('3 players, 10 cards per colour: 4 × 10 + 8 = 48 cards, up to 16 rounds (roadmap example)', () => {
    const c = createConfig({ playerCount: 3, cardsPerColour: 10 });
    assert.equal(c.deckSize, 48);
    assert.equal(c.rounds, 16);
  });

  test('rounds with any number of cards, in any order (the daily deal, D-122)', () => {
    const hands = [5, 3, 6, 8];
    const config = createConfig({ playerCount: 4, hands, forbidBidSumEqualsHandSize: true });
    assert.equal(config.rounds, 4);
    let s = createGame({ players: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })), config, seed: 7 });
    for (const [i, cards] of hands.entries()) {
      assert.equal(s.round, i + 1);
      assert.ok(Object.values(s.hands).every((h) => h.length === cards));
      const view = getPlayerView(s, 'a');
      assert.deepEqual([view.round, view.handSize], [i + 1, cards]);
      // No trump in the last round, whatever its size.
      assert.equal(s.trump.card === null, i === 3);
      const bid = (n: number) => applyAction(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: n });
      const tooMany = bid(cards + 1);
      assert.ok(!tooMany.ok && tooMany.error.code === 'INVALID_BID');
      for (const n of [cards - 1, 0, 0]) { const r = bid(n); assert.ok(r.ok); s = r.state; }
      const even = bid(1);
      assert.ok(!even.ok && even.error.code === 'BID_SUM_FORBIDDEN');
      while (s.phase === 'bidding' || s.phase === 'playing') {
        const id = currentPlayerId(s)!;
        const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'medium')!, playerId: id });
        assert.ok(r.ok);
        s = r.state;
      }
      assert.equal(s.history.length, i + 1);
      assert.equal(Object.values(s.history[i]!.tricksWon).reduce((a, b) => a + b), cards);
      if (s.phase === 'roundOver') { const r = applyAction(s, { type: 'startNextRound' }); assert.ok(r.ok); s = r.state; }
    }
    assert.ok(s.phase === 'gameOver' || s.phase === 'duel');
    // A plain game says nothing about it: saved games and other versions see what they always saw.
    assert.ok(!('hands' in createConfig({ playerCount: 4 })));
    for (const bad of [[], [0], [16], [2.5], Array.from({ length: 21 }, () => 1)]) assert.throws(() => createConfig({ playerCount: 4, hands: bad }), /cards from 1 to 15/);
    assert.throws(() => createConfig({ playerCount: 4, hands: [3], rounds: 1 }), /either/);
  });

  test('the host may play fewer rounds, never more than the deck allows', () => {
    assert.equal(createConfig({ playerCount: 4, rounds: 5 }).rounds, 5);
    assert.throws(() => createConfig({ playerCount: 4, rounds: 16 }), /from 1 to 15/);
    assert.throws(() => createConfig({ playerCount: 4, cardsPerColour: 3 }), /cards per colour/);
    assert.throws(() => createConfig({ playerCount: 4, extraSuits: ['red' as never] }), /white/);
    // Without the modifiers original mode still refuses a different deck.
    assert.throws(() => createConfig({ playerCount: 4, preset: 'balanced' }), /fixed 60-card deck/);
  });

  test('the extra colours are dealt and can be led, followed and chosen as trump', () => {
    const opts = { extraSuits: ['white', 'black'] as ('white' | 'black')[], trumpRule: 'standard' as const };
    const s = simulate(4, 12, opts);
    assert.equal(s.phase, 'gameOver');
    const seen = new Set(s.history.length ? createDeck(s.config.deck).map((c) => c.id) : []);
    assert.ok(seen.has('W1') && seen.has('B13') && seen.has('Z1') && seen.has('N4'));
    // A dealer may name an extra colour as trump; a colour that is not in the deck is refused.
    const wizardUp = seedWhere(4, (g) => g.phase === 'chooseTrump', opts);
    const dealer = currentPlayerId(wizardUp)!;
    assert.ok(applyAction(wizardUp, { type: 'chooseTrump', playerId: dealer, suit: 'black' }).ok);
    const plain = seedWhere(4, (g) => g.phase === 'chooseTrump', { trumpRule: 'standard' });
    const r = applyAction(plain, { type: 'chooseTrump', playerId: currentPlayerId(plain)!, suit: 'white' });
    assert.equal(!r.ok && r.error.code, 'INVALID_SUIT');
  });

  test('expanded mode with an extra colour: the balanced deck spreads over five colours', () => {
    const c = createConfig({ playerCount: 8, extraSuits: ['white'] });
    assert.equal(c.deck.extraSuits?.length, 1);
    assert.ok(c.deckSize >= 8 * c.rounds);
    assert.equal(simulate(8, 3, { extraSuits: ['white'] }).phase, 'gameOver');
  });
});
