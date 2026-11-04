import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAction,
  cardsPlayedThisRound,
  chooseBotMove,
  createConfig,
  createGame,
  createRng,
  currentPlayerId,
  getPlayerView,
} from '../src/index.ts';
import type { BotLevel, ConfigOptions, GameState } from '../src/index.ts';
import { players } from './helpers.ts';

/** Plays a whole game with bots only. Fails on any illegal bot move. */
function botGame(levels: BotLevel[], opts: Partial<ConfigOptions> = {}, seed = 1): GameState {
  const n = levels.length;
  let s = createGame({ players: players(n), config: createConfig({ playerCount: n, ...opts }), seed });
  const rng = createRng(seed * 31 + 7);
  let guard = 0;
  while (s.phase !== 'gameOver') {
    assert.ok(guard++ < 50_000, 'game does not finish');
    if (s.phase === 'roundOver') {
      const r = applyAction(s, { type: 'startNextRound' });
      assert.ok(r.ok);
      s = r.state;
      continue;
    }
    const id = currentPlayerId(s)!;
    const level = levels[s.players.findIndex((p) => p.id === id)]!;
    const move = chooseBotMove(getPlayerView(s, id), level, { rng, seen: cardsPlayedThisRound(s) });
    assert.ok(move, `${level} bot made no move in phase ${s.phase}`);
    const r = applyAction(s, { ...move, playerId: id });
    if (!r.ok) assert.fail(`${level} bot made an illegal move ${JSON.stringify(move)}: ${r.error.code}`);
    s = r.state;
  }
  return s;
}

describe('bots', () => {
  test('only act on their own turn', () => {
    const s = createGame({ players: players(3), config: createConfig({ playerCount: 3 }), seed: 4 });
    const other = s.players.find((p) => p.id !== currentPlayerId(s))!.id;
    assert.equal(chooseBotMove(getPlayerView(s, other), 'medium'), null);
  });

  for (const [label, n, opts] of [
    ['3 players, house rules', 3, {}],
    ['5 players, official trump rules + bid-sum rule', 5, { trumpRule: 'standard', mayTrumpInsteadOfFollowing: false, colourAfterWizardLead: false, forbidBidSumEqualsHandSize: true }],
    ['7 players (expanded)', 7, {}],
    ['12 players, "more specials" deck', 12, { preset: 'proportional', forbidBidSumEqualsHandSize: true }],
    ['4 players, half-blind bidding', 4, { modifiers: { halfBlind: true } }],
    ['4 players, every modifier (half-blind, teams, side bets, double edge, chaos)', 4, { modifiers: { halfBlind: true, teams: true, sideBets: true, doubleEdge: true, chaos: true } }],
  ] as const) {
    test(`easy and medium bots finish a game with only legal moves: ${label}`, () => {
      const levels = Array.from({ length: n }, (_, i) => (i % 2 ? 'easy' : 'medium') as BotLevel);
      const s = botGame(levels, opts, n);
      assert.equal(s.history.length, s.config.rounds);
    });
  }

  test('hard bots finish a game with only legal moves (official rules)', () => {
    const s = botGame(['hard', 'hard', 'hard', 'hard'], { trumpRule: 'standard', mayTrumpInsteadOfFollowing: false, colourAfterWizardLead: false }, 9);
    assert.equal(s.history.length, 15);
  });

  test('levels are ordered: hard beats medium beats easy over a few games', () => {
    const total: Record<BotLevel, number> = { easy: 0, medium: 0, hard: 0 };
    const order: BotLevel[] = ['easy', 'medium', 'hard', 'medium'];
    for (let g = 0; g < 3; g++) {
      const seats = order.map((_, i) => order[(i + g) % order.length]!);
      const s = botGame(seats, {}, 100 + g);
      s.players.forEach((p, i) => (total[seats[i]!] += s.scores[p.id]! / (seats[i] === 'medium' ? 2 : 1)));
    }
    assert.ok(total.hard > total.medium, JSON.stringify(total));
    assert.ok(total.medium > total.easy, JSON.stringify(total));
  });
});
