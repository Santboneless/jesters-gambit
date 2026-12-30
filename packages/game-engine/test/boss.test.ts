import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BOSSES, BOSS_ID, DIFFICULTIES, MATE_ID, WILD_RULES, YOU_ID, applyAction, battleBot, battleDuel, battlePlayers, battleStars, battleState, bossAt, bossById, bossOnRoad, cardsInRound, chooseBotMove, isBossSide, missedBid, teamOfSeat, createBattle, createConfig, createGame, createRng, currentPlayerId, getPlayerView, nextBattleRound, modifiersNow } from '../src/index.ts';
import type { BossId, GameState, RoundResult } from '../src/index.ts';
import { players } from './helpers.ts';

const round = (n: number, scoreDelta: Record<string, number>): RoundResult => ({ round: n, dealer: YOU_ID, trumpSuit: null, bids: {}, tricksWon: {}, scoreDelta, totals: {} }) as unknown as RoundResult;

describe('boss battles', () => {
  test('points are blows: gains hit the other side, losses hurt your own', () => {
    const boss = { ...bossById('goblin'), life: { you: 100, boss: 100 } };
    const b = battleState(boss, [round(1, { you: 30, boss: -10, guest1: 50 }), round(2, { you: -20, boss: 20, guest1: -90 })]);
    assert.deepEqual(b.blows, [
      { round: 1, toBoss: 40, toYou: 0, healed: 0, you: 100, boss: 60, slip: 10 },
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
  test('if both fall in the same round it is a draw, and the coin decides', () => {
    const boss = { ...bossById('goblin'), life: { you: 100, boss: 100 } };
    const history = [round(1, { you: 30, boss: -10 }), round(2, { you: 200, boss: 200 }), round(3, { you: 90, boss: 0 })];
    const b = battleState(boss, history);
    assert.deepEqual([b.winner, b.draw, b.blows.length], [null, true, 2]);
    assert.equal(battleState(boss, history, YOU_ID).winner, 'you');
    assert.equal(battleStars(battleState(boss, history, YOU_ID)), 1);
    assert.equal(battleState(boss, history, BOSS_ID).winner, 'boss');
  });
  test('exactly even after the last round is a draw as well; you and the boss toss for it once, whatever the points say, and you call', () => {
    const boss = { ...bossById('goblin'), rounds: 1, life: { you: 100, boss: 200 } };
    assert.equal(battleState(boss, [round(1, { you: 40, boss: 20 })]).draw, true);
    const s = battleDuel({ ...createBattle(boss, 'Sam', 5), phase: 'roundOver' });
    assert.equal(currentPlayerId(s), YOU_ID);
    const r = applyAction(s, { type: 'callCoin', playerId: YOU_ID, side: 'crown' });
    assert.ok(r.ok);
    const { state } = r;
    assert.equal(state.phase, 'gameOver');
    assert.equal(state.duel!.winner, state.duel!.tosses[0]!.result === 'crown' ? YOU_ID : BOSS_ID);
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

  test('the boss sits opposite you, whoever else is at the table; two against two your partner does', () => {
    for (const boss of BOSSES) {
      const ids = battlePlayers(boss, 'Sam').map((p) => p.id);
      assert.equal(ids.indexOf(YOU_ID), 0);
      assert.equal(ids.indexOf(boss.mate ? MATE_ID : BOSS_ID), Math.ceil(ids.length / 2), boss.name);
      assert.equal(new Set(ids).size, ids.length);
      // Every round fits into the deck, and nobody holds more cards than a hand may have.
      const { config } = createBattle(boss, 'Sam', 1);
      assert.ok(cardsInRound(config, config.rounds) * ids.length <= config.deckSize && config.rounds === boss.rounds, boss.name);
    }
    assert.deepEqual(battlePlayers(bossById('king'), 'Sam').map((p) => p.id), ['you', 'guest1', 'guest2', 'guest3', 'boss', 'guest4', 'guest5']);
  });
  test('Dax: two against two, and each side counts by halves', () => {
    const dax = { ...bossById('demon'), life: { you: 200, boss: 200 } };
    const s = createBattle(dax, 'Sam', 1);
    const teams = s.players.map((p, i) => [p.id, teamOfSeat(i, 4)]);
    assert.deepEqual(teams, [['you', 0], ['boss', 1], ['mate', 0], ['head2', 1]]);
    assert.deepEqual([YOU_ID, MATE_ID, BOSS_ID, 'head2', 'guest1'].map(isBossSide), [false, false, true, true, false]);
    // Your partner's missed bid costs you half, and what they score hits as half; the same over there.
    const b = battleState(dax, [round(1, { you: 40, mate: -10, boss: -20, head2: 30 })]);
    assert.deepEqual(b.blows, [{ round: 1, toBoss: 30, toYou: 20, healed: 0, you: 180, boss: 170, slip: 10 }]);
    // In a draw it is still you and he who toss, not the teams.
    const toss = battleDuel({ ...s, phase: 'roundOver' });
    assert.deepEqual([toss.duel!.callers, toss.duel!.others], [[YOU_ID], [BOSS_ID]]);
    const r = applyAction(toss, { type: 'callCoin', playerId: YOU_ID, side: 'cap' });
    assert.ok(r.ok && r.state.phase === 'gameOver');
    assert.ok([YOU_ID, BOSS_ID].includes(r.state.duel!.winner!));
  });
  test('your partner is yours at every difficulty, also when the whole table is against you', () => {
    for (const d of DIFFICULTIES) {
      const cares = battleBot(bossAt(bossById('demon'), d), MATE_ID).persona.cares!;
      assert.ok(cares[BOSS_ID]! < 0 && cares.head2! < 0 && !(cares[YOU_ID]! < 0), d);
    }
  });
  test('King Ralf pays for every guest who misses a bid, and not for you or himself', () => {
    const king = { ...bossById('king'), life: { you: 200, boss: 200 } };
    const bids = { you: 1, boss: 1, guest1: 0, guest2: 1, guest3: 2, guest4: 0, guest5: 0 };
    const none = Object.fromEntries(Object.keys(bids).map((id) => [id, 0]));
    const tricksWon = { ...none, guest1: 1, guest3: 1, guest4: 2 };
    const [blow] = battleState(king, [{ ...round(4, { ...none, you: -10, boss: -10 }), bids, tricksWon }]).blows;
    // guest1, guest2, guest3 and guest4 have missed: 16, and 10 for his own.
    assert.deepEqual([blow!.shamed, blow!.slip, blow!.toBoss, blow!.toYou], [16, 10, 26, 10]);
    assert.ok(king.twists[0]!.text.includes(`costs him ${king.shame} life`));
  });
  test('under chaos a guest misses the bid that came with their cards', () => {
    const r = { ...round(1, {}), bids: { a: 1, b: 0 }, tricksWon: { a: 1, b: 0 }, handFrom: { a: 'b', b: 'a' } };
    assert.deepEqual([missedBid(r, 'a'), missedBid(r, 'b')], [true, true]);
    assert.deepEqual([missedBid({ ...r, handFrom: undefined! }, 'a'), missedBid({ ...r, handFrom: undefined! }, 'b')], [false, false]);
  });
  test('stone and big feet count in the story, too', () => {
    const golem = { ...bossById('golem'), life: { you: 100, boss: 100 } };
    const b = battleState(golem, [round(1, { you: 30, boss: -10 }), round(2, { you: -10, boss: 20 })]);
    // The first 6 of your blow bounce off; what his own missed bid costs him he feels.
    assert.deepEqual(b.blows.map((x) => [x.toBoss, x.bounced ?? 0, x.slip ?? 0]), [[34, 6, 10], [0, 0, 0]]);
    const giant = { ...bossById('giant'), life: { you: 100, boss: 100 } };
    const [step] = battleState(giant, [{ ...round(3, { you: 20, boss: -10 }), tricksWon: { you: 0, boss: 2, guest1: 1 } }]).blows;
    assert.deepEqual([step!.toYou, step!.stomped, step!.toBoss], [12, 12, 30]);
  });
  test('Nerine: two decks in the story, her lullaby on the Road', () => {
    const [here, there] = [bossById('siren'), bossOnRoad('siren')];
    assert.deepEqual([here.options.modifiers?.stacked, !!here.lulls, there.options.modifiers?.stacked, there.lulls], [true, false, undefined, true]);
    const s = createBattle(here, 'Sam', 1);
    assert.equal(s.hands[YOU_ID]!.length, 2);
  });
  test('the Road does not notice when a boss gets another life in the story', () => {
    const measured = { goblin: 150, queen: 140, witch: 145, crusader: 115, golem: 120, basilisk: 125, hydra: 125, kraken: 130, sphinx: 130, giant: 135, dragon: 160, lich: 115, siren: 130, jester: 180, wizard: 125 };
    for (const [id, life] of Object.entries(measured)) assert.equal(bossOnRoad(id as BossId).life.boss, life, id);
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
