// The Road (D-157): what every keepsake does to a round, the powers, and the cards they touch.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_ID, DIFFICULTIES, HUGE, KEEPSAKES, KEEPSAKE_IDS, LAP, ROAD, ROADS, ROAD_FOLK, YOU_ID, afterWin, applyAction, asleep, battlePlayers, battleBot, cardsPlayedThisRound, chooseBotMove, createRng, createRoadFight, currentPlayerId, handsMoved, modifiersNow, deckSuits, getPlayerView, howMany, isCrown, keepsake, keepsakeText, legalPlaysInState,
  foundBehind, lifeWith, mightAt, FIFTEEN, shameHere, tricksInRound, cardsInRound, bossOnRoad, mostOf, nextRoadRound, powerFits, roadBattle, roadBoss, roadBossId, roadOffer, roadPoints, roadOrder, roadRound, roadView, scoreForRound, strengthAt, tossCoin, treasureAt, trickWinnerIndex, usePower,
} from '../src/index.ts';
import type { Boss, BossId, GameState, KeepsakeId, Kit, RoadBattle, RoadLevel, RoadRound, RoundResult } from '../src/index.ts';

type M = Parameters<typeof roadRound>[1];
const moment = (bid: number, won: number, more: Partial<M> = {}): M => ({
  bid, won, bossBid: 9, bossMissed: false, others: 0, small: 0, jesters: 0, sorcerers: 0, first: false, last: false, crown: false, even: false,
  yours: scoreForRound(bid, won), doubled: false, gain: 0, loss: 0, stomp: 0, factor: 1, life: 100, max: 150, bossMax: 200, beads: 0, past: 1, missed: 0, beaten: 0, ...more,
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
    // Also in the words for two, three and more of them.
    for (const id of KEEPSAKE_IDS) {
      for (let many = 1; many <= mostOf(id); many++) {
        const k = keepsake(id, many);
        assert.match(k.gain, /^[+×A-Z\d][^{[]*$/, id);
        assert.ok(k.gain.length <= 26, `${id}: the big line has to fit on its card`);
        assert.match(keepsakeText(k, many), /^[+×A-Z\d][^{[]*[.!?]$/, id);
        assert.match(k.tale, /^[A-Z].*[.!?]$/, id);
        assert.ok(many === 1 || k.per || keepsakeText(k, many) !== keepsakeText(keepsake(id, many - 1), many - 1), `${id}: one more says more`);
      }
    }
    assert.deepEqual([KEEPSAKES.length, KEEPSAKES.filter((k) => k.treasure).length], [57, 15]);
    // Three wait behind the end of each road.
    for (const d of DIFFICULTIES) assert.equal(foundBehind(d).length, 3, d);
    assert.deepEqual(foundBehind('endless'), []);
  });
  test('found again they count again, and say so', () => {
    assert.equal(keepsake('purse', 3).gain, '+60 damage');
    assert.equal(keepsakeText(keepsake('net', 2), 2), "First 2 misses are free. In every fight, the first 2 bids you miss don't hurt you.");
    assert.match(keepsakeText(keepsake('sleeve', 2), 2), /Twice in every round\.$/);
    const hit = (kit: Kit, m: M) => roadRound(kit, m).hit;
    assert.equal(hit(['stone', 'stone', 'stone'], moment(1, 1)), 30 + 24);
    assert.equal(hit(['beads', 'beads'], moment(1, 1, { beads: 2 })), 30 + 36);
    assert.equal(hit(['paper', 'paper'], moment(2, 2)), 90);
    assert.equal(keepsake('paper', 2).gain, '×2.25 damage');
    assert.match(keepsake('paper', 2).when, /hurts you 100% more/);
    assert.equal(keepsake('star', 5).gain, '×32 damage');
    assert.equal(roadRound(['coat', 'coat'], moment(1, 2, { gain: 30 })).hurt, 26);
    assert.equal(roadRound(['net', 'net'], moment(3, 1, { missed: 1 })).hurt, 0);
    assert.equal(roadRound(['herbs', 'soup', 'herbs', 'soup'], moment(1, 1)).heal, 24);
  });
  const cases: [KeepsakeId, M, number[], number[]][] = [
    // [hits, hurts, heals] without, and with it
    ['purse', moment(0, 0), [20, 0, 0], [40, 0, 0]],
    ['purse', moment(1, 1), [30, 0, 0], [30, 0, 0]],
    ['horn', moment(3, 3), [50, 0, 0], [80, 0, 0]],
    ['stone', moment(2, 2), [40, 0, 0], [48, 0, 0]],
    ['stone', moment(2, 1), [0, 10, 0], [0, 10, 0]],
    ['sock', moment(3, 3), [50, 0, 0], [65, 0, 0]],
    ['sock', moment(2, 2), [40, 0, 0], [40, 0, 0]],
    ['bird', moment(1, 2, { first: true }), [0, 10, 0], [12, 10, 0]],
    ['cat', moment(1, 1, { others: 2 }), [30, 0, 0], [42, 0, 0]],
    ['plates', moment(1, 3), [0, 20, 0], [10, 20, 0]],
    ['plates', moment(1, 1), [30, 0, 0], [30, 0, 0]],
    ['bear', moment(1, 1, { life: 130 }), [30, 0, 0], [43, 0, 0]],
    ['bear', moment(1, 1, { life: 25 }), [30, 0, 0], [32, 0, 0]], // for every whole ten
    ['umbrella', moment(3, 1, { past: 0, gain: 30 }), [0, 50, 0], [0, 0, 0]],
    ['umbrella', moment(3, 1, { gain: 30 }), [0, 50, 0], [0, 50, 0]],
    ['lid', moment(3, 1, { gain: 40 }), [0, 60, 0], [0, 35, 0]],
    ['lid', moment(1, 1, { gain: 30 }), [30, 30, 0], [30, 30, 0]],
    ['lid', moment(1, 1, { gain: 40, factor: 1.25 }), [30, 40, 0], [30, 28, 0]], // the blow counts 1.25 times: 35 again
    ['bridge', moment(1, 1, { gain: 30, stomp: 12 }), [30, 42, 0], [30, 21, 0]],
    ['bridge', moment(1, 0, { gain: 30 }), [0, 40, 0], [0, 40, 0]],
    ['herbs', moment(1, 0), [0, 10, 0], [0, 10, 4]],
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
    ['drum', moment(1, 1, { beads: 3 }), [30, 0, 0], [48, 0, 0]], // the fourth in a row: + 60 %
    ['drum', moment(1, 2, { beads: 3 }), [0, 10, 0], [0, 10, 0]],
    ['boots', moment(3, 3), [50, 0, 0], [95, 0, 0]],
    ['throne', moment(0, 0), [20, 0, 0], [40, 0, 0]],
    ['throne', moment(1, 1), [30, 0, 0], [30, 0, 0]],
    ['leech', moment(2, 2), [40, 0, 0], [40, 0, 6]],
    ['star', moment(1, 1, { sorcerers: 1 }), [30, 0, 0], [60, 0, 0]],
    ['worm', moment(1, 0), [0, 10, 0], [20, 10, 0]], // a tenth of 200
    ['pack', moment(1, 1), [30, 0, 0], [32, 0, 0]],
    ['jar', moment(1, 1, { past: 1 }), [30, 0, 0], [90, 0, 0]],
    ['jar', moment(1, 1, { past: 2 }), [30, 0, 0], [30, 0, 0]],
    ['glass', moment(1, 1, { gain: 20 }), [30, 20, 0], [90, 30, 0]],
    ['steady', moment(2, 3), [0, 10, 0], [20, 0, 0]],
    ['steady', moment(2, 1), [0, 10, 0], [20, 0, 0]],
    ['steady', moment(3, 1), [0, 20, 0], [0, 20, 0]],
    ['steady', moment(1, 0, { yours: -20, doubled: true }), [0, 20, 0], [30, 0, 0]],
  ];
  for (const [id, m, without, with_] of cases) {
    test(`${keepsake(id).name}: bid ${m.bid}, won ${m.won}`, () => assert.deepEqual(both(id, m), [without, with_]));
  }
  test('Steady Hand under chaos: half a kept bid, and no more for a miss that has cost you nothing', () => {
    // Your own bid was worth 30 to you in other hands. One too few cost the one whose cards you had, one too many cost you 10.
    const hit = (won: number, yours: number) => roadRound(['steady'], moment(2, won, { yours, passed: true })).hit;
    assert.deepEqual([hit(1, 30), hit(3, 30 - 10)], [30 + 20, 30 + 20]);
  });
  test('several together: everything is added first, then multiplied, and the boss\'s own missed bid is part of it (D-202)', () => {
    // Kept 0 (20) + purse 20 + first bead 6 + salt 15, and the boss missed by one: + 10 = 71; cornered: 142, paper: 213.
    const o = roadRound(['purse', 'beads', 'rat', 'paper', 'salt'], moment(0, 0, { life: 10, bossMissed: true, loss: 10 }));
    assert.equal(o.hit, 213);
    // Every deed says its own part, in this order.
    assert.equal(o.base, 20);
    assert.deepEqual(o.deeds.map((d) => [d.id, d.hit ?? `×${d.times}`]), [['purse', 20], ['beads', 6], ['salt', 15], ['rat', '×2'], ['paper', '×1.5']]);
    // Also when you have missed yours and nothing else hits; and it feeds the leech.
    assert.equal(roadRound(['shell', 'glass'], moment(1, 0, { loss: 10 })).hit, 45);
    assert.equal(roadRound(['leech'], moment(1, 0, { loss: 20 })).heal, 3);
  });
  test('what is a share of the boss\'s life is not multiplied: the Bookworm, and King Ralf\'s guests', () => {
    const plain = roadRound([], moment(1, 1)).hit;
    assert.equal(roadRound(['worm', 'glass'], moment(1, 1)).hit, 3 * plain + 20);
    assert.equal(roadRound(['glass'], moment(1, 1, { guests: 15 })).hit, 3 * plain + 15);
  });
  test('those that multiply, multiply each other, whatever they are and however many', () => {
    assert.deepEqual(both('shell', moment(1, 1)), [[30, 0, 0], [45, 0, 0]]);
    assert.equal(roadRound(['shell', 'purse', 'beads'], moment(0, 0)).hit, 1.5 * 46);
    assert.equal(roadRound(['throne', 'throne', 'purse'], moment(0, 0)).hit, 160);
    // Two Sorcerers with two stars: ×16.
    assert.equal(roadRound(['star', 'star'], moment(1, 1, { sorcerers: 2 })).hit, 480);
    assert.equal(roadRound(['jar', 'jar', 'shell', 'glass'], moment(1, 1)).hit, 30 * 9 * 1.5 * 3);
    // Nothing times three is nothing.
    assert.deepEqual(roadRound(['glass', 'shell'], moment(1, 0)).deeds.filter((d) => d.times), []);
  });
  test('the Long Shadow takes the best of those that add: all of a kind together, and before anything multiplies', () => {
    assert.equal(roadRound(['shadow'], moment(1, 1)).hit, 30);
    assert.equal(roadRound(['shadow', 'stone', 'stone', 'stone', 'purse', 'shell'], moment(0, 0)).hit, 1.5 * (20 + 24 + 20 + 24));
    assert.equal(roadRound(['shadow', 'steady'], moment(2, 3)).hit, 40);
  });
  test('Steady Hand says what it really adds, also with a side bet that was lost: the lines come to the blow', () => {
    const o = roadRound(['steady'], moment(2, 3, { yours: -20 }));
    assert.deepEqual([o.base, o.hit, o.deeds], [0, 10, [{ id: 'steady', hit: 10 }]]);
  });
  test('on the endless road there is no end to what adds and what gives life, five of what multiplies, and the rest as ever', () => {
    assert.deepEqual((['stone', 'heart', 'herbs', 'drum'] as const).map((id) => mostOf(id, 'endless')), [Infinity, Infinity, Infinity, Infinity]);
    assert.deepEqual((['paper', 'star', 'shell', 'jar'] as const).map((id) => mostOf(id, 'endless')), [5, 5, 5, 5]);
    assert.deepEqual((['worm', 'leech', 'net', 'hourglass', 'glass', 'crown', 'keyhole', 'bear'] as const).map((id) => mostOf(id, 'endless') === mostOf(id)), Array(8).fill(true));
    assert.equal(keepsake('stone', 12).gain, '+96 damage');
  });
  test('a bid that is off by one with a Steady Hand is no bead, but breaks no string either', () => {
    const { kept, near } = roadRound(['steady', 'beads'], moment(2, 3, { beads: 3 }));
    assert.deepEqual([kept, near], [false, true]);
  });
});

describe('the road', () => {
  test('four roads: 6, 9, 12 and 15 bosses, each boss once, the simple ones first and the last one always at the end', () => {
    assert.deepEqual(DIFFICULTIES.map((d) => ROADS[d].bosses), [6, 9, 12, 15]);
    // Dax and King Ralf walk along on the two long ones only (D-201).
    const fifteen = ROAD_FOLK.filter((id) => id !== 'demon' && id !== 'king').sort();
    const everybody = (level: RoadLevel) => (level === 'challenge' ? [...ROAD_FOLK].sort() : fifteen);
    for (const level of DIFFICULTIES) {
      const { bosses } = ROADS[level];
      const orders = new Set<string>();
      const met = new Set<BossId>();
      let [early, late] = [0, 0];
      for (let seed = 0; seed < 150; seed++) {
        const o = roadOrder(seed, level);
        assert.equal(o.length, bosses);
        assert.equal(new Set(o).size, bosses);
        assert.equal(o.at(-1), 'wizard');
        assert.deepEqual(o, roadOrder(seed, level));
        assert.ok(!o.slice(0, 3).some((id) => ['jester', 'siren', 'lich', 'dragon'].includes(id)), 'nobody that mean among the first three');
        if (level === 'easy') assert.ok(['goblin', 'queen', 'witch'].includes(o[0]!), 'one of the three simplest is the very first');
        orders.add(o.join());
        for (const id of o) met.add(id);
        early += o.indexOf('goblin') >= 0 ? 1 : 0;
        late += o.indexOf('jester') >= 0 ? 1 : 0;
      }
      assert.ok(orders.size > 60, level);
      assert.deepEqual([...met].sort(), everybody(level), `${level}: everybody can be met on it`);
      // Two of the meaner eight stay at home, by lot; the simple ones always come.
      if (level === 'challenge') assert.ok(early === 150 && late > 90 && late < 135, `${early} and ${late}`);
    }
  });
  test('a run from before Dax and King Ralf goes on with the bosses it began with', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const level of ['easy', 'medium', 'hard'] as const) assert.deepEqual(roadOrder(seed, level, 0, FIFTEEN), roadOrder(seed, level));
      const old = roadOrder(seed, 'challenge', 0, FIFTEEN);
      assert.equal(new Set(old).size, 15);
      assert.ok(!old.includes('demon') && !old.includes('king'));
      assert.deepEqual([...roadOrder(seed, 'endless', 2, FIFTEEN)].sort(), [...old].sort());
      assert.equal(roadBossId(seed, 'endless', 34, FIFTEEN), roadOrder(seed, 'endless', 2, FIFTEEN)[4]);
    }
    // Nerine sang keepsakes to sleep then, and does so still on the three shorter roads.
    assert.equal(roadBoss('siren', 5, [], 'challenge', FIFTEEN).lulls, true);
    assert.equal(roadBoss('siren', 5, [], 'hard').lulls, true);
    const now = roadBoss('siren', 5, [], 'endless');
    assert.deepEqual([!!now.lulls, now.options.modifiers?.stacked], [false, true]);
  });
  test('three different ones to choose from, only such that count; treasures after every third boss', () => {
    let again = 0;
    for (let seed = 0; seed < 60; seed++) {
      const kit: KeepsakeId[] = ['heart'];
      for (let beaten = 0; beaten < 15; beaten++) {
        const offer = roadOffer(seed, beaten, kit);
        assert.equal(new Set(offer).size, 3);
        for (const id of offer) {
          assert.equal(!!keepsake(id).treasure, treasureAt(beaten));
          assert.ok(howMany(kit, id) < mostOf(id), `${id} is full`);
          if (kit.includes(id)) again++;
        }
        kit.push(offer[seed % 3]!);
      }
      assert.ok(KEEPSAKE_IDS.every((id) => howMany(kit, id) <= mostOf(id)));
    }
    assert.ok(again > 400, `what you have comes again now and then: ${again} of 2700`);
  });
  test('what was found behind a road only turns up once it was walked, and then more often than other things', () => {
    const seen = (open: RoadLevel[], level: RoadLevel = 'medium') => {
      const by = new Map<KeepsakeId, number>();
      for (let seed = 0; seed < 400; seed++) for (const beaten of [1, 3]) for (const id of roadOffer(seed, beaten, [], level, open)) by.set(id, (by.get(id) ?? 0) + 1);
      return by;
    };
    assert.ok([...seen([]).keys()].every((id) => !keepsake(id).behind));
    const easy = seen(['easy']);
    assert.deepEqual([...easy.keys()].filter((id) => keepsake(id).behind).sort(), [...foundBehind('easy')].sort());
    assert.ok(easy.get('drum')! > 1.4 * easy.get('purse')!, `${easy.get('drum')} and ${easy.get('purse')}`);
    const all = seen([...DIFFICULTIES], 'endless');
    // With the Pot Lid no boss could ever hurt you there.
    assert.deepEqual(KEEPSAKE_IDS.filter((id) => !all.has(id)), ['lid']);
  });
  test('the endless road: all fifteen again and again, always stronger, with something to choose every time', () => {
    for (let seed = 0; seed < 20; seed++) {
      assert.deepEqual(roadOrder(seed, 'endless'), roadOrder(seed, 'challenge'));
      const laps = [1, 2, 3].map((lap) => roadOrder(seed, 'endless', lap));
      for (const lap of laps) { assert.equal(new Set(lap).size, LAP); assert.equal(lap.at(-1), 'wizard'); }
      assert.notDeepEqual(laps[0], laps[1]);
      assert.equal(roadBossId(seed, 'endless', 2 * LAP + 4), laps[1]![4]);
      assert.equal(roadBossId(seed, 'challenge', 15), undefined);
      const kit: KeepsakeId[] = [];
      for (let beaten = 0; beaten < 150; beaten++) {
        const offer = roadOffer(seed, beaten, kit, 'endless', DIFFICULTIES);
        // In the end there are few treasures left.
        assert.ok(offer.length === 3 || (treasureAt(beaten) && offer.length > 0), `${beaten}: ${offer}`);
        kit.push(offer[beaten % offer.length]!);
      }
    }
    const plan = ROADS.endless;
    for (let i = 0; i < LAP; i++) assert.ok(Math.abs(strengthAt(plan, i) - strengthAt(ROADS.challenge, i)) < 1e-9);
    let step = 0;
    for (let i = LAP; i < 200; i++) {
      const more = strengthAt(plan, i) / strengthAt(plan, i - 1);
      assert.ok(more > step, 'the steps grow, too');
      assert.ok(mightAt(plan, i) > mightAt(plan, i - 1));
      step = more;
    }
    const far = roadBoss('goblin', 400, [], 'endless');
    assert.ok(far.life.boss === HUGE && Number.isSafeInteger(far.life.boss));
  });
  test('an acorn grows with every boss, and what it adds is there at once', () => {
    assert.equal(lifeWith(['acorn', 'acorn'], 4), ROAD.life + 80);
    const b = { you: 40 } as RoadBattle;
    assert.equal(afterWin(b, ['acorn'], 5), 40 + ROAD.heal + 10);
    assert.equal(roadBoss('goblin', 3, ['acorn'], 'easy').life.you, ROAD.life + 30);
  });
  test('the bosses grow, on a harder road further, and hit harder in the end; a heart is 40 life', () => {
    assert.equal(lifeWith(['heart', 'purse', 'heart']), ROAD.life + 80);
    for (const level of DIFFICULTIES) {
      const plan = ROADS[level];
      const life = (n: number, kit: Kit = []) => roadBoss('goblin', n, kit, level).life.boss;
      for (let i = 1; i < plan.bosses; i++) {
        assert.ok(life(i) >= life(i - 1) && strengthAt(plan, i) > strengthAt(plan, i - 1));
        assert.ok(mightAt(plan, i) >= mightAt(plan, i - 1));
      }
      assert.ok(Math.abs(life(plan.bosses - 1) - 150 * plan.to) <= 2.5);
      assert.ok(Math.abs(life(5, ['thumb']) - life(5) * (2 / 3)) <= 5);
      assert.equal(roadBoss('goblin', 0, [], level).might, undefined);
      assert.equal(roadBoss('goblin', plan.bosses - 1, [], level).might ?? 1, plan.might);
    }
    const last = DIFFICULTIES.map((d) => ROADS[d].to * ROADS[d].might);
    assert.deepEqual(last, [...last].sort((a, b) => a - b));
    // Everybody plays as in the story at this difficulty.
    assert.equal(roadBoss('goblin', 0, [], 'challenge').ganged, true);
    // The Dragon's fire starts with five cards, as in the story, and her page says so.
    const dragon = roadBoss('dragon', 7, [], 'medium');
    assert.equal(dragon.fierceFrom, 3);
    assert.match(dragon.twists[0]!.text, /From round 3 on/);
  });
});

// ---- the three who came last (D-201) -----------------------------------------------------------
describe('Dax, King Ralf and stacked decks on the Road', () => {
  const from = { life: 100, beads: 0, burnt: 0, beaten: 0, seed: 5 };
  const zero = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 0]));
  /** One round against Dax: what everybody scored. You and your partner play for these bids. */
  const dax = (kit: Kit, yours: [bid: number, won: number], mates: [bid: number, won: number], bosses: [number, number] = [0, 0]) => {
    const boss: Boss = { ...bossOnRoad('demon'), life: { you: 200, boss: 200 } };
    const at = { you: yours, boss: bosses, mate: mates, head2: [0, 1] as [number, number] };
    const pick = (f: (x: [number, number]) => number) => Object.fromEntries(Object.entries(at).map(([id, x]) => [id, f(x)]));
    const result = { round: 1, dealer: 'you', trumpSuit: null, bids: pick((x) => x[0]), tricksWon: pick((x) => x[1]), scoreDelta: pick((x) => scoreForRound(...x)), totals: {} } as RoundResult;
    return roadBattle(boss, from, kit, [{ result, tricks: [] }]).blows[0]!;
  };
  test('two against two: your points and your partner\'s hit with their halves, and what a keepsake adds is whole', () => {
    // 40 of you, 30 of your partner; the imp lost 10, of which 5 count. Dax made 20: 10 for you.
    const b = dax(['stone'], [2, 2], [1, 1]);
    assert.deepEqual([b.base, b.mate, b.slip, b.toBoss, b.toYou], [20, 15, 5, 20 + 15 + 8 + 5, 10]);
    // What multiplies takes your partner's part along, and what they have lost.
    assert.equal(dax(['shell'], [2, 2], [1, 1]).toBoss, 60); // (20 + 15 + 5) × 1.5
  });
  test('Steady Hand, Safety Net and Paper Sword look at your bid only; your partner\'s missed one hurts by half', () => {
    const plain = dax([], [2, 1], [3, 1]);
    assert.deepEqual([plain.toYou, plain.mate], [5 + 10 + 10, undefined]);
    assert.equal(dax(['net'], [2, 1], [3, 1]).toYou, 20);
    assert.equal(dax(['paper'], [2, 1], [3, 1]).toYou, 28); // half as much again of your 5
    const steady = dax(['steady'], [2, 1], [3, 1]);
    assert.deepEqual([steady.toYou, steady.toBoss], [20, 10 + 5]); // half of a kept 2, and of that the half
    assert.equal(dax(['steady'], [2, 2], [2, 1]).toYou, 5 + 10, 'nobody forgives your partner');
    assert.equal(dax(['steady'], [1, 0], [0, 0]).deeds[0]!.hit, 8, 'a half of a half, in whole points');
    // The coat, the lid, the bridge and the umbrella are there for whatever comes.
    assert.equal(dax(['coat'], [2, 2], [3, 1]).toYou, 13);
    assert.equal(dax(['bridge'], [2, 2], [3, 1]).toYou, 10);
    assert.equal(dax(['umbrella'], [2, 1], [3, 1]).toYou, 0);
  });
  test('the string, the mirror and the cat: your own bid, Dax himself, and everybody but you', () => {
    assert.equal(roadBattle(bossOnRoad('demon'), from, ['beads'], []).beads, 0);
    assert.ok(dax(['beads'], [1, 1], [2, 0]).deeds.some((d) => d.id === 'beads'));
    assert.ok(!dax(['mirror'], [1, 1], [1, 1]).deeds.length);
    assert.equal(dax(['mirror'], [1, 1], [0, 0], [1, 1]).deeds[0]!.times, 2);
    // Your partner and the imp have missed.
    assert.equal(dax(['cat'], [1, 1], [2, 0]).deeds[0]!.hit, 12);
    assert.equal(dax(['salt'], [1, 1], [1, 1]).deeds[0]!.id, 'salt', 'the imp is a part of him');
  });
  test('seven at the table: every guest who misses costs him a fortieth of his life, more of it further down the road; the cat gets fat', () => {
    const boss = roadBoss('king', 9, [], 'challenge');
    assert.equal(boss.shame, Math.max(1, Math.round(boss.life.boss / 40)));
    assert.ok(roadBoss('king', 60, [], 'endless').shame! > boss.shame!);
    assert.match(boss.twists[0]!.text, /costs him a fortieth of his life\./);
    assert.equal(shameHere('This costs him 4 life.'), 'This costs him a fortieth of his life.');
    const ids = battlePlayers(boss, 'Ana').map((p) => p.id);
    assert.equal(ids.length, 7);
    const bids = { ...zero(ids), guest1: 1, guest2: 1, guest5: 2 };
    const result = { round: 1, dealer: 'you', trumpSuit: null, bids, tricksWon: { ...zero(ids), guest5: 1 }, scoreDelta: { ...zero(ids), you: 20 }, totals: {} } as RoundResult;
    const b = roadBattle(boss, from, ['cat', 'shell'], [{ result, tricks: [] }]).blows[0]!;
    // His shame is not your blow: nothing multiplies it.
    assert.deepEqual([b.shamed, b.toBoss], [3 * boss.shame!, Math.round((20 + 18) * 1.5) + 3 * boss.shame!]);
    // All rounds fit into the deck.
    const s = createRoadFight(boss, battlePlayers(boss, 'Ana'), 4, []);
    assert.ok(s.config.hands!.every((n) => n * 7 < s.config.deckSize));
  });
  test('two cards to a trick: all you play counts, and of the two only the one that has won', () => {
    const boss: Boss = { ...roadBoss('siren', 3, [], 'endless'), life: { you: 200, boss: 400 } };
    const n = (suit: 'hearts' | 'clubs', rank: number, copy = 0) => ({ id: `${suit}-${rank}-${copy}`, kind: 'number' as const, suit, rank });
    const special = (kind: 'jester' | 'wizard', i: number) => ({ id: `${kind}-${i}`, kind });
    const trick = (yours: [object, object], theirs = [n('clubs', 1), n('clubs', 2)]) => ({ winner: 'you', cards: [yours[0], theirs[0], yours[1], theirs[1]].map((card, i) => ({ playerId: i % 2 ? 'boss' : 'you', card })) }) as RoadRound['tricks'][number];
    const blow = (kit: Kit, ...tricks: RoadRound['tricks']) => {
      const ids = battlePlayers(boss, 'Ana').map((p) => p.id);
      const result = { round: 1, dealer: 'you', trumpSuit: 'hearts', bids: zero(ids), tricksWon: { ...zero(ids), you: tricks.length }, scoreDelta: zero(ids), totals: {} } as RoundResult;
      return roadBattle(boss, from, kit, [{ result, tricks }]).blows[0]!.deeds.map((d) => [d.id, d.hit ?? d.times]);
    };
    // The 3 of hearts wins, the 9 of clubs beside it only lies there; and the other way round.
    assert.deepEqual(blow(['folk'], trick([n('clubs', 9), n('hearts', 3)])), [['folk', 15]]);
    assert.deepEqual(blow(['folk'], trick([n('clubs', 3), n('hearts', 9)])), []);
    // Two Jesters, and a Jester with a Sorcerer, in one trick.
    assert.deepEqual(blow(['rattle'], trick([special('jester', 1), n('hearts', 9)]), trick([special('jester', 2), special('jester', 3)])), [['rattle', 45]]);
    assert.deepEqual(blow(['hat', 'star'], trick([special('wizard', 1), special('wizard', 2)])), [['hat', 30], ['star', 4]]);
    // A trick is a trick, however many cards lie in it.
    assert.deepEqual(blow(['magpie', 'bird', 'word'], trick([n('hearts', 9), n('hearts', 8)])), [['magpie', 5], ['bird', 12], ['word', 15]]);
    assert.deepEqual(blow(['crown'], trick([{ id: 'crown', kind: 'number', suit: 'hearts', rank: 14 }, n('hearts', 8)])), [['crown', 20]]);
  });
  test('Second Thoughts go no further than there are tricks, however many cards you hold', () => {
    const boss = roadBoss('siren', 3, [], 'endless');
    let s = createRoadFight(boss, battlePlayers(boss, 'Ana'), 8, ['chair']);
    const [cards, tricks] = [cardsInRound(s.config, 1), tricksInRound(s.config, 1)];
    assert.deepEqual([cards, tricks, s.hands[YOU_ID]!.length], [6, 3, 6]);
    while (s.phase === 'bidding') { const r = applyAction(s, { type: 'bid', playerId: currentPlayerId(s)!, bid: currentPlayerId(s) === YOU_ID ? 3 : 0 }); assert.ok(r.ok); s = r.state; }
    s = { ...s, turnIndex: 0 };
    assert.ok(powerFits(s, 'thoughts'));
    assert.equal(usePower(s, 'thoughts', { delta: 1 }, []), null);
    assert.equal(usePower(s, 'thoughts', { delta: -1 }, [])!.bids[YOU_ID], 2);
  });
  test('the chair: your bid is the last, and it counts when all bids make as many as there are tricks', () => {
    const boss = roadBoss('siren', 3, [], 'endless');
    const s = createRoadFight(boss, battlePlayers(boss, 'Ana'), 8, ['chair']);
    assert.equal(s.players[s.dealerIndex]!.id, YOU_ID);
    assert.match(keepsake('chair').when, /number of tricks/);
    const king = roadBoss('king', 3, [], 'endless');
    assert.equal(createRoadFight(king, battlePlayers(king, 'Ana'), 8, ['chair']).dealerIndex, 0);
  });
});

// ---- at the table -----------------------------------------------------------------------------
const table = (id: BossId, kit: Kit, seed: number, beaten = 0) => {
  const boss = roadBoss(id, beaten, kit, 'medium');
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
    s = handsMoved(r.state, kit);
  }
  assert.ok(stop(s), 'it never came to that');
  return s;
}

describe('the Crown', () => {
  test('takes the place of your lowest card in every round, is the highest trump, and only a Sorcerer beats it', () => {
    for (const id of ROAD_FOLK) {
      for (let seed = 0; seed < 4; seed++) {
        const plain = table(id, [], seed);
        const { boss, game } = table(id, ['crown'], seed);
        const check = (s: GameState) => {
          const all = [...Object.values(s.hands).flat(), ...s.currentTrick.map((c) => c.card), ...s.completedTricks.flatMap((t) => t.cards.map((c) => c.card))];
          // Under chaos it waits until the hands have moved: you play it yourself.
          const yet = !modifiersNow(s).chaos || s.phase === 'playing' || s.phase === 'roundOver';
          assert.equal(all.filter(isCrown).length, yet ? 1 : 0, `${id} ${seed} ${s.phase}`);
          if (!yet) return;
          assert.ok(s.phase !== 'playing' || s.hands[YOU_ID]!.some(isCrown) || [...s.currentTrick, ...s.completedTricks.flatMap((t) => t.cards)].some((c) => isCrown(c.card) && c.playerId === YOU_ID));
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
        assert.equal(mine.filter((c) => was.some((x) => x.id === c.id)).length, mine.length - (modifiersNow(game).chaos ? 0 : 1));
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
  test('two sleeves bring two new cards, two handfuls of sand two new deals', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { s } = yourBid('goblin', [], seed);
      const [a, b] = s.hands[YOU_ID]!;
      const top = s.stock.filter((c) => c.id !== s.trump.card?.id);
      const one = usePower(s, 'sleeve', { cardId: a!.id }, [])!;
      const two = usePower(one, 'sleeve', { cardId: b!.id }, [], 1)!;
      assert.deepEqual(two.hands[YOU_ID]!.slice(0, 2), [top[0], top[1]]);
      assert.deepEqual(two.stock.slice(-2), [a, b], 'yours lie under the deck');
      assert.equal(count(two), count(s));
      const first = usePower(s, 'sand', {}, [])!;
      const again = playOn(table('goblin', [], seed).boss, first, [], (x) => currentPlayerId(x) === YOU_ID);
      assert.notDeepEqual(usePower(again, 'sand', {}, [], 1)!.hands, first.hands);
    }
  });
  test('the Crown itself can not be swapped away', () => {
    const { s } = yourBid('goblin', ['crown', 'sleeve'], 5);
    assert.equal(usePower(s, 'sleeve', { cardId: 'crown' }, ['crown']), null);
    assert.equal(usePower(s, 'fingers', { cardId: 'crown' }, ['crown']), null);
  });
  test('the Weathercock: any other colour is trump, the Crown changes with it, and the bids that were made stay', () => {
    const { boss, s } = yourBid('kraken', ['vane', 'crown'], 4);
    const suits = deckSuits(s.config.deck);
    assert.equal(suits.length, 5);
    assert.equal(usePower(s, 'vane', { suit: s.trump.suit! }, []), null);
    assert.equal(usePower(s, 'vane', {}, []), null);
    for (const suit of suits.filter((x) => x !== s.trump.suit)) {
      const now = usePower(s, 'vane', { suit }, ['vane', 'crown'])!;
      assert.equal(now.trump.suit, suit);
      assert.deepEqual(now.bids, s.bids);
      const crown = now.hands[YOU_ID]!.find(isCrown)!;
      assert.ok(crown.kind === 'number' && crown.suit === suit);
      assert.equal(count(now), count(s));
      playOn(boss, now, ['crown'], (x) => x.phase === 'roundOver');
    }
    // Four colours at every other table.
    assert.equal(usePower(yourBid('goblin', [], 4).s, 'vane', { suit: 'black' }, []), null);
  });
  test("the Keyhole shows the boss's best card, two of them the two best, and nobody else's", () => {
    for (let seed = 0; seed < 20; seed++) {
      const { s } = yourBid('goblin', [], seed);
      const plain = getPlayerView(s, YOU_ID);
      const one = roadView(plain, s, ['keyhole'], null).othersHidden;
      const two = roadView(plain, s, ['keyhole', 'keyhole'], null).othersHidden;
      assert.deepEqual(Object.keys(one), [BOSS_ID]);
      assert.deepEqual([one[BOSS_ID]!.length, two[BOSS_ID]!.length], [1, 2]);
      assert.ok(two[BOSS_ID]!.some((c) => c.id === one[BOSS_ID]![0]!.id));
      // It is the one Quick Fingers would take.
      const out = s.hands[YOU_ID]!.find((c) => c.kind === 'number')!;
      assert.ok(usePower(s, 'fingers', { cardId: out.id }, [])!.hands[YOU_ID]!.some((c) => c.id === one[BOSS_ID]![0]!.id));
    }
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
    for (const id of ROAD_FOLK) {
      const { boss, s } = yourBid(id, ['sand', 'crown'], 11);
      const again = usePower(s, 'sand', {}, ['sand', 'crown'])!;
      assert.equal(again.round, s.round);
      assert.equal(again.dealerIndex, s.dealerIndex);
      assert.equal(again.wild ?? null, s.wild ?? null);
      assert.ok(Object.values(again.bids).every((b) => b === null));
      assert.equal(again.hands[YOU_ID]!.some(isCrown), !modifiersNow(again).chaos);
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
  const at = (id: BossId, beaten: number) => { const { might, ...b } = roadBoss(id, beaten, [], 'medium'); return b; };
  const boss = at('goblin', 0);
  const lich = at('lich', 7);
  const start = { life: 100, beads: 0, burnt: 0, beaten: 0, seed: 1 };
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
  test('the umbrella: the net stays dry, and a round that never happened was not the first (#36)', () => {
    const miss = (n: number, more = {}) => round(n, 1, 0, 30, more); // 10 of your own, 30 of theirs
    const both = roadBattle(boss, start, ['umbrella', 'net'], [miss(1), miss(2), miss(3)]);
    assert.deepEqual(both.blows.map((b) => b.toYou), [0, 30, 40]);
    assert.ok(!both.blows[0]!.deeds.some((d) => d.id === 'net'));
    const again = roadBattle(boss, start, ['umbrella', 'hourglass'], [miss(1, { undone: true }), miss(2), miss(3)]);
    assert.deepEqual(again.blows.filter((b) => b.after !== 'undone').map((b) => b.toYou), [0, 0, 40]);
  });
  test("Old Clod's stone stops your blows, not what a missed bid costs him (#36)", () => {
    const clod = at('golem', 0);
    const his = (won: number, yours: number) => roadBattle(clod, start, [], [round(1, 1, yours, scoreForRound(1, won))]).blows[0]!;
    assert.deepEqual([his(0, 0).toBoss, his(0, 0).bounced ?? 0], [10, 0]);
    assert.deepEqual([his(1, 1).toBoss, his(1, 1).bounced], [24, 6]);
    assert.deepEqual([his(0, 1).toBoss, his(0, 1).bounced], [34, 6]);
    // Multiplied (D-202) he feels all of it, too: 15 of his own, and of your 45 all but the first 6.
    const both = (won: number, yours: number) => roadBattle(clod, start, ['shell'], [round(1, 1, yours, scoreForRound(1, won))]).blows[0]!;
    assert.deepEqual([both(0, 0).toBoss, both(0, 0).bounced ?? 0], [15, 0]);
    assert.deepEqual([both(0, 1).toBoss, both(0, 1).bounced], [15 + 45 - 6, 6]);
  });
  test('two hourglasses undo two rounds, and two candles are two more lives', () => {
    const kit: Kit = ['hourglass', 'hourglass'];
    const undone = [round(1, 3, 0, 40, { undone: true }), round(2, 1, 0, 10)];
    assert.deepEqual(roadBattle(boss, start, kit, undone).can, ['hourglass']);
    assert.deepEqual(roadBattle(boss, start, kit, [undone[0]!, { ...undone[1]!, undone: true }, round(3, 1, 0, 10)]).can, []);
    const b = roadBattle(boss, start, ['candle', 'candle'], [round(1, 3, 0, 200), round(2, 3, 0, 200)]);
    assert.deepEqual([b.you, b.burnt, b.winner], [75, 2, null]);
    assert.equal(roadBattle(boss, start, ['candle', 'candle'], [round(1, 3, 0, 200), round(2, 3, 0, 200), round(3, 3, 0, 200)]).winner, 'boss');
  });
  test('the candle burns once on the whole road', () => {
    const b = roadBattle(boss, start, ['candle'], [round(1, 3, 0, 200)]);
    assert.deepEqual([b.you, b.burnt, b.winner], [75, 1, null]);
    assert.equal(last(b.blows).you, 75);
    assert.equal(roadBattle(boss, { ...start, burnt: 1 }, ['candle'], [round(1, 3, 0, 200)]).winner, 'boss');
    // With a coin in your pocket it isn't lit before you have decided.
    const c = roadBattle(boss, start, ['candle', 'coin'], [round(1, 3, 0, 200)]);
    assert.deepEqual([c.you, c.burnt, c.lastChance], [0, 0, true]);
    assert.equal(roadBattle(boss, start, ['candle', 'coin'], [round(1, 3, 0, 200, { taken: true })]).you, 75);
  });
  test('the string of beads grows from round to round, and goes with you to the next fight', () => {
    const b = roadBattle({ ...boss, life: { ...boss.life, boss: 300 } }, { ...start, beads: 2 }, ['beads'], [round(1, 0, 0, 0), round(2, 0, 0, 0)]);
    assert.deepEqual(b.blows.map((x) => x.toBoss), [20 + 18, 20 + 24]);
    assert.equal(b.beads, 4);
    assert.equal(roadBattle(boss, { ...start, beads: 2 }, ['beads'], [round(1, 2, 0, 0)]).beads, 0);
  });
  test('the Safety Net is there for the first missed bid, not for the first round', () => {
    const b = roadBattle({ ...boss, life: { ...boss.life, boss: 300 } }, start, ['net'], [round(1, 0, 0, 0), round(2, 2, 0, 0), round(3, 2, 0, 0)]);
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
  test('Old Clod: the first 6 of your damage bounce off, and nothing bounces off when nothing hits', () => {
    const golem = at('golem', 5);
    const b = roadBattle(golem, start, [], [round(1, 0, 0, 0), round(2, 2, 0, 0)]);
    assert.deepEqual(b.blows.map((x) => [x.toBoss, x.bounced]), [[14, 6], [0, undefined]]);
    // The Bookworm eats through stone too: "whatever happened in it".
    const bite = Math.round(golem.life.boss / 10);
    const eaten = roadBattle(golem, start, ['worm'], [round(1, 0, 0, 0), round(2, 2, 0, 0)]);
    assert.deepEqual(eaten.blows.map((x) => [x.toBoss, x.bounced]), [[14 + bite, 6], [bite, undefined]]);
  });
  test('Bertram: every trick he wins costs you 6, also when he misses his bid', () => {
    const steps = (n: number, won: number, theirs: number) => { const r = round(n, 0, 0, theirs); return { ...r, result: { ...r.result, tricksWon: { you: 0, boss: won } } }; };
    const b = roadBattle(at('giant', 5), start, [], [steps(1, 2, 40), steps(2, 3, -10)]);
    assert.deepEqual(b.blows.map((x) => [x.toYou, x.stomped]), [[52, 12], [18, 18]]);
  });
  test('far down the road what the boss scores costs you more, your own missed bid does not', () => {
    const far = { ...boss, might: 1.5 };
    assert.deepEqual(roadBattle(far, start, [], [round(1, 1, 0, 30)]).blows[0]!.toYou, 10 + 45);
  });
  test('the feather burns first and is there again in the next fight; an undone round gives it back', () => {
    const kit: Kit = ['feather', 'candle', 'hourglass'];
    const big = [round(1, 3, 0, 200, { taken: true }), round(2, 3, 0, 200, { taken: true })];
    const one = roadBattle(boss, start, kit, big.slice(0, 1));
    assert.deepEqual([one.you, one.ashes, one.burnt], [30, 1, 0]);
    const two = roadBattle(boss, start, kit, big);
    assert.deepEqual([two.you, two.ashes, two.burnt, two.winner], [75, 1, 1, null]);
    const undone = roadBattle(boss, start, kit, [{ ...big[0]!, undone: true }]);
    assert.deepEqual([undone.you, undone.ashes], [100, 0]);
  });
  test('the points: more for later bosses, bids that were kept, life left, quick fights and the whole road, times the road', () => {
    const quick = [round(1, 4, 4, 0), round(2, 5, 5, 0), round(3, 5, 5, 0)];
    const b = roadBattle(boss, start, [], quick);
    assert.equal(b.winner, 'you');
    const { you, max } = b;
    const life = Math.round((50 * you) / max.you);
    const kept = b.blows.length;
    const p = roadPoints('hard', 4, b, quick.slice(0, kept));
    assert.deepEqual(p, { boss: 140, bids: 10 * kept, life, fast: 10 * (5 - kept), end: 0, times: 2, all: 2 * (140 + 10 * kept + life + 10 * (5 - kept)) });
    assert.equal(roadPoints('easy', 5, b, quick.slice(0, kept)).end, 500);
    assert.equal(roadPoints('endless', 500, b, quick).end, 0);
    // Lost: for what the boss has lost. Undone: nothing.
    const half = { ...b, winner: 'boss' as const, boss: b.max.boss / 2 };
    assert.deepEqual(roadPoints('easy', 3, half, [round(1, 1, 1, 0), round(2, 1, 1, 0, { undone: true })]), { boss: 25, bids: 10, life: 0, fast: 0, end: 0, times: 1, all: 35 });
  });
  test('Nerine sings one of your keepsakes to sleep, another one in every round, and never one that would take life or cards away', () => {
    const siren = at('siren', 6);
    const kit: Kit = ['heart', 'crown', 'coin', 'candle', 'basket', 'thumb', 'purse', 'purse', 'beads', 'net'];
    const slept = new Set(Array.from({ length: 60 }, (_, i) => asleep(siren, i, 1 + (i % 5), kit)));
    assert.deepEqual([...slept].sort(), ['beads', 'net', 'purse']);
    assert.equal(asleep(siren, 1, 1, ['heart', 'coin']), null);
    assert.equal(asleep(boss, 1, 1, kit), null);
    const seedFor = (id: KeepsakeId, bag: Kit) => Array.from({ length: 200 }, (_, i) => i).find((x) => asleep(siren, x, 1, bag) === id)!;
    // Both purses sleep. A string that sleeps doesn't break, and a net that sleeps is there for the next miss.
    const purse = roadBattle(siren, { ...start, seed: seedFor('purse', ['purse', 'purse', 'stone']) }, ['purse', 'purse', 'stone'], [round(1, 0, 0, 0)]);
    assert.deepEqual([purse.blows[0]!.toBoss, purse.blows[0]!.asleep], [28, 'purse']);
    assert.equal(roadBattle(siren, { ...start, beads: 4, seed: seedFor('beads', ['beads']) }, ['beads'], [round(1, 2, 0, 0)]).beads, 4);
    const net = (seed: number) => roadBattle(siren, { ...start, seed }, ['net', 'stone'], [round(1, 2, 0, 0), round(2, 2, 0, 0)]).blows.map((x) => x.toYou);
    const seed = Array.from({ length: 200 }, (_, i) => i).find((x) => asleep(siren, x, 1, ['net', 'stone']) === 'net' && asleep(siren, x, 2, ['net', 'stone']) === 'stone')!;
    assert.deepEqual(net(seed), [20, 0]);
  });
  test('Pinch of Salt and Black Cat: whoever misses the bid they play for, whatever their points say', () => {
    const hits = (kit: Kit, result: Partial<RoundResult>) => { const r = round(1, 0, 0, 0); return roadBattle(boss, start, kit, [{ ...r, result: { ...r.result, ...result } }]).blows[0]!.deeds.map((d) => [d.id, d.hit]); };
    // Neferu bid 1 and won nothing: −10, and +10 for a side bet that came true.
    assert.deepEqual(hits(['salt', 'cat'], { bids: { you: 0, boss: 1 }, tricksWon: { you: 0, boss: 0 }, scoreDelta: { you: 20, boss: 0 } }), [['salt', 15], ['cat', 6]]);
    // The hands were passed on: the boss plays for the 1 of guest1 and wins 2, guest1 for yours and wins 0, you for the boss's 0.
    const passed = { handFrom: { you: 'boss', boss: 'guest1', guest1: 'you' }, bids: { you: 0, boss: 0, guest1: 1 }, tricksWon: { you: 0, boss: 2, guest1: 0 } };
    assert.deepEqual(hits(['salt', 'cat'], { ...passed, scoreDelta: { you: 40, boss: 10, guest1: 20 } }), [['salt', 15], ['cat', 6]]);
  });
  test('both fall: the coin, as in the story', () => {
    const b = roadBattle(boss, { ...start, life: 20 }, [], [round(1, 4, 4, 100)]);
    assert.deepEqual([b.draw, b.winner], [true, null]);
    assert.equal(roadBattle(boss, { ...start, life: 20 }, [], [round(1, 4, 4, 100)], YOU_ID).winner, 'you');
  });
});
