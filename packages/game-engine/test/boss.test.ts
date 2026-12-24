import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BOSSES, BOSS_ID, DIFFICULTIES, WILD_RULES, YOU_ID, applyAction, battleBot, battleDuel, battlePlayers, battleStars, battleState, bossAt, bossById, chooseBotMove, createBattle, createConfig, createGame, createRng, currentPlayerId, getPlayerView, nextBattleRound, modifiersNow } from '../src/index.ts';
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
  test('if both fall in the same round it is a draw, and the dice duel decides', () => {
    const boss = { ...bossById('goblin'), life: { you: 100, boss: 100 } };
    const history = [round(1, { you: 30, boss: -10 }), round(2, { you: 200, boss: 200 }), round(3, { you: 90, boss: 0 })];
    const b = battleState(boss, history);
    assert.deepEqual([b.winner, b.draw, b.blows.length], [null, true, 2]);
    assert.equal(battleState(boss, history, YOU_ID).winner, 'you');
    assert.equal(battleStars(battleState(boss, history, YOU_ID)), 1);
    assert.equal(battleState(boss, history, BOSS_ID).winner, 'boss');
  });
  test('exactly even after the last round is a draw as well; the duel is between you and the boss, whatever the points say', () => {
    const boss = { ...bossById('goblin'), rounds: 1, life: { you: 100, boss: 200 } };
    assert.equal(battleState(boss, [round(1, { you: 40, boss: 20 })]).draw, true);
    let s = battleDuel({ ...createBattle(boss, 'Sam', 5), phase: 'roundOver' });
    const rng = createRng(3);
    let rolls = 0;
    while (s.phase === 'duel') {
      const id = currentPlayerId(s)!;
      assert.ok(id === YOU_ID || id === BOSS_ID);
      const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng })!, playerId: id });
      assert.ok(r.ok);
      s = r.state;
      assert.ok(++rolls < 2000);
    }
    assert.ok(s.duel!.winner === YOU_ID || s.duel!.winner === BOSS_ID);
  });
  test('the Sorcerer rises once, with 60% of his life; after that every blow counts one and a half times', () => {
    const wizard = { ...bossById('wizard'), life: { you: 500, boss: 100 } };
    const b = battleState(wizard, [round(1, { you: 120, boss: 20 }), round(2, { you: 20, boss: 20 }), round(3, { you: 40, boss: 0 })]);
    assert.deepEqual(b.blows.map((x) => [x.toBoss, x.toYou, x.boss, x.rose ?? false]), [[120, 20, 60, true], [30, 30, 30, false], [60, 0, 0, false]]);
    assert.equal(b.winner, 'you');
    // Falling in the round he falls in for the first time is no draw: he gets up again.
    assert.equal(battleState({ ...wizard, life: { you: 50, boss: 100 } }, [round(1, { you: 100, boss: 50 })]).winner, 'boss');
  });
  test('once he has risen, every round of the Sorcerer is played with chaos; no other boss changes the rules', () => {
    const next = (id: 'wizard' | 'dragon', boss: number) => {
      const b = bossById(id);
      const s = createBattle(b, 'Sam', 3);
      const r = nextBattleRound(b, { ...s, phase: 'roundOver', history: [round(1, { you: boss, boss: 0 })] });
      assert.ok(r.ok);
      assert.equal(r.state.round, 2);
      return r.state.config.modifiers!.chaos;
    };
    assert.equal(next('wizard', 20), false);
    assert.equal(next('wizard', 500), true);
    assert.equal(next('dragon', 20), false);
  });
  test('the Sorcerer comes last, is a secret, and brings eight Sorcerers', () => {
    assert.deepEqual(BOSSES.filter((b) => b.secret).map((b) => b.id), ['wizard']);
    assert.equal(BOSSES.at(-1)!.id, 'wizard');
    const s = createBattle(bossById('wizard'), 'Sam', 1);
    assert.deepEqual([s.config.deck.wizards, s.config.deckSize], [8, 64]);
  });
  test('difficulties: the same boss with other wits and other life; on challenge the whole table is against you', () => {
    for (const boss of BOSSES) {
      assert.equal(bossAt(boss, 'medium'), boss);
      const share = DIFFICULTIES.map((d) => { const l = bossAt(boss, d).life; return l.you / l.boss; });
      for (let i = 1; i < share.length; i++) assert.ok(share[i]! < share[i - 1]!, `${boss.name}: ${DIFFICULTIES[i]} is harder than ${DIFFICULTIES[i - 1]}`);
      assert.deepEqual(bossAt(boss, 'challenge').twists, boss.twists);
    }
    const guest = battleBot(bossAt(bossById('goblin'), 'challenge'), 'guest1');
    assert.equal(guest.level, 'hard');
    assert.ok(guest.persona.cares![YOU_ID]! < 0 && guest.persona.cares![BOSS_ID]! > 0);
    assert.deepEqual(battleBot(bossById('goblin'), 'guest1').persona, {});
  });
  test('Wanda always bids 0, and 1 only when the bids may not add up', () => {
    for (const d of DIFFICULTIES) {
      const boss = bossAt(bossById('witch'), d);
      const { level, persona } = battleBot(boss, BOSS_ID);
      let ones = 0;
      for (let seed = 1; seed <= 25; seed++) {
        const rng = createRng(seed);
        let s = createBattle(boss, 'Sam', seed, seed % 4);
        while (s.phase !== 'bidding' || currentPlayerId(s) !== BOSS_ID) {
          const id = currentPlayerId(s)!;
          const r = applyAction(s, { ...chooseBotMove(getPlayerView(s, id), 'easy', { rng })!, playerId: id });
          assert.ok(r.ok);
          s = r.state;
        }
        const bid = (chooseBotMove(getPlayerView(s, BOSS_ID), level, { rng, persona }) as { bid: number }).bid;
        const sum = s.players.reduce((a, p) => a + (s.bids[p.id] ?? 0), 0);
        const mustNot = Object.values(s.bids).filter((b) => b !== null && b !== undefined).length === 3 && sum === s.round;
        assert.equal(bid, mustNot ? 1 : 0);
        ones += bid;
      }
      assert.ok(ones > 0);
    }
  });
  test('out of rounds: the greater share of life wins', () => {
    const boss = { ...bossById('goblin'), rounds: 1, life: { you: 100, boss: 200 } };
    assert.equal(battleState(boss, [round(1, { you: 30, boss: 10 })]).winner, 'you');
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
      for (;;) {
        const b = battleState(boss, s.history);
        if (b.winner || b.draw) break;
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

  test('personas change how a boss bids: Grik bids more than a plain bot', () => {
    let grik = 0, plain = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let s: GameState = createGame({ players: players(4), config: createConfig({ playerCount: 4 }), seed });
      s = { ...s };
      for (let r = 0; r < 3; r++) {
        const v = getPlayerView(s, currentPlayerId(s)!);
        const bid = (persona: object) => (chooseBotMove(v, 'medium', { rng: createRng(1), persona }) as { bid: number }).bid;
        grik += bid(bossById('goblin').persona);
        plain += bid({});
        const next = applyAction(s, { type: 'bid', playerId: v.you!, bid: 0 });
        if (next.ok) s = next.state;
      }
    }
    assert.ok(grik > plain * 1.2, `${grik} vs ${plain}`);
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
