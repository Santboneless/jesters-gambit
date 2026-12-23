import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BOSSES, BOSS_ID, WILD_RULES, YOU_ID, applyAction, battleBot, battlePlayers, battleStars, battleState, bossById, chooseBotMove, createBattle, createConfig, createGame, createRng, currentPlayerId, getPlayerView, modifiersNow } from '../src/index.ts';
import type { GameState, RoundResult } from '../src/index.ts';
import { players } from './helpers.ts';

const round = (n: number, scoreDelta: Record<string, number>): RoundResult => ({ round: n, dealer: YOU_ID, trumpSuit: null, bids: {}, tricksWon: {}, scoreDelta, totals: {} }) as unknown as RoundResult;

describe('boss battles', () => {
  test('points are blows: gains hit the other side, losses hurt your own', () => {
    const boss = { ...bossById('goblin'), life: { you: 100, boss: 100 } };
    const b = battleState(boss, [round(1, { you: 30, boss: -10, guest1: 50 }), round(2, { you: -20, boss: 20, guest1: -90 })]);
    assert.deepEqual(b.blows, [
      { round: 1, toBoss: 40, toYou: 0, healed: 0, you: 100, boss: 60 },
      { round: 2, toBoss: 0, toYou: 40, healed: 0, you: 60, boss: 60 },
    ]);
    assert.equal(b.winner, null);
  });
  test('it ends when someone has no life left; later rounds do not count', () => {
    const boss = { ...bossById('goblin'), life: { you: 100, boss: 50 } };
    const b = battleState(boss, [round(1, { you: 50, boss: 20 }), round(2, { you: -100, boss: 90 })]);
    assert.equal(b.winner, 'you');
    assert.equal(b.blows.length, 1);
    assert.equal(battleStars(b), 3);
  });
  test('if both fall in the same round, the one with more life left before it wins', () => {
    const boss = { ...bossById('goblin'), life: { you: 100, boss: 100 } };
    const both = (first: Record<string, number>) => battleState(boss, [round(1, first), round(2, { you: 200, boss: 200 })]);
    assert.equal(both({ you: 30, boss: -10 }).winner, 'you');
    assert.equal(both({ you: -10, boss: 30 }).winner, 'boss');
  });
  test('out of rounds: the greater share of life wins', () => {
    const boss = { ...bossById('goblin'), rounds: 1, life: { you: 100, boss: 200 } };
    assert.equal(battleState(boss, [round(1, { you: 20, boss: 10 })]).winner, 'you');
    assert.equal(battleState(boss, [round(1, { you: 10, boss: 20 })]).winner, 'boss');
  });
  test('the Dragon hits half as hard again from round 5, the Lich heals on your misses, the Hydra shares one life', () => {
    const dragon = battleState({ ...bossById('dragon'), life: { you: 500, boss: 500 } }, [round(4, { you: 20, boss: 20 }), round(5, { you: 20, boss: 20 })]);
    assert.deepEqual(dragon.blows.map((x) => [x.toBoss, x.toYou]), [[20, 20], [30, 30]]);
    const lich = battleState({ ...bossById('lich'), life: { you: 200, boss: 200 } }, [round(1, { you: 60, boss: 0 }), round(2, { you: -20, boss: 0 }), round(3, { you: -90, boss: 0 })]);
    assert.deepEqual(lich.blows.map((x) => [x.boss, x.healed]), [[140, 0], [160, 20], [200, 40]]);
    const hydra = battleState({ ...bossById('hydra'), life: { you: 200, boss: 200 } }, [round(1, { you: 0, boss: 30, head2: 60, head3: -30 })]);
    assert.deepEqual([hydra.blows[0]!.toYou, hydra.blows[0]!.toBoss], [30, 10]);
  });

  test('the boss sits opposite you, whoever else is at the table', () => {
    for (const boss of BOSSES) {
      const ids = battlePlayers(boss, 'Sam').map((p) => p.id);
      assert.equal(ids.indexOf(YOU_ID), 0);
      assert.equal(ids.indexOf(BOSS_ID), ids.length / 2, boss.name);
    }
  });

  for (const boss of BOSSES) {
    test(`${boss.name} plays a whole battle with legal moves only`, () => {
      const rng = createRng(4);
      let s: GameState = createBattle(boss, 'Sam', 21);
      assert.equal(s.players.length, battlePlayers(boss, 'Sam').length);
      assert.ok(s.players.some((p) => p.id === BOSS_ID));
      while (battleState(boss, s.history).winner === null) {
        if (s.phase === 'roundOver') { const r = applyAction(s, { type: 'startNextRound' }); assert.ok(r.ok); s = r.state; continue; }
        const id = currentPlayerId(s)!;
        const bot = id === YOU_ID ? { level: 'easy' as const, persona: {} } : battleBot(boss, id);
        // Thinking less keeps the test quick; the choices are the same kind.
        const persona = { ...bot.persona, budget: 24, ...(bot.persona.sharp ? { sharp: 10 } : {}) };
        const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), bot.level, { rng, persona })!, playerId: id });
        assert.ok(r.ok);
        s = r.state;
      }
      assert.ok(s.history.length <= boss.rounds);
    });
  }

  test('personas change how a boss bids: Grik bids more than a plain bot, Wanda bids 0 more often', () => {
    let grik = 0, plain = 0, wanda = 0, zeros = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s: GameState = createGame({ players: players(4), config: createConfig({ playerCount: 4 }), seed });
      s = { ...s };
      for (let r = 0; r < 3; r++) {
        const v = getPlayerView(s, currentPlayerId(s)!);
        const bid = (persona: object) => (chooseBotMove(v, 'medium', { rng: createRng(1), persona }) as { bid: number }).bid;
        grik += bid(bossById('goblin').persona);
        plain += bid({});
        wanda += bid(bossById('witch').persona) === 0 ? 1 : 0;
        zeros += bid({}) === 0 ? 1 : 0;
        const next = applyAction(s, { type: 'bid', playerId: v.you!, bid: 0 });
        if (next.ok) s = next.state;
      }
    }
    assert.ok(grik > plain * 1.2, `${grik} vs ${plain}`);
    assert.ok(wanda >= zeros, `${wanda} vs ${zeros}`);
  });
});

describe("the Jester's wheel (EX9)", () => {
  const play = (seed: number, modifiers = {}) => {
    let s = createGame({ players: players(4), config: createConfig({ playerCount: 4, rounds: 10, modifiers: { wild: true, ...modifiers } }), seed });
    const rng = createRng(seed);
    const seen: (string | null)[] = [];
    while (s.phase !== 'gameOver' && s.phase !== 'duel') {
      if (s.phase === 'roundOver') { const r = applyAction(s, { type: 'startNextRound' }); assert.ok(r.ok); s = r.state; continue; }
      if (seen.length < s.round) {
        seen.push(s.wild ?? null);
        const v = getPlayerView(s, s.players[0]!.id);
        assert.equal(v.wild, s.wild ?? null);
        if (s.wild && s.wild !== 'doublePoints') assert.equal(v.config.modifiers![s.wild], true, 'the view shows the rule as on');
        assert.deepEqual(v.config.modifiers, modifiersNow(s));
      }
      const id = currentPlayerId(s)!;
      const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng })!, playerId: id });
      assert.ok(r.ok);
      s = r.state;
    }
    return { s, seen };
  };
  test('round 1 is plain, no rule comes twice in a row, the sword waits for round 3, and every rule turns up', () => {
    const all = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const { seen } = play(seed);
      assert.equal(seen[0], null);
      assert.notEqual(seen[1], 'doubleEdge');
      seen.slice(1).forEach((r, i) => { assert.ok(r); assert.notEqual(r, seen[i]); all.add(r!); });
    }
    assert.deepEqual([...all].sort(), [...WILD_RULES].sort());
  });
  test('a rule that is always on is not drawn as well', () => {
    for (let seed = 1; seed <= 6; seed++) assert.ok(!play(seed, { chaos: true }).seen.includes('chaos'));
  });
  test('double points doubles the round', () => {
    for (let seed = 1; seed <= 6; seed++) {
      for (const r of play(seed).s.history) {
        if (r.wild !== 'doublePoints') continue;
        for (const id of Object.keys(r.bids)) {
          const d = r.bids[id]! - r.tricksWon[id]!;
          assert.equal(r.scoreDelta[id], 2 * (d === 0 ? 20 + 10 * r.bids[id]! : -10 * Math.abs(d)));
        }
      }
    }
  });
});
