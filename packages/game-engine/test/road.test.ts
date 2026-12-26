// The Road (D-157): what every keepsake does to a round, the powers, and the cards they touch.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSSES, BOSS_ID, KEEPSAKES, KEEPSAKE_IDS, ROAD, YOU_ID, applyAction, battlePlayers, battleBot, cardsPlayedThisRound, chooseBotMove, createRng, createRoadFight, currentPlayerId, getPlayerView, isCrown, keepsake, keepsakeText, legalPlaysInState,
  lifeWith, nextRoadRound, powerFits, roadBattle, roadBoss, roadOffer, roadOrder, roadRound, roadView, scoreForRound, tossCoin, treasureAt, trickWinnerIndex, usePower,
} from '../src/index.ts';
import type { Boss, BossId, GameState, KeepsakeId, Kit, RoadRound, RoundResult } from '../src/index.ts';

type M = Parameters<typeof roadRound>[1];
const moment = (bid: number, won: number, more: Partial<M> = {}): M => ({
  bid, won, bossBid: 9, bossMissed: false, small: 0, jesters: 0, sorcerers: 0, last: false, crown: false, even: false,
  yours: scoreForRound(bid, won), doubled: false, gain: 0, loss: 0, life: 100, max: 150, beads: 0, missed: 0, beaten: 0, ...more,
});
/** What the round comes to with this keepsake, and without any. */
const both = (id: KeepsakeId, m: M) => {
  const pick = ({ hit, hurt, heal }: ReturnType<typeof roadRound>) => [hit, hurt, heal];
  return [pick(roadRound([], m)), pick(roadRound([id], m))];
};

describe('the keepsakes, one by one', () => {
  test('there are as many as ids, each with a name of its own and a sentence', () => {
    assert.deepEqual(KEEPSAKES.map((k) => k.id), [...KEEPSAKE_IDS]);
    assert.equal(new Set(KEEPSAKES.map((k) => k.name)).size, KEEPSAKES.length);
    for (const k of KEEPSAKES) {
      assert.match(k.gain, /^[+A-Z\d][^.]*$/, k.id);
      assert.ok(k.gain.length <= 26, `${k.id}: the big line has to fit on its card`);
      assert.match(keepsakeText(k), /^[+A-Z\d].*[.!]$/, k.id);
      assert.match(k.tale, /^[A-Z].*[.!]$/, k.id);
    }
    assert.equal(KEEPSAKES.filter((k) => k.treasure).length, 6);
  });
  const cases: [KeepsakeId, M, number[], number[]][] = [
    // [hits, hurts, heals] without, and with it
    ['purse', moment(0, 0), [20, 0, 0], [40, 0, 0]],
    ['purse', moment(1, 1), [30, 0, 0], [30, 0, 0]],
    ['horn', moment(3, 3), [50, 0, 0], [74, 0, 0]],
    ['beads', moment(1, 1, { beads: 4 }), [30, 0, 0], [60, 0, 0]],
    ['beads', moment(1, 2, { beads: 4 }), [0, 10, 0], [0, 10, 0]],
    ['paper', moment(2, 2), [40, 0, 0], [60, 0, 0]],
    ['paper', moment(3, 1), [0, 20, 0], [0, 30, 0]],
    ['magpie', moment(1, 3), [0, 20, 0], [15, 20, 0]],
    ['word', moment(1, 2, { last: true }), [0, 10, 0], [15, 10, 0]],
    ['folk', moment(2, 2, { small: 2 }), [40, 0, 0], [70, 0, 0]],
    ['salt', moment(1, 1, { bossMissed: true, loss: 10 }), [40, 0, 0], [55, 0, 0]],
    ['rattle', moment(0, 0, { jesters: 1 }), [20, 0, 0], [35, 0, 0]],
    ['hat', moment(1, 1, { sorcerers: 1 }), [30, 0, 0], [45, 0, 0]],
    ['rat', moment(1, 1, { life: 49 }), [30, 0, 0], [60, 0, 0]],
    ['rat', moment(1, 1, { life: 50 }), [30, 0, 0], [30, 0, 0]],
    ['mirror', moment(1, 1, { bossBid: 1 }), [30, 0, 0], [60, 0, 0]],
    ['snowball', moment(1, 1, { beaten: 5 }), [30, 0, 0], [45, 0, 0]],
    ['net', moment(3, 1), [0, 20, 0], [0, 0, 0]],
    ['net', moment(3, 1, { missed: 1 }), [0, 20, 0], [0, 20, 0]],
    ['net', moment(3, 1, { gain: 30 }), [0, 50, 0], [0, 30, 0]], // what the boss scores still hurts
    ['hedgehog', moment(1, 1, { gain: 30 }), [30, 30, 0], [40, 30, 0]],
    ['coat', moment(1, 2, { gain: 30 }), [0, 40, 0], [0, 33, 0]],
    ['coat', moment(1, 1, { gain: 4 }), [30, 4, 0], [30, 0, 0]],
    ['soup', moment(1, 1), [30, 0, 0], [30, 0, 8]],
    ['soup', moment(1, 0), [0, 10, 0], [0, 10, 0]],
    ['slippers', moment(1, 0), [0, 10, 0], [0, 10, 15]],
    ['chair', moment(1, 1, { even: true }), [30, 0, 0], [45, 0, 0]],
    ['crown', moment(1, 2, { crown: true }), [0, 10, 0], [20, 10, 0]],
    ['steady', moment(2, 3), [0, 10, 0], [20, 0, 0]],
    ['steady', moment(2, 1), [0, 10, 0], [20, 0, 0]],
    ['steady', moment(3, 1), [0, 20, 0], [0, 20, 0]],
    ['steady', moment(1, 0, { yours: -20, doubled: true }), [0, 20, 0], [30, 0, 0]],
  ];
  for (const [id, m, without, with_] of cases) {
    test(`${keepsake(id).name}: bid ${m.bid}, won ${m.won}`, () => assert.deepEqual(both(id, m), [without, with_]));
  }
  test('several together: added first, then doubled, then what everybody loses', () => {
    // Kept 0 (20) + purse 20 + first bead 6 = 46, cornered: 92, paper: 138; the boss missed by one: + 10 + 15.
    const o = roadRound(['purse', 'beads', 'rat', 'paper', 'salt'], moment(0, 0, { life: 10, bossMissed: true, loss: 10 }));
    assert.equal(o.hit, 163);
    // Every deed says its own part, and they add up.
    assert.equal(o.deeds.reduce((n, d) => n + (d.hit ?? 0), 0), 163 - 20 - 10);
  });
  test('a bid that is off by one with a Steady Hand is no bead, but breaks no string either', () => {
    const { kept, near } = roadRound(['steady', 'beads'], moment(2, 3, { beads: 3 }));
    assert.deepEqual([kept, near], [false, true]);
  });
});

describe('the road', () => {
  test('every boss once, in stretches of three, the last one always at the end', () => {
    const three = (i: number) => BOSSES.slice(i, i + 3).map((b) => b.id).sort();
    const orders = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const o = roadOrder(seed);
      for (const i of [0, 3, 6]) assert.deepEqual(o.slice(i, i + 3).sort(), three(i));
      assert.equal(o[9], 'wizard');
      assert.deepEqual(o, roadOrder(seed));
      orders.add(o.join());
    }
    assert.ok(orders.size > 30);
  });
  test('three different ones to choose from, never one you have, except a heart; treasures after every third boss', () => {
    for (let seed = 0; seed < 40; seed++) {
      const kit: KeepsakeId[] = ['heart'];
      for (let beaten = 0; beaten < 10; beaten++) {
        const offer = roadOffer(seed, beaten, kit);
        assert.equal(new Set(offer).size, 3);
        for (const id of offer) {
          assert.equal(!!keepsake(id).treasure, treasureAt(beaten));
          assert.ok(id === 'heart' || !kit.includes(id));
        }
        kit.push(offer[seed % 3]!);
      }
    }
  });
  test('the bosses grow, and a heart is 40 life', () => {
    assert.equal(lifeWith(['heart', 'purse', 'heart']), ROAD.life + 80);
    const life = (n: number, kit: Kit = []) => roadBoss('goblin', n, kit).life.boss;
    for (let i = 1; i < 10; i++) assert.ok(life(i) > life(i - 1));
    assert.equal(life(6), 150);
    assert.equal(life(6, ['thumb']), 100);
    // The Dragon's fire starts with five cards, as in the story, and her page says so.
    const dragon = roadBoss('dragon', 7, []);
    assert.equal(dragon.fierceFrom, 3);
    assert.match(dragon.twists[0]!.text, /From round 3 on/);
  });
});

// ---- at the table -----------------------------------------------------------------------------
const table = (id: BossId, kit: Kit, seed: number, beaten = 0) => {
  const boss = roadBoss(id, beaten, kit);
  return { boss, game: createRoadFight(boss, battlePlayers(boss, 'Ana'), seed, kit) };
};
/** Plays on until `stop`. You play as a medium bot. */
function playOn(boss: Boss, s: GameState, kit: Kit, stop: (s: GameState) => boolean, each: (s: GameState) => void = () => {}): GameState {
  const rng = createRng(7);
  for (let i = 0; i < 4000 && !stop(s); i++) {
    each(s);
    const id = currentPlayerId(s);
    if (!id) {
      const r = nextRoadRound(boss, s, kit, false);
      assert.ok(r.ok);
      s = r.state;
      continue;
    }
    const { level, persona } = id === YOU_ID ? { level: 'medium' as const, persona: {} } : battleBot(boss, id);
    const move = chooseBotMove(getPlayerView(s, id), level, { rng, seen: cardsPlayedThisRound(s), persona: { ...persona, budget: 20, ...(persona.sharp ? { sharp: 6 } : {}) } });
    const r = applyAction(s, { ...move!, playerId: id });
    assert.ok(r.ok, JSON.stringify(move));
    s = r.state;
  }
  assert.ok(stop(s), 'it never came to that');
  return s;
}

describe('the Crown', () => {
  test('takes the place of your lowest card in every round, is the highest trump, and only a Sorcerer beats it', () => {
    for (const id of BOSSES.map((b) => b.id)) {
      for (let seed = 0; seed < 6; seed++) {
        const plain = table(id, [], seed);
        const { boss, game } = table(id, ['crown'], seed);
        const check = (s: GameState) => {
          const all = [...Object.values(s.hands).flat(), ...s.currentTrick.map((c) => c.card), ...s.completedTricks.flatMap((t) => t.cards.map((c) => c.card))];
          assert.equal(all.filter(isCrown).length, 1);
          assert.ok(s.trump.suit, 'there is always a trump');
          const crown = all.find(isCrown)!;
          assert.ok(crown.kind === 'number' && crown.suit === s.trump.suit && crown.rank === s.config.deck.maxRank + 1);
          for (const t of s.completedTricks) {
            if (!t.cards.some((c) => isCrown(c.card))) continue;
            const won = t.cards[trickWinnerIndex(t.cards, s.trump.suit)]!.card;
            assert.ok(isCrown(won) || won.kind === 'wizard');
          }
        };
        check(game);
        // The other cards are those of the same deal without it, and the one that went was not a high one.
        const [mine, was] = [game.hands[YOU_ID]!, plain.game.hands[YOU_ID]!];
        assert.equal(mine.filter((c) => was.some((x) => x.id === c.id)).length, mine.length - 1);
        assert.deepEqual(game.hands[BOSS_ID], plain.game.hands[BOSS_ID]);
        playOn(boss, game, ['crown'], (s) => s.round === 4 && s.phase === 'roundOver', check);
      }
    }
  });
  test('may always be played, like any trump', () => {
    for (let seed = 0; seed < 30; seed++) {
      const { boss, game } = table('goblin', ['crown'], seed);
      playOn(boss, game, ['crown'], (s) => s.round === 3 && s.phase === 'roundOver', (s) => {
        if (s.phase === 'playing' && currentPlayerId(s) === YOU_ID && s.hands[YOU_ID]!.some(isCrown)) assert.ok(legalPlaysInState(s, YOU_ID).some(isCrown));
      });
    }
  });
});

describe('what you use yourself', () => {
  const yourBid = (id: BossId, kit: Kit, seed: number, round = 3) => {
    const { boss, game } = table(id, kit, seed);
    return { boss, s: playOn(boss, game, kit, (s) => s.round === round && s.phase === 'bidding' && currentPlayerId(s) === YOU_ID) };
  };
  const count = (s: GameState) => [...Object.values(s.hands).flat(), ...s.stock].map((c) => c.id).sort().join();

  test('Wide Sleeve and Quick Fingers swap one card for another, on your turn to bid and at no other time', () => {
    const { boss, s } = yourBid('goblin', ['sleeve', 'fingers'], 3);
    const card = s.hands[YOU_ID]!.find((c) => c.kind === 'number')!;
    const one = usePower(s, 'sleeve', { cardId: card.id }, [])!;
    assert.equal(count(one), count(s));
    assert.ok(!one.hands[YOU_ID]!.some((c) => c.id === card.id));
    assert.equal(one.trump.card?.id, s.trump.card?.id);
    assert.ok(one.stock.some((c) => c.id === s.trump.card?.id), 'the trump card stays');
    const two = usePower(s, 'fingers', { cardId: card.id }, [])!;
    assert.equal(count(two), count(s));
    assert.ok(two.hands[BOSS_ID]!.some((c) => c.id === card.id));
    assert.equal(two.hands[BOSS_ID]!.length, s.hands[BOSS_ID]!.length);
    assert.equal(usePower(s, 'sleeve', { cardId: 'nothing' }, []), null);
    assert.equal(usePower(s, 'sleeve', {}, []), null);
    const later = playOn(boss, s, [], (x) => x.phase === 'playing');
    for (const id of ['sleeve', 'fingers', 'sand'] as const) assert.ok(!powerFits(later, id));
  });
  test('the Crown itself can not be swapped away', () => {
    const { s } = yourBid('goblin', ['crown', 'sleeve'], 5);
    assert.equal(usePower(s, 'sleeve', { cardId: 'crown' }, ['crown']), null);
    assert.equal(usePower(s, 'fingers', { cardId: 'crown' }, ['crown']), null);
  });
  test('Second Thoughts: one more or one less, before your first card, and never out of bounds', () => {
    const { boss, s } = yourBid('goblin', [], 8);
    assert.ok(!powerFits(s, 'thoughts'));
    const bid = applyAction(s, { type: 'bid', playerId: YOU_ID, bid: 0 });
    assert.ok(bid.ok);
    const now = playOn(boss, bid.state, [], (x) => x.phase === 'playing' && currentPlayerId(x) === YOU_ID);
    assert.equal(usePower(now, 'thoughts', { delta: 1 }, [])!.bids[YOU_ID], 1);
    assert.equal(usePower(now, 'thoughts', { delta: -1 }, []), null);
    assert.equal(usePower(now, 'thoughts', { delta: 2 }, []), null);
    const next = playOn(boss, now, [], (x) => x.hands[YOU_ID]!.length < 5 && currentPlayerId(x) === YOU_ID && x.phase === 'playing');
    assert.ok(!powerFits(next, 'thoughts'));
  });
  test('Handful of Sand: new cards for everybody, the same round, the same dealer, no bids; the rounds after it stay', () => {
    for (const id of BOSSES.map((b) => b.id)) {
      const { boss, s } = yourBid(id, ['sand', 'crown'], 11);
      const again = usePower(s, 'sand', {}, ['sand', 'crown'])!;
      assert.equal(again.round, s.round);
      assert.equal(again.dealerIndex, s.dealerIndex);
      assert.equal(again.wild ?? null, s.wild ?? null);
      assert.ok(Object.values(again.bids).every((b) => b === null));
      assert.ok(again.hands[YOU_ID]!.some(isCrown));
      assert.notDeepEqual(again.hands[BOSS_ID], s.hands[BOSS_ID]);
      const after = (x: GameState) => playOn(boss, x, ['crown'], (y) => y.round === 4).hands[BOSS_ID];
      if (!boss.options.modifiers?.wild) assert.deepEqual(after(again), after(s));
    }
  });
  test('the Spyglass opens one hand, the Pointed Hat shows the Sorcerers, and only you see it', () => {
    for (let seed = 0; seed < 40; seed++) {
      const { s } = yourBid('basilisk', [], seed);
      const plain = getPlayerView(s, YOU_ID);
      const seen = roadView(plain, s, ['hat'], BOSS_ID);
      assert.deepEqual(seen.othersHidden[BOSS_ID], s.hands[BOSS_ID]);
      for (const p of s.players.filter((x) => x.id !== YOU_ID && x.id !== BOSS_ID)) {
        const open = seen.othersHidden[p.id] ?? [];
        assert.equal(new Set(open.map((c) => c.id)).size, open.length);
        for (const c of s.hands[p.id]!) if (c.kind === 'wizard') assert.ok(open.some((x) => x.id === c.id));
      }
      assert.equal(roadView(plain, s, [], null).othersHidden[BOSS_ID]?.length, plain.othersHidden[BOSS_ID]?.length);
    }
  });
  test("the Dealer's Chair: you bid last in every round", () => {
    for (let seed = 0; seed < 10; seed++) {
      const { boss, game } = table('witch', ['chair'], seed);
      playOn(boss, game, ['chair'], (s) => s.round === 4, (s) => {
        if (s.phase === 'bidding' && currentPlayerId(s) === YOU_ID) assert.equal(Object.values(s.bids).filter((b) => b === null).length, 1);
      });
    }
  });
});

describe('a fight', () => {
  const boss = roadBoss('goblin', 0, []);
  const lich = roadBoss('lich', 7, []);
  const start = { life: 100, beads: 0, burnt: false, beaten: 0 };
  /** You bid and win this, the boss makes these points. */
  const round = (n: number, bid: number, won: number, theirs: number, more: Partial<RoadRound> = {}): RoadRound => ({
    result: { round: n, dealer: YOU_ID, trumpSuit: null, bids: { you: bid, boss: 1 }, tricksWon: { you: won, boss: 0 }, scoreDelta: { you: scoreForRound(bid, won), boss: theirs, guest1: 40 }, totals: {} } as RoundResult,
    tricks: [], ...more,
  });
  const last = <T,>(a: readonly T[]) => a[a.length - 1]!;

  test('you begin with the life you bring, and your points hit the boss', () => {
    const b = roadBattle(boss, start, [], [round(1, 0, 0, 30)]);
    assert.deepEqual([b.you, b.boss, b.max.you], [70, boss.life.boss - 20, ROAD.life]);
    assert.equal(b.winner, null);
  });
  test('the coin: twice the damage or none, and it can turn a lost fight', () => {
    const hit = [round(1, 3, 0, 80)]; // 110: more than you have
    const now = roadBattle(boss, start, ['coin'], hit);
    assert.deepEqual([now.you, now.winner, now.lastChance, now.can], [0, null, true, ['coin']]);
    const good = roadBattle(boss, start, ['coin'], [round(1, 3, 0, 80, { coin: 'nothing' })]);
    assert.deepEqual([good.you, good.winner, good.lastChance, good.can], [100, null, false, []]);
    assert.equal(roadBattle(boss, start, ['coin'], [round(1, 3, 0, 80, { coin: 'double' })]).winner, 'boss');
    assert.equal(roadBattle(boss, start, ['coin'], [round(1, 3, 0, 80, { taken: true })]).winner, 'boss');
    assert.equal(roadBattle(boss, start, [], hit).winner, 'boss');
    const twice = roadBattle(boss, start, ['coin'], [round(1, 1, 0, 20, { coin: 'double' })]);
    assert.equal(twice.you, 40);
    assert.deepEqual(twice.blows.map((x) => x.toYou), [30, 30]);
    // Not hit: nothing to toss for.
    assert.deepEqual(roadBattle(boss, start, ['coin'], [round(1, 0, 0, 0)]).can, []);
    const falls = Array.from({ length: 400 }, (_, i) => tossCoin(i, 1)).filter((c) => c === 'double').length;
    assert.ok(falls > 160 && falls < 240, String(falls));
  });
  test('the hourglass: the round never happened, once in a fight', () => {
    const kit: Kit = ['hourglass', 'beads'];
    const b = roadBattle(boss, { ...start, beads: 2 }, kit, [round(1, 3, 0, 40, { undone: true })]);
    assert.deepEqual([b.you, b.boss, b.beads, b.can], [100, boss.life.boss, 2, []]);
    assert.deepEqual(roadBattle(boss, start, kit, [round(1, 3, 0, 40, { undone: true }), round(2, 1, 0, 10)]).can, []);
    assert.deepEqual(roadBattle(boss, start, kit, [round(1, 3, 0, 40), round(2, 1, 0, 10)]).can, ['hourglass']);
    // Also a round in which you would have fallen, and even one in which the boss would have.
    assert.equal(roadBattle(boss, start, kit, [round(1, 3, 0, 200)]).lastChance, true);
  });
  test('the candle burns once on the whole road', () => {
    const b = roadBattle(boss, start, ['candle'], [round(1, 3, 0, 200)]);
    assert.deepEqual([b.you, b.burnt, b.winner], [75, true, null]);
    assert.equal(last(b.blows).you, 75);
    assert.equal(roadBattle(boss, { ...start, burnt: true }, ['candle'], [round(1, 3, 0, 200)]).winner, 'boss');
    // With a coin in your pocket it isn't lit before you have decided.
    const c = roadBattle(boss, start, ['candle', 'coin'], [round(1, 3, 0, 200)]);
    assert.deepEqual([c.you, c.burnt, c.lastChance], [0, false, true]);
    assert.equal(roadBattle(boss, start, ['candle', 'coin'], [round(1, 3, 0, 200, { taken: true })]).you, 75);
  });
  test('the string of beads grows from round to round, and goes with you to the next fight', () => {
    const b = roadBattle(roadBoss('goblin', 9, []), { ...start, beads: 2 }, ['beads'], [round(1, 0, 0, 0), round(2, 0, 0, 0)]);
    assert.deepEqual(b.blows.map((x) => x.toBoss), [20 + 18, 20 + 24]);
    assert.equal(b.beads, 4);
    assert.equal(roadBattle(boss, { ...start, beads: 2 }, ['beads'], [round(1, 2, 0, 0)]).beads, 0);
  });
  test('the Safety Net is there for the first missed bid, not for the first round', () => {
    const b = roadBattle(roadBoss('goblin', 9, []), start, ['net'], [round(1, 0, 0, 0), round(2, 2, 0, 0), round(3, 2, 0, 0)]);
    assert.deepEqual(b.blows.map((x) => x.toYou), [0, 0, 20]);
  });
  test('Mortimer heals what your missed bid costs you: with a net nothing', () => {
    const rounds = [round(1, 2, 2, 0), round(2, 3, 0, 0)];
    assert.equal(roadBattle(lich, start, [], rounds).boss, lich.life.boss - 40 + 30);
    assert.equal(roadBattle(lich, start, ['net'], rounds).boss, lich.life.boss - 40);
  });
  test('life never goes over the most you can have, and what a keepsake says is what happened', () => {
    const b = roadBattle(boss, { ...start, life: 147 }, ['soup'], [round(1, 0, 0, 0)]);
    assert.deepEqual([b.you, b.blows[0]!.mended], [150, 3]);
  });
  test('both fall: the dice, as in the story', () => {
    const b = roadBattle(boss, { ...start, life: 20 }, [], [round(1, 4, 4, 100)]);
    assert.deepEqual([b.draw, b.winner], [true, null]);
    assert.equal(roadBattle(boss, { ...start, life: 20 }, [], [round(1, 4, 4, 100)], YOU_ID).winner, 'you');
  });
});
