// The Road (D-157): one life, choices that a reload doesn't change, powers and the coin played again, and two windows.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_ID, DIFFICULTIES, KEEPSAKES, ROAD, ROAD_LEVELS, STARS, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, deckSuits, getPlayerView, howMany, keepsake, lifeWith, roadStars, roadView, treasureAt } from '@wizard/game-engine';
import type { KeepsakeId, RoadLevel } from '@wizard/game-engine';
import { NOTHING, endlessOpen, opened, pointsOf, atStake, battleOf, better, biteOf, bossOf, canUse, choose, choosing, fightId, giveUp, lengthOf, mostInARun, nextStep, offerOf, openFight, readRuns, scoreOf, scoreText, startOver, startRun, suggested, usesLeft, walked, wentOn, withFight, yourMove } from '../src/road.ts';
import type { Fight, RoadMove, Run, Saved } from '../src/road.ts';

import { big } from '../src/numbers.ts';
import { blowMs, bossParts, heard, passed, restOf, score, slipsOf, sums, timing } from '../src/roadsum.ts';
import { roadText } from '../src/roadtext.ts';
import { CODES, COLOURS, ROOM, ROOMS, THING, THINGS } from '../src/art/keepsakes.ts';

const MEDIUM = lengthOf('medium');
const reload = (s: Saved): Saved => readRuns(JSON.stringify(s));
const begin = (seed: number, level: RoadLevel = 'medium'): Run => { const r = startRun(NOTHING, 1000, seed, level); return choose(r, offerOf(r)[0]!); };
/** A run that has everything (more than anybody can carry). */
const everything = (seed: number, bosses = 0, level: RoadLevel = 'medium'): Run => ({ ...startRun(NOTHING, 1000, seed, level), bosses, picked: bosses + 1, kit: KEEPSAKES.map((k) => k.id), life: 120 });

/** Your move: whatever can be used is used, and the cards are played as a medium bot would, or (to lose) as badly as possible. */
function play(f: Fight, well = true): Fight {
  const rng = createRng(f.run.steps + 1);
  const b = battleOf(f);
  const go = (m: RoadMove): Fight => { const r = yourMove(f, m); assert.ok(r.ok, `${JSON.stringify(m)}: ${r.ok ? '' : r.error.message}`); return r.fight; };
  if (b.lastChance) return go(b.can[0] ? { type: b.can[0] } : { type: 'take' });
  const card = f.game.hands[YOU_ID]!.find((c) => c.kind === 'number' && c.id !== 'crown' && !f.game.hidden?.[YOU_ID]?.includes(c.id));
  if (well) {
    if (canUse(f, 'spyglass')) return go({ type: 'power', id: 'spyglass', target: BOSS_ID });
    for (const id of ['fingers', 'sleeve'] as const) if (card && canUse(f, id)) return go({ type: 'power', id, cardId: card.id });
    const suit = deckSuits(f.game.config.deck).find((s) => s !== f.game.trump.suit)!;
    if (canUse(f, 'vane')) return go({ type: 'power', id: 'vane', suit });
    if (canUse(f, 'sand')) return go({ type: 'power', id: 'sand' });
    if (canUse(f, 'thoughts')) return go({ type: 'power', id: 'thoughts', delta: f.game.bids[YOU_ID]! > 0 ? -1 : 1 });
  }
  const v = roadView(getPlayerView(f.game, YOU_ID), f.game, f.run.kit, f.spied);
  if (!well && v.phase === 'bidding') {
    const all = yourMove(f, { type: 'bid', bid: v.tricks });
    return all.ok ? all.fight : go({ type: 'bid', bid: v.tricks - 1 });
  }
  if (!well && v.phase === 'playing') return go({ type: 'play', cardId: v.legalCardIds[0]! });
  return go(chooseBotMove(v, 'medium', { rng, seen: cardsPlayedThisRound(f.game) })!);
}
/** Every table of a fight, from the deal to the end. */
function tables(run: Run, well = true): Fight[] {
  const all = [openFight(run, 'Ana')];
  while (!battleOf(all.at(-1)!).winner) {
    assert.ok(all.length < 3000, 'the fight does not end');
    const f = all.at(-1)!;
    const b = battleOf(f);
    // Sometimes the coin, although it isn't the last chance.
    if (well && !b.lastChance && b.can.includes('coin') && f.run.steps % 2) { const r = yourMove(f, { type: 'coin' }); assert.ok(r.ok); all.push(r.fight); continue; }
    all.push(nextStep(f) ?? play(f, well));
  }
  return all;
}
const winner = (f: Fight) => battleOf(f).winner;
const run = Array.from({ length: 20 }, (_, i) => begin(i)).find((r) => winner(tables(r).at(-1)!) === 'you')!;
const won = tables(run);
const lost = tables(run, false);

describe('choosing', () => {
  test('one of three before the first fight, and again after every win; nothing else counts', () => {
    const start = startRun(NOTHING, 1000, 7, 'medium');
    assert.ok(choosing(start));
    assert.deepEqual([start.life, start.kit], [ROAD.life, []]);
    const [a] = offerOf(start);
    const other = KEEPSAKES.find((k) => !offerOf(start).includes(k.id))!.id;
    assert.equal(choose(start, other), start);
    const next = choose(start, a!);
    assert.deepEqual(next.kit, [a]);
    assert.ok(!choosing(next));
    assert.equal(choose(next, offerOf(next)[0]!), next);
    // The same three after a reload.
    assert.deepEqual(offerOf(reload({ ...NOTHING, run: start }).run!), offerOf(start));
  });
  test('a rest gives life back and nothing to carry; a heart gives more life at once', () => {
    const tired: Run = { ...begin(1), bosses: 2, picked: 2, life: 60 };
    const rested = choose(tired, 'rest');
    assert.deepEqual([rested.life, rested.kit, choosing(rested)], [60 + ROAD.rest, tired.kit, false]);
    assert.equal(choose({ ...tired, life: lifeWith(tired.kit) }, 'rest').life, lifeWith(tired.kit));
    const seed = Array.from({ length: 200 }, (_, i) => i).find((s) => offerOf({ ...tired, seed: s }).includes('heart'))!;
    const hearty = choose({ ...tired, seed }, 'heart');
    assert.equal(hearty.life - tired.life, lifeWith(['heart']) - lifeWith([]));
  });
  test('after the third, the sixth, the ninth and the twelfth boss it is a treasure', () => {
    for (let bosses = 1; bosses < 15; bosses++) {
      const r: Run = { ...begin(3, 'challenge'), bosses, picked: bosses };
      assert.ok(offerOf(r).every((id) => !!keepsake(id).treasure === treasureAt(bosses)), String(bosses));
    }
  });
});

describe('the run', () => {
  test('a win: on to the next boss with the life that is left and a little more, and something to choose', () => {
    const end = won.at(-1)!;
    const b = battleOf(end);
    const s = withFight(NOTHING, end);
    assert.equal(s.run!.bosses, 1);
    assert.equal(s.run!.life, Math.min(lifeWith(run.kit), b.you + ROAD.heal + (run.kit.includes('basket') ? ROAD.basket : 0)));
    assert.ok(choosing(s.run!));
    assert.equal(s.run!.damage, b.blows.reduce((n, x) => n + x.toBoss, 0));
    assert.deepEqual([s.run!.moves, s.run!.steps, s.best], [[], 0, {}]);
    assert.notEqual(bossOf(s.run!)!.id, bossOf(run)!.id);
    assert.notEqual(fightId(s.run!), fightId(run));
    assert.equal(mostInARun(s), 1);
  });
  test('a loss ends it: best and last are kept, and the next run is a later one, whatever the clock says', () => {
    const end = lost.at(-1)!;
    assert.equal(winner(end), 'boss');
    const before = { easy: { bosses: 6, points: 900, damage: 9 }, medium: { bosses: 2, points: 500, damage: 5 } };
    const s = withFight({ ...NOTHING, best: before }, end);
    assert.deepEqual([s.run, s.best, s.last], [null, before, { ...scoreOf(end), began: run.began, level: 'medium' }]);
    // On every road for itself.
    const first = withFight({ ...NOTHING, best: { easy: before.easy } }, end);
    assert.deepEqual(first.best, { easy: before.easy, medium: scoreOf(end) });
    const again = startRun(first, 5, 9, 'medium');
    assert.ok(again.began > run.began);
    assert.equal(wentOn(first, again), false);
  });
  test('the last boss ends the run as well, on each of the four roads', () => {
    assert.deepEqual(DIFFICULTIES.map(lengthOf), [6, 9, 12, 15]);
    for (const level of DIFFICULTIES) {
      const last: Run = { ...everything(2, lengthOf(level) - 1, level), life: 400 };
      assert.equal(bossOf(last)!.id, 'wizard');
      const end = Array.from({ length: 12 }, (_, i) => i).map((seed) => tables({ ...last, seed }).at(-1)!).find((f) => winner(f) === 'you')!;
      const s = withFight(NOTHING, end);
      assert.equal(s.run, null);
      assert.equal(s.best[level]!.bosses, lengthOf(level));
      assert.deepEqual(walked(reload(s)), [level]);
      // The next longer one is ticked already.
      assert.equal(suggested(s, 'easy'), DIFFICULTIES[DIFFICULTIES.indexOf(level) + 1] ?? 'challenge');
    }
  });
  test('which road is ticked: the shortest at first, then the one you chose, then the one you were on', () => {
    assert.equal(suggested(NOTHING, null), 'easy');
    assert.equal(suggested(NOTHING, 'hard'), 'hard');
    assert.equal(suggested({ ...NOTHING, last: { bosses: 1, points: 0, damage: 3, began: 1, level: 'medium' } }, null), 'medium');
    assert.equal(suggested({ ...NOTHING, best: { easy: { bosses: 1, points: 0, damage: 3 }, medium: { bosses: 1, points: 0, damage: 3 } } }, 'nonsense'), 'medium');
  });
  test('with everything in the bag, against every boss: a reload at any moment changes neither cards, bots, coin nor powers', () => {
    const used = new Set<KeepsakeId>();
    for (let n = 0; n < 20; n++) {
      const bosses = n % 15;
      // Every other time without what keeps the blows away, and without what ends a fight at once: there is nothing to toss the coin for then.
      const bag = everything(60 + n, bosses, 'challenge');
      const all = tables(n % 2 ? { ...bag, kit: bag.kit.filter((id) => !['umbrella', 'coat', 'bridge', 'net', 'steady', 'jar', 'shell', 'pack', 'boots', 'thumb', 'worm', 'glass', 'star', 'drum', 'coat'].includes(id)) } : bag);
      for (const f of all) for (const u of f.used) used.add(u.id);
      if (all.some((f) => f.rounds.some((r) => r.coin))) used.add('coin');
      for (let i = 0; i < all.length - 1; i += 5) {
        const s = reload(withFight(NOTHING, all[i]!));
        assert.deepEqual(openFight(s.run!, 'Ana'), all[i], `boss ${bosses}, step ${i}`);
      }
    }
    for (const id of ['spyglass', 'fingers', 'sleeve', 'sand', 'vane', 'thoughts', 'coin'] as const) assert.ok(used.has(id), id);
  });
  test('the Spyglass: another hand in every round, or the same one again (D-176)', () => {
    let f = openFight({ ...begin(6, 'challenge'), kit: ['spyglass', 'heart', 'heart', 'heart'], bosses: 9, picked: 10, life: 270 }, 'Ana');
    const looked: string[] = [];
    for (let i = 0; i < 400 && looked.length < 3; i++) {
      if (canUse(f, 'spyglass')) {
        assert.equal(f.spied, null, 'a new round begins with every hand closed');
        const target = [BOSS_ID, 'guest1', BOSS_ID][looked.length]!;
        const r = yourMove(f, { type: 'power', id: 'spyglass', target });
        assert.ok(r.ok);
        f = r.fight;
        assert.equal(f.spied, target);
        assert.deepEqual(roadView(getPlayerView(f.game, YOU_ID), f.game, f.run.kit, f.spied).othersHidden[target], f.game.hands[target]);
        assert.ok(!canUse(f, 'spyglass'), 'once in every round');
        looked.push(target);
      }
      f = nextStep(f) ?? play(f);
    }
    assert.equal(looked.length, 3);
  });
  test('double or nothing says beforehand what is at stake, and it comes true', () => {
    let tossed = 0;
    for (let seed = 1; seed < 60 && tossed < 12; seed++) for (const f of tables({ ...everything(seed, 1), kit: everything(seed).kit.filter((id) => id !== 'umbrella'), life: 60 }, false)) {
      if (!battleOf(f).can.includes('coin')) continue;
      const { hurt, nothing, keep, double } = atStake(f);
      assert.equal(keep, battleOf(f).you);
      assert.ok(hurt > 0 && nothing >= keep && keep >= double && double === Math.max(0, nothing - 2 * hurt), JSON.stringify({ hurt, nothing, keep, double }));
      const r = yourMove(f, { type: 'coin' });
      assert.ok(r.ok);
      assert.equal(battleOf(r.fight).you, r.fight.rounds.at(-1)!.coin === 'double' ? double : nothing);
      tossed++;
    }
    assert.ok(tossed >= 12);
  });
  test('what is used up stays used up: once in a fight or in a round, for every one you have', () => {
    const twice: Run = { ...everything(52, 3), kit: ['sleeve', 'vane', 'sleeve', 'sand', 'vane', 'sand', 'sleeve'] };
    const often = tables(twice);
    assert.ok(often.some((f) => f.used.filter((u) => u.id === 'sleeve' && u.round === 1).length === 3), 'three sleeves, three cards');
    assert.deepEqual([usesLeft(often[0]!, 'sleeve'), usesLeft(often[0]!, 'vane'), usesLeft(often[0]!, 'fingers')], [3, 2, 0]);
    for (const all of [tables(everything(50)), tables(everything(51, 4)), often]) {
      const last = all.at(-1)!;
      for (const { id, round } of last.used) {
        const same = last.used.filter((u) => u.id === id && (keepsake(id).per === 'fight' || u.round === round));
        assert.ok(same.length <= howMany(last.run.kit, id), id);
      }
      // The bots never see the Crown before it is played, nor what you see.
      for (const f of all) assert.equal(getPlayerView(f.game, BOSS_ID).hand.some((c) => c.id === 'crown'), f.game.hands[BOSS_ID]!.some((c) => c.id === 'crown'));
    }
  });
  test('a move that makes no sense is refused, and changes nothing', () => {
    const f = openFight(begin(4), 'Ana');
    for (const m of [{ type: 'coin' }, { type: 'hourglass' }, { type: 'take' }, { type: 'power', id: 'crown' }, { type: 'power', id: 'sleeve', cardId: 'H1' }, { type: 'power', id: 'spyglass', target: 'boss' }] as RoadMove[]) {
      if (m.type === 'power' && f.run.kit.includes(m.id)) continue;
      assert.equal(yourMove(f, m).ok, false, JSON.stringify(m));
    }
    const all: Fight = { ...f, run: { ...f.run, kit: ['spyglass'] } };
    assert.equal(yourMove(all, { type: 'power', id: 'spyglass', target: YOU_ID }).ok, false);
    assert.equal(yourMove(all, { type: 'power', id: 'spyglass' }).ok, false);
  });
  test('a decided fight can not be played again, neither after a reload nor in a second window', () => {
    const over = reload(withFight(NOTHING, lost.at(-1)!));
    const old = lost[10]!;
    assert.ok(wentOn(over, old.run));
    assert.equal(withFight(over, old), over);
    const further = withFight(NOTHING, won.at(-1)!);
    assert.equal(withFight(further, old), further);
  });
  test('starting over: the run counts as it stands, the next one begins, and the old one can not come back (D-159)', () => {
    const before = withFight(NOTHING, won.at(-1)!); // one boss beaten
    // In the middle of a fight, after a round that hurt the boss: that counts as well.
    const hit = won.findLast((f) => scoreOf(f).damage > f.run.damage && !battleOf(f).winner)!;
    assert.ok(hit);
    for (const [saved, score] of [[before, { bosses: 1, points: before.run!.points, damage: before.run!.damage }], [withFight(NOTHING, hit), scoreOf(hit)]] as const) {
      const after = reload(startOver(saved, 5, 77, 'medium'));
      assert.deepEqual(after.best, { medium: score });
      assert.deepEqual(after.last, { ...score, began: saved.run!.began, level: 'medium' });
      assert.deepEqual({ ...after.run!, began: 0 }, { ...startRun(NOTHING, 0, 77, 'medium'), began: 0 });
      assert.ok(after.run!.began > saved.run!.began, 'later than the one before, also if the clock was put back');
      assert.ok(wentOn(after, saved.run!)); // in a second window it is over as well
    }
    // A better one from before stays the best; a run without a single hit leaves no trace.
    const best = { medium: { bosses: 7, points: 1000, damage: 1000 } };
    assert.deepEqual(startOver({ ...before, best }, 5, 1, 'medium').best, best);
    const fresh: Saved = { ...NOTHING, best, run: choose(startRun(NOTHING, 9, 3, 'medium'), offerOf(startRun(NOTHING, 9, 3, 'medium'))[0]!) };
    assert.deepEqual({ ...startOver(fresh, 5, 1, 'medium'), run: null }, { ...fresh, run: null });
    assert.deepEqual(giveUp(fresh), { ...fresh, run: null });
    assert.ok(startOver(fresh, 5, 1, 'medium').run!.began > 9);
  });
  test('two windows: whoever is behind takes over what the other one played or chose', () => {
    const ahead = withFight(NOTHING, won.findLast((f) => f.run.moves.length === 5)!);
    const behind = won.find((f) => f.run.moves.length === 3)!;
    assert.ok(wentOn(ahead, behind.run));
    assert.equal(withFight(ahead, behind), ahead);
    assert.equal(wentOn(withFight(NOTHING, behind), ahead.run!), false);
    const won1 = withFight(NOTHING, won.at(-1)!).run!;
    assert.ok(wentOn({ ...NOTHING, run: choose(won1, 'rest') }, won1));
    assert.equal(wentOn(NOTHING, behind.run), false); // where nothing can be saved, the game goes on
  });
});

describe('the endless road and what a walked road opens', () => {
  const done = (level: RoadLevel) => ({ bosses: lengthOf(level), points: 1000, damage: 9 });
  const three = { easy: done('easy'), medium: done('medium'), hard: done('hard') };
  test('it opens when all four were walked, and is ticked only then', () => {
    assert.ok(!endlessOpen({ ...NOTHING, best: three }));
    assert.equal(suggested({ ...NOTHING, best: three }, 'endless'), 'hard');
    const all: Saved = { ...NOTHING, best: { ...three, challenge: done('challenge') } };
    assert.ok(endlessOpen(all));
    assert.equal(suggested(all, 'endless'), 'endless');
    assert.equal(suggested({ ...all, last: { ...done('challenge'), began: 1, level: 'challenge' } }, null), 'endless');
    assert.equal(opened(['easy', 'medium', 'hard'], all), 'challenge');
    assert.equal(opened(DIFFICULTIES, all), null);
  });
  test('a win there always leads on to the next boss, and a reload far out changes nothing', () => {
    for (const bosses of [15, 29, 44]) {
      const start: Run = { ...startRun(NOTHING, 1000, 3, 'endless'), bosses, picked: bosses + 1, kit: [...KEEPSAKES.map((k) => k.id), ...Array<KeepsakeId>(12).fill('stone'), ...Array<KeepsakeId>(9).fill('heart')], life: 500 };
      const all = tables(start);
      const end = all.at(-1)!;
      assert.deepEqual(openFight(reload(withFight(NOTHING, all[4]!)).run!, 'Ana'), all[4]);
      const s = withFight(NOTHING, end);
      if (winner(end) === 'you') { assert.equal(s.run!.bosses, bosses + 1); assert.deepEqual(reload(s), s); }
      else assert.equal(s.best.endless!.bosses, bosses);
    }
  });
  test('a run knows which roads were walked when it began: a win in a second window changes none of its choices', () => {
    const r = startRun({ ...NOTHING, best: three }, 5, 11, 'medium');
    assert.deepEqual(r.open, ['easy', 'medium', 'hard']);
    assert.deepEqual(reload({ ...NOTHING, run: r }).run, r);
    const offers = Array.from({ length: 60 }, (_, seed) => offerOf({ ...r, seed })).flat();
    assert.ok(offers.some((id) => keepsake(id).behind === 'hard') && !offers.some((id) => keepsake(id).behind === 'challenge'));
  });
  test('the best runs: ten of them, by points, whatever road they were on', () => {
    let s = NOTHING;
    for (let i = 1; i <= 14; i++) s = giveUp({ ...s, run: { ...startRun(s, i, i, i % 2 ? 'easy' : 'hard'), bosses: 1, points: (i * 37) % 100, damage: 5, picked: 1 } });
    assert.equal(s.top.length, 10);
    assert.deepEqual(s.top.map((t) => t.points), s.top.map((t) => t.points).sort((a, b) => b - a));
    assert.equal(s.top[0]!.points, 96);
    assert.deepEqual(reload(s), s);
    assert.deepEqual(readRuns(JSON.stringify({ ...s, top: [7, null, { bosses: 1 }, { ...s.top[1], level: 'backwards' }, ...s.top] })).top, s.top);
  });
  test('the points of a run are those of its fights', () => {
    const end = won.at(-1)!;
    const s = withFight(NOTHING, end);
    assert.ok(s.run!.points >= 150 && s.run!.points === pointsOf(end).all);
    // Written as other people read them.
    assert.equal(roadText({ bosses: 23, points: 18531, damage: 9 }, 'endless', ['stone', 'rat', 'stone', 'cat', 'word', 'folk', 'sock'], 'https://x.y'),
      "Jester's Gambit, the Road (Endless)\n23 bosses, 18,531 points ★★☆\nWith Whetstone ×2, Cornered Rat, Black Cat, Last Word, Small Folk and 1 more\nhttps://x.y");
    assert.equal(roadText({ bosses: 0, points: 12, damage: 9 }, 'easy'), "Jester's Gambit, the Road (Easy)\n0 of 6 bosses, 12 points");
  });
  test('big numbers stay short, and never say more than there is', () => {
    assert.deepEqual([0, 999, 1000, 99_999, 100_000, 999_999, 1e6, 1_250_000, 4.29e9, 3e12, 1e15].map(big), ['0', '999', '1,000', '99,999', '100K', '999.9K', '1M', '1.2M', '4.2B', '3T', '1,000T']);
  });
  test('the blow is made in time: a × has longer than what is added, what doesn\'t count takes none, and nobody waits longer than five seconds', () => {
    const [add, times, heal] = [{ hit: 5 }, { times: 2 }, { heal: 8 }];
    const none = timing({ parts: [] });
    assert.deepEqual([none.at, none.goes < none.lands, none.lands < none.ends, none.ends < 2200], [[], true, true, true]);
    const { at, goes } = timing({ parts: [add, add, heal, times, times] });
    assert.ok(at.length === 4 && at[3]! - at[2]! > 2 * (at[1]! - at[0]!) && goes > at[3]!);
    assert.deepEqual(timing({ parts: [heal, heal, heal] }), none);
    for (const n of [1, 5, 40]) assert.ok(timing({ parts: [...Array(n).fill(add), ...Array(n).fill(times)] }).ends < 5300);
    const nothing = { base: 0, parts: [], total: 0, hurt: 0 };
    assert.deepEqual([blowMs(null), blowMs(nothing)], [0, 0]);
    assert.equal(blowMs({ ...nothing, hurt: 9 }), none.ends);
  });
  test('stars are for points alone: a harder road wants more of them, and the end of a road is worth about two', () => {
    for (const level of ROAD_LEVELS) {
      const [one, two, three] = STARS[level];
      assert.ok(one < two && two < three);
      assert.deepEqual([0, one - 1, one, two, three, 1e9].map((n) => roadStars(level, n)), [0, 0, 1, 2, 3, 3]);
    }
    assert.match(roadText({ bosses: 9, points: 3400, damage: 9 }, 'medium'), /3,400 points ★★☆$/);
  });
  test('the damage counts up keepsake by keepsake, and ends at what the boss lost', () => {
    assert.deepEqual(sums({ base: 20, parts: [{ id: 'purse', hit: 20 }, { id: 'soup', heal: 8 }, { id: 'throne', times: 2 }, { id: 'shell', times: 1.5 }], total: 126 }), [20, 40, 80, 126]);
    assert.deepEqual(sums({ base: 20, parts: [], total: 20 }), [20]);
    // Everything that multiplies is one factor, as in the rules: 30 × 1.15 × 3 ends at 103, and not at 35 × 3 = 105.
    assert.deepEqual(sums({ base: 30, parts: [{ times: 1.15 }, { times: 3 }, { hit: 10 }], total: 113 }), [30, 35, 103, 113]);
  });
  test('the boss\'s own missed bid counts before everything that multiplies, its stone and its guests after it (D-202)', () => {
    const own = [{ what: 'slip', hit: 10 }, { what: 'armour', hit: -6 }, { what: 'shame', hit: 5 }, { what: 'fury', times: 1.5 }] as const;
    const parts = [...bossParts(slipsOf(own)), { id: 'purse', hit: 20 }, { id: 'glass', times: 3 }, ...bossParts(restOf(own))];
    assert.deepEqual(parts.map((p) => ('what' in p ? p.what : 'id' in p ? p.id : '')), ['slip', 'purse', 'glass', 'armour', 'shame', 'fury']);
    assert.deepEqual(sums({ base: 20, parts, total: 224 }), [20, 30, 50, 150, 144, 149, 224]);
  });
  test('what is heard while the damage grows: the number has a note that only ever climbs, a × is a hammer, and the boss has sounds of his own (D-203, D-209)', () => {
    const parts = [{ what: 'slip', hit: 10 }, { id: 'purse', hit: 20 }, { id: 'coat', hurt: -7 }, { id: 'sock', hit: 15 }, { id: 'glass', times: 3 }, { id: 'shell', times: 1.5 }, { id: 'worm', hit: 20 }, { what: 'armour', hit: -6 }, { what: 'fury', times: 1.5 }] as const;
    const all = heard({ base: 20, parts });
    assert.deepEqual(all.map((x) => x[0]!.name), ['slip', 'add', 'add', 'times', 'times', 'bite', 'bounce', 'fury']); // (what only protects you is heard with the blow)
    const note = (x: { pitch: number; tier: number }) => x.pitch * 2 ** x.tier;
    const notes = all.flat().filter((x) => x.name === 'add' || x.name === 'bell').map(note);
    assert.deepEqual(notes, [...notes].sort((a, b) => a - b));
    assert.ok(all[4]![0]!.pitch > all[3]![0]!.pitch && all[4]![0]!.volume > all[3]![0]!.volume);
    // Forty additions never run off, and nothing is ever louder than whole or higher than there are sounds for.
    for (const blow of [{ base: 10, parts: Array.from({ length: 40 }, () => ({ hit: 5 })) }, { base: 100, parts: Array.from({ length: 60 }, () => ({ times: 2 })), total: 9e15 }]) for (const x of score(blow)) assert.ok(x.volume <= 1 && x.tier <= 4 && x.pitch <= 2.01 && x.after >= 0, JSON.stringify(x));
    assert.deepEqual([passed(40, 90), passed(40, 100), passed(100, 900), passed(90, 12_000), passed(0, 0), passed(500, 100)], [0, 100, 0, 10_000, 0, 0]);
    // A thousand, a million, a billion and a trillion have a fanfare each, and everything is heard before it lands.
    for (const [k, to] of [1e3, 1e6, 1e9, 1e12].entries()) assert.deepEqual(heard({ base: 50, parts: [{ times: to / 50 }], total: to }).flat().filter((x) => x.name === 'fanfare').map((x) => x.tier), [k]);
    const long = { base: 50, parts: [{ times: 100 }, { times: 100 }, { times: 100 }], total: 5e7 };
    const names = score(long).map((x) => x.name);
    assert.ok(names.includes('riser') && names.at(-1) === 'wind' && score(long).every((x) => x.after < timing(long).lands));
  });
});

describe('what is saved', () => {
  test('a round that the hourglass has undone counts for no damage', () => {
    let hits = 0;
    for (let seed = 1; seed < 30; seed++) {
      const f = tables({ ...begin(seed), kit: ['hourglass'] }).find((x) => battleOf(x).can.includes('hourglass'))!;
      const r = yourMove(f, { type: 'hourglass' });
      assert.ok(r.ok);
      if (scoreOf(f).damage) hits++;
      assert.deepEqual(scoreOf(r.fight), { bosses: 0, points: 0, damage: 0 });
    }
    assert.ok(hits > 10);
  });
  test('damaged data: what makes sense stays, and the fight goes on from the last good move', () => {
    for (const raw of [null, '', 'null', '[]', '7', '{"run":5}', '{"run":{"began":1}}', '{"best":{"bosses":-1,"damage":2}}', '{"last":{"bosses":1,"damage":2}}']) assert.deepEqual(readRuns(raw), NOTHING);
    const at = won.findLast((f) => f.run.moves.length === 4)!;
    const saved = JSON.parse(JSON.stringify(withFight(NOTHING, at))) as { run: Record<string, unknown> };
    const broken = (change: Record<string, unknown>) => readRuns(JSON.stringify({ ...saved, run: { ...saved.run, ...change } })).run!;
    assert.equal(openFight(broken({ moves: [...at.run.moves.slice(0, 2), { at: 'x' }, ...at.run.moves.slice(2)] }), 'Ana').run.moves.length, 2);
    assert.equal(openFight(broken({ moves: [...at.run.moves.slice(0, 2), { at: 0, move: { type: 'play', cardId: 'nothing' } }] }), 'Ana').run.moves.length, 2);
    assert.deepEqual(broken({ kit: ['purse', 'purse', 'nonsense', 'crown', 'crown', 'heart', 'heart', 7] }).kit, ['purse', 'purse', 'crown', 'heart', 'heart']);
    assert.equal(broken({ life: 1e9, kit: [] }).life, ROAD.life);
    assert.equal(broken({ life: 0 }).life, 1);
    assert.equal(broken({ picked: 99 }).picked, 1);
    assert.equal(broken({ beads: -4 }).beads, 0);
  });
  test('from before there were four roads (D-162): the best is that of medium, and a run goes on there with all it has', () => {
    const run = { began: 5, seed: 9, bosses: 4, damage: 300, kit: ['heart', 'purse', 'candle'], picked: 5, life: 120, beads: 2, burnt: true, moves: [{ at: 0, move: { type: 'bid', bid: 1 } }], steps: 7 };
    const old = (more: object = {}) => readRuns(JSON.stringify({ run: { ...run, ...more }, best: { bosses: 10, damage: 2000 }, last: { bosses: 4, damage: 500, began: 3 } }));
    const s = old();
    assert.deepEqual([s.best, s.last], [{ medium: { bosses: MEDIUM, points: 0, damage: 2000 } }, { bosses: 4, points: 0, damage: 500, began: 3, level: 'medium' }]);
    assert.deepEqual(s.run, { ...run, points: 0, level: 'medium', open: [], burnt: 1, moves: [], steps: 0 });
    assert.ok(!choosing(s.run!) && winner(tables(s.run!).at(-1)!));
    // In front of the last of ten: now in front of the last of nine, the same one.
    const last = old({ bosses: 9, picked: 10 }).run!;
    assert.deepEqual([last.bosses, bossOf(last)!.id, choosing(last)], [8, 'wizard', false]);
    assert.deepEqual(readRuns(JSON.stringify(s)), s, 'and written down as it is now');
  });
  test('bosses count more than points, points more than damage, and an equal score is no new best', () => {
    const of = (bosses: number, points: number, damage: number) => ({ bosses, points, damage });
    assert.ok(better(of(3, 10, 0), of(2, 900, 900)));
    assert.ok(better(of(2, 11, 0), of(2, 10, 90)));
    assert.ok(better(of(2, 10, 11), of(2, 10, 10)));
    assert.ok(!better(of(2, 10, 10), of(2, 10, 10)));
    assert.equal(scoreText(of(1, 1412, 40), 'hard'), '1 of 12 bosses, 1,412 points');
    assert.equal(scoreText(of(23, 236_812, 40), 'endless'), '23 bosses, 236.8K points');
    // From before there were points.
    assert.equal(scoreText(of(1, 0, 40), 'hard'), '1 of 12 bosses, 40 damage');
  });
});

describe('the pictures of the keepsakes', () => {
  /** How many pixels a run-length string stands for. */
  const size = (px: string) => [...px.matchAll(/(\d*)(\D)/g)].reduce((n, [, run]) => n + Number(run || 1), 0);
  test('one for each, whole, and only in colours there are', () => {
    assert.deepEqual(Object.keys(THINGS).sort(), KEEPSAKES.map((k) => k.id).sort());
    assert.deepEqual(Object.keys(ROOMS).sort(), [...new Set(KEEPSAKES.map((k) => k.kind)), 'treasure'].sort());
    assert.equal([...CODES].length, COLOURS.length + 1);
    for (const [id, px] of Object.entries(THINGS)) assert.equal(size(px), THING * THING, id);
    for (const [id, px] of Object.entries(ROOMS)) assert.equal(size(px), ROOM.w * ROOM.h, id);
    for (const px of [...Object.values(THINGS), ...Object.values(ROOMS)]) assert.ok([...px.replace(/\d/g, '')].every((c) => CODES.includes(c)));
  });
});

describe('the results explain themselves', () => {
  /** Your loss as somebody adds it up who has only the page: your points in the list, the boss's, and the numbers beside the keepsakes. */
  const added = (f: Fight, explained: boolean): number => {
    const { result } = f.rounds.at(-1)!;
    const now = battleOf(f).blows.at(-1)!;
    const theirs = Object.entries(result.scoreDelta).filter(([id]) => id === BOSS_ID || id.startsWith('head')).reduce((n, [, d]) => n + Math.max(0, d), 0);
    const steady = now.deeds.some((d) => d.id === 'steady');
    // With a partner both of you lose by halves, and that is said there, too (`whyHurt`).
    const share = bossOf(f.run)!.mate ? 1 / 2 : 1;
    const sum = ((steady ? 0 : Math.max(0, -result.scoreDelta[YOU_ID]!)) + Math.max(0, -(result.scoreDelta['mate'] ?? 0))) * share + ((explained && biteOf(f)?.counts) || theirs) + (now.stomped ?? 0) + now.deeds.reduce((n, d) => n + (d.hurt ?? 0), 0);
    const before = battleOf({ ...f, rounds: f.rounds.slice(0, -1) });
    const { fierceFrom } = bossOf(f.run)!;
    return Math.max(0, sum) * (before.risen || (fierceFrom && result.round >= fierceFrom) ? 1.5 : 1);
  };
  const kits: KeepsakeId[][] = [['stone', 'horn', 'paper', 'soup', 'coat', 'hedgehog'], ['purse', 'herbs', 'steady', 'bridge', 'magpie'], ['net', 'plates', 'lid', 'shell', 'coat', 'coat', 'cat']];
  const ends = DIFFICULTIES.flatMap((level) => Array.from({ length: 24 }, (_, i) => tables({ ...everything(i, i % lengthOf(level), level), kit: kits[i % 3]! }, i % 2 === 0)).flat())
    .filter((f, i, all) => f.rounds.length > (all[i - 1]?.rounds.length ?? 0) && f.rounds.length && !f.rounds.at(-1)!.coin && !f.rounds.at(-1)!.undone);
  const off = (explained: boolean) => ends.filter((f) => Math.abs(added(f, explained) - battleOf(f).blows.at(-1)!.toYou) > 2);
  test('every number of life you lose can be added up from what stands there, on every road', () => {
    assert.ok(ends.length > 150, String(ends.length));
    assert.deepEqual(off(true).map((f) => [bossOf(f.run)!.id, f.run.kit.join(), added(f, true), battleOf(f).blows.at(-1)!.toYou]), []);
    assert.ok(off(false).length > 40, 'without the line about its points they do not');
  });
  test('the line about its points is only there when they count for something else than the list says', () => {
    for (const f of ends) {
      const might = bossOf(f.run)!.might ?? 1;
      const bite = biteOf(f);
      if (bite) assert.ok(bite.heads > 1 || (might > 1 && bite.counts > bite.points), JSON.stringify(bite));
      else assert.ok(battleOf(f).blows.at(-1)!.toYou === 0 || might === 1 || Object.entries(f.rounds.at(-1)!.result.scoreDelta).every(([id, d]) => id !== BOSS_ID || d <= 0));
    }
  });
});
