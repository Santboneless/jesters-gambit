import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXTREME_BLACK_SEALS,
  applyExtremeAction,
  chooseExtremeBotMove,
  createExtremeConfig,
  createExtremeGame,
  createRng,
  extremeCurrentPlayer,
  extremeLegalPlays,
  getExtremeView,
  returnOptions,
  sealPenalty,
} from '../src/index.ts';
import type { ExtremeAction, ExtremeState } from '../src/index.ts';
import { num, players } from './helpers.ts';

const game = (n: number, seed = 1, magicianStart = 4) => createExtremeGame({ players: players(n), config: createExtremeConfig(n, magicianStart), seed });
function must(s: ExtremeState, a: ExtremeAction): ExtremeState {
  const r = applyExtremeAction(s, a);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.state;
}
const none = () => ({});

describe('Wizard Extreme (EX1)', () => {
  test('3 / 4 / 5 players: 1–9 / 1–12 / 1–15 in five colours, 15 cards each, 6 / 4 / 5 rounds', () => {
    for (const [n, rank, rounds] of [[3, 9, 6], [4, 12, 4], [5, 15, 5]] as const) {
      const s = game(n);
      assert.equal(s.config.maxRank, rank);
      assert.equal(s.config.rounds, rounds);
      const all = s.players.flatMap((p) => s.hands[p.id]!);
      assert.equal(all.length, 5 * rank);
      assert.ok(s.players.every((p) => s.hands[p.id]!.length === 15));
      assert.ok(all.every((c) => c.kind === 'number'));
      assert.equal(new Set(all.map((c) => c.kind === 'number' && c.suit)).size, 5);
    }
    assert.throws(() => createExtremeConfig(6), /3 to 5/);
  });

  test('predicting: seals from the pool; when a colour runs out, from another player, who gets a white seal', () => {
    let s = game(3);
    const [a, b, c] = s.players.map((p) => p.id) as [string, string, string];
    assert.equal(extremeCurrentPlayer(s), a); // dealer is seat 2, so seat 0 starts
    s = must(s, { type: 'predict', playerId: a, seals: { diamonds: 3 } });
    assert.equal(s.pool['diamonds'], 0);
    s = must(s, { type: 'predict', playerId: b, seals: { diamonds: 1, hearts: 2 } });
    assert.equal(s.seals[a]!.colours['diamonds'], 2);
    assert.equal(s.seals[a]!.white, 1);
    assert.equal(s.seals[b]!.colours['diamonds'], 1);
    // Not enough of a colour at the table: refused.
    const r = applyExtremeAction(s, { type: 'predict', playerId: c, seals: { hearts: 6 } });
    assert.equal(!r.ok && r.error.code, 'INVALID_PREDICTION');
    s = must(s, { type: 'predict', playerId: c, seals: none() }); // predicting 0
    assert.equal(s.phase, 'playing');
  });

  test('the black magician: only one per round, takes no seals', () => {
    let s = game(4);
    const ids = s.players.map((p) => p.id);
    s = must(s, { type: 'takeMagician', playerId: ids[0]! });
    const r = applyExtremeAction(s, { type: 'takeMagician', playerId: ids[1]! });
    assert.equal(!r.ok && r.error.code, 'INVALID_PREDICTION');
    assert.equal(s.magician, ids[0]);
    assert.equal(sealPenalty(s.seals[ids[0]!]!), 0);
  });

  test('which seal goes back: led colour; Crimson when Crimson led; Crimson or led colour after a trump; white always', () => {
    const s = game(3);
    const [a, b] = s.players.map((p) => p.id) as [string, string];
    s.seals[a] = { colours: { hearts: 1, diamonds: 1, spades: 0, clubs: 0, black: 0 }, white: 1, black: 0 };
    const t = (...cards: [string, ReturnType<typeof num>][]) => cards.map(([playerId, card]) => ({ playerId, card }));
    assert.deepEqual(returnOptions(s, a, t([a, num('diamonds', 9)], [b, num('diamonds', 2)])), ['diamonds', 'white']);
    assert.deepEqual(returnOptions(s, a, t([b, num('hearts', 2)], [a, num('hearts', 9)])), ['hearts', 'white']);
    assert.deepEqual(returnOptions(s, a, t([b, num('diamonds', 9)], [a, num('hearts', 1)])), ['diamonds', 'hearts', 'white']);
    assert.deepEqual(returnOptions(s, a, t([a, num('spades', 9)], [b, num('spades', 2)])), ['white']);
    s.magician = a;
    assert.deepEqual(returnOptions(s, a, t([a, num('diamonds', 9)])), []);
  });

  test('legal plays: follow the led colour if you can, else anything', () => {
    let s = game(3, 5);
    for (const p of s.players) s = must(s, { type: 'predict', playerId: p.id, seals: none() });
    const leader = extremeCurrentPlayer(s)!;
    const lead = s.hands[leader]![0]!;
    s = must(s, { type: 'play', playerId: leader, cardId: lead.id });
    const next = extremeCurrentPlayer(s)!;
    const legal = extremeLegalPlays(s, next);
    const ledColour = lead.kind === 'number' && lead.suit;
    const canFollow = s.hands[next]!.some((c) => c.kind === 'number' && c.suit === ledColour);
    if (canFollow) assert.ok(legal.every((c) => c.kind === 'number' && c.suit === ledColour));
    else assert.equal(legal.length, s.hands[next]!.length);
  });

  test('nobody predicts: every trick costs a black seal, at most 6, so 6 × 3 = 18 penalty points in all', () => {
    let s = game(4, 2);
    for (const p of s.players) s = must(s, { type: 'predict', playerId: p.id, seals: none() });
    while (s.phase === 'playing') {
      const pid = extremeCurrentPlayer(s)!;
      s = must(s, { type: 'play', playerId: pid, cardId: extremeLegalPlays(s, pid)[0]!.id });
    }
    const r = s.history.at(-1)!;
    const blacks = s.players.reduce((a, p) => a + r.left[p.id]!.black, 0);
    assert.equal(blacks, EXTREME_BLACK_SEALS);
    assert.equal(Object.values(r.penalty).reduce((a, b) => a + b, 0), EXTREME_BLACK_SEALS * 3);
  });

  test('scoring: 2 per coloured seal left, 3 per black, 4 per white; the magician scores 4 (or 5) minus the others\' black seals', () => {
    assert.equal(sealPenalty({ colours: { hearts: 0, diamonds: 1, spades: 0, clubs: 0, black: 0 }, white: 0, black: 1 }), 5); // roadmap example
    for (const start of [4, 5]) {
      let s = game(3, 4, start);
      const [a, b, c] = s.players.map((p) => p.id) as [string, string, string];
      s = must(s, { type: 'takeMagician', playerId: a });
      s = must(s, { type: 'predict', playerId: b, seals: none() });
      s = must(s, { type: 'predict', playerId: c, seals: none() });
      while (s.phase === 'playing' || s.phase === 'returnSeal') {
        const pid = extremeCurrentPlayer(s)!;
        s = must(s, { type: 'play', playerId: pid, cardId: extremeLegalPlays(s, pid)[0]!.id });
      }
      const r = s.history.at(-1)!;
      const othersBlack = r.left[b]!.black + r.left[c]!.black;
      assert.equal(r.left[a]!.black, 0, 'the magician never takes a black seal');
      assert.equal(r.penalty[a], Math.max(0, start - othersBlack));
    }
  });

  test('whole games with random predictions and plays: penalties add up, lowest total wins', () => {
    for (const n of [3, 4, 5]) {
      const rng = createRng(n * 13);
      let s = game(n, n * 7);
      for (let guard = 0; s.phase !== 'gameOver'; guard++) {
        assert.ok(guard < 5000);
        const pid = extremeCurrentPlayer(s);
        if (s.phase === 'roundOver') s = must(s, { type: 'startNextRound' });
        else if (s.phase === 'predict') {
          const colour = ['hearts', 'diamonds', 'spades', 'clubs', 'black'][Math.floor(rng() * 5)]!;
          const r = applyExtremeAction(s, { type: 'predict', playerId: pid!, seals: { [colour]: Math.floor(rng() * 3) } });
          s = r.ok ? r.state : must(s, { type: 'predict', playerId: pid!, seals: none() });
        } else if (s.phase === 'returnSeal') s = must(s, { type: 'returnSeal', playerId: pid!, seal: s.pendingReturn!.options[0]! });
        else {
          const legal = extremeLegalPlays(s, pid!);
          s = must(s, { type: 'play', playerId: pid!, cardId: legal[Math.floor(rng() * legal.length)]!.id });
        }
      }
      assert.equal(s.history.length, s.config.rounds);
      for (const p of s.players) assert.equal(s.penalties[p.id], s.history.reduce((a, r) => a + r.penalty[p.id]!, 0));
      const v = getExtremeView(s, 'p0');
      const best = Math.min(...v.players.map((p) => p.penalty));
      assert.ok(v.winners.length >= 1 && v.winners.every((id) => v.players.find((p) => p.id === id)!.penalty === best));
    }
  });

  test('views: your own hand only, everyone\'s seals', () => {
    const s = game(4, 9);
    const v = getExtremeView(s, 'p1');
    assert.equal(v.hand.length, 15);
    for (const id of ['p0', 'p2', 'p3']) for (const c of s.hands[id]!) assert.ok(!JSON.stringify(v).includes(`"${c.id}"`) || v.hand.some((h) => h.id === c.id));
    assert.equal(v.players.length, 4);
    assert.ok(!('seed' in v));
  });

  test('bots play whole games with only legal moves', () => {
    for (const n of [3, 4, 5]) {
      let s = game(n, 100 + n);
      for (let guard = 0; s.phase !== 'gameOver'; guard++) {
        assert.ok(guard < 5000);
        if (s.phase === 'roundOver') {
          s = must(s, { type: 'startNextRound' });
          continue;
        }
        const pid = extremeCurrentPlayer(s)!;
        const move = chooseExtremeBotMove(getExtremeView(s, pid));
        assert.ok(move, `no move in phase ${s.phase}`);
        s = must(s, { ...move, playerId: pid } as ExtremeAction);
      }
      assert.equal(s.history.length, s.config.rounds);
    }
  });
});
