// The rounds of a fight in words and numbers (D-197): the history has to add up with the lives, the parts of a blow with the blow,
// and why it hurt has to be true. Played by bots, against every boss of the story.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BOSS_IDS, YOU_ID, battleState, bossAt, bossById, chooseBotMove, createRng, currentPlayerId, getPlayerView, isBossSide } from '@wizard/game-engine';
import type { GameState } from '@wizard/game-engine';
import { bestRound, fightHistory, isFierce, keptBids, rulesDid, whyHurt } from '../src/fightsum.ts';
import { roundBlow, sums } from '../src/roadsum.ts';
import { battleOf, bossOf, BATTLE } from '../src/savekinds.ts';
import { begin, isOver, nextStep, yourMove } from '../src/savegame.ts';
import { NOTHING, battleOf as roadBattleOf, nextStep as roadStep, openFight, startRun, yourMove as roadMove } from '../src/road.ts';
import type { Fight } from '../src/road.ts';

const quick = (g: GameState) => chooseBotMove(getPlayerView(g, YOU_ID), 'medium', { rng: createRng(g.round) })!;
const fights = BOSS_IDS.flatMap((boss) => (boss === 'lich' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1, 2, 3]).map((seed) => {
  let t = begin(BATTLE, { boss, level: 'easy' as const, name: 'Ana', dealer: seed % 2, seed });
  while (!isOver(BATTLE, t)) {
    const next = nextStep(BATTLE, t);
    if (next) { t = next; continue; }
    const r = yourMove(BATTLE, t, currentPlayerId(t.state.game) === YOU_ID && t.state.game.phase === 'duel' ? { type: 'callCoin', side: 'crown' } as never : quick(t.state.game));
    assert.ok(r.ok);
    t = r.table;
  }
  return { boss: bossOf(t.from), battle: battleOf(t.state, t.from), history: t.state.game.history };
}));

describe('the history of a battle of the story', () => {
  test('from the lives at the beginning every round leads to the lives after it, down to those at the end', () => {
    for (const { boss, battle, history } of fights) {
      const rows = fightHistory(battle, history);
      assert.equal(rows.length, battle.blows.length);
      let [you, his] = [battle.max.you, battle.max.boss];
      for (const r of rows) {
        assert.equal(r.you, Math.max(0, you - r.toYou) + r.mended, `${boss.id} round ${r.round}, you`);
        if (r.notes.includes('rose')) assert.equal(his - r.toBoss <= 0, true);
        else assert.equal(r.boss, Math.max(0, his - r.toBoss) + r.healed, `${boss.id} round ${r.round}, the boss`);
        [you, his] = [r.you, r.boss];
      }
      assert.deepEqual([you, his], [battle.you, battle.boss], boss.id);
      const best = bestRound(rows);
      assert.equal(best?.toBoss ?? 0, Math.max(...rows.map((r) => r.toBoss)));
      assert.ok(keptBids(rows) <= rows.length);
    }
  });
  test('a round that rose or healed says so', () => {
    const all = fights.flatMap(({ battle, history }) => fightHistory(battle, history));
    assert.ok(all.some((r) => r.notes.includes('rose')), 'nobody rose');
    assert.ok(all.some((r) => r.healed > 0), 'nobody healed');
  });
});

describe('the blow and its reasons', () => {
  /** Every round of every battle as it stood right after it. */
  const rounds = fights.flatMap(({ boss, battle, history }) => battle.blows.map((_, i) => ({ boss, r: history[i]!, battle: { ...battle, blows: battle.blows.slice(0, i + 1) } })));
  test('what stands first and all that comes to it is what the boss loses (halves and thirds are rounded once, at the end)', () => {
    for (const { boss, battle, r } of rounds) {
      const blow = roundBlow(boss, battle, r);
      const { base, parts, total } = blow;
      const made = parts.reduce((n, p) => (p.times ? n * p.times : n + (p.hit ?? 0)), base);
      assert.ok(Math.abs(made - total) <= 1.5, `${boss.id} round ${r.round}: ${JSON.stringify(blow)}`);
      assert.equal(sums(blow).at(-1), total);
    }
  });
  test('King Ralf pays for his guests, Dax and you count by halves, Old Clod has his stone', () => {
    const names = (id: string) => new Set(rounds.filter((x) => x.boss.id === id).flatMap((x) => roundBlow(x.boss, x.battle, x.r).parts.map((p) => p.name)));
    assert.ok(names('king').has('Bids the others missed'));
    assert.ok(names('demon').has("Half of Unicorn Una's") && names('demon').has('Their missed bid'));
    assert.ok(names('golem').has('Bounced off'));
    assert.ok(names('dragon').has('Fury'));
    assert.equal(roundBlow(rounds.find((x) => x.boss.id === 'demon')!.boss, rounds.find((x) => x.boss.id === 'demon')!.battle, rounds.find((x) => x.boss.id === 'demon')!.r).word, 'Half of your points');
  });
  test('whenever the round hurt you the sign, the reason or the rule of the boss says why, with the right numbers', () => {
    for (const { boss, battle, r } of rounds) {
      const now = battle.blows.at(-1)!;
      const why = whyHurt(boss, r);
      const rule = rulesDid(boss, now, isFierce(boss, battle.blows.slice(0, -1), r.round));
      const scored = Object.entries(r.scoreDelta).filter(([id]) => isBossSide(id)).reduce((n, [, d]) => n + Math.max(0, d), 0);
      if (scored) assert.ok(why[0]!.includes(String(scored)) && why[0]!.includes(boss.name), why.join(' '));
      if (now.toYou && !why.length && !now.stomped) assert.ok(r.scoreDelta[YOU_ID]! < 0, `${boss.id}: nothing says why it cost ${now.toYou}`);
      if (now.stomped) assert.ok(rule!.text.includes(`${now.stomped} of its damage`));
      if (!now.toYou) assert.deepEqual(why, []);
      assert.ok(![...why, rule?.text ?? ''].some((x) => /NaN|undefined|null/.test(x)));
    }
  });
  test('the words, once each', () => {
    const grik = bossAt(bossById('goblin'), 'medium');
    const r = (you: number, boss: number, bid: number, won: number) => ({ round: 1, bids: { you: 1, boss: bid }, tricksWon: { you: 0, boss: won }, scoreDelta: { you, boss }, totals: {}, trumpSuit: null }) as never;
    assert.deepEqual(whyHurt(grik, r(20, 50, 3, 3)), ['Grik kept a bid of 3: 50 points against you.']);
    assert.deepEqual(whyHurt(grik, r(-10, 50, 3, 3)), ['Grik kept a bid of 3: 50 points against you.', 'You lost 10 yourself.']);
    assert.deepEqual(whyHurt(grik, r(-10, -10, 3, 2)), []); // the sign says that you missed
    assert.deepEqual(whyHurt(grik, r(20, 10, 3, 2)), ['Grik scored 10 points.']); // a side bet
    assert.deepEqual(whyHurt({ ...grik, might: 1.5 }, r(20, 50, 3, 3)), ['Grik kept a bid of 3.', "Grik's 50 points count as 75 this far down the road."]);
    assert.equal(battleState(grik, []).blows.length, 0);
  });
});

test('on the Road it adds up too, with everything that mends, the coin, and a round that never happened', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const kit = ['soup', 'herbs', 'coin', 'hourglass', 'stone', 'candle', 'feather'] as const;
    let f: Fight = openFight({ ...startRun(NOTHING, 1, seed, 'hard'), kit: [...kit], picked: 1, life: 70 }, 'You');
    for (let n = 0; !roadBattleOf(f).winner && n < 5000; n++) {
      const can = roadBattleOf(f).can;
      const after = f.game.phase === 'roundOver' && can.length ? roadMove(f, { type: can[(seed + n) % can.length]! }) : null;
      if (after?.ok) f = after.fight;
      else if (roadBattleOf(f).lastChance) { const r = roadMove(f, { type: 'take' }); assert.ok(r.ok); f = r.fight; } else {
        const next = roadStep(f);
        if (next) f = next;
        else { const r = roadMove(f, f.game.phase === 'duel' ? { type: 'callCoin', side: 'crown' } : quick(f.game) as never); assert.ok(r.ok); f = r.fight; }
      }
      const battle = roadBattleOf(f);
      let [you, his] = [Math.min(70, battle.max.you), battle.max.boss];
      for (const r of fightHistory(battle, f.game.history, you)) {
        if (!r.notes.includes('feather') && !r.notes.includes('candle') && r.you) assert.equal(r.you, you - r.toYou + r.mended, `seed ${seed} round ${r.round} ${r.notes}`);
        if (!r.notes.includes('rose')) assert.equal(r.boss, Math.max(0, his - r.toBoss) + r.healed);
        [you, his] = [r.you, r.boss];
      }
      if (battle.blows.length) assert.deepEqual([you, his], [battle.you, battle.boss]);
    }
  }
});
