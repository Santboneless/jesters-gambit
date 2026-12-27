// Every keepsake does what it says (TEST-21). What a round should come to is worked out here a second time, from the words
// on the keepsakes and what lay on the table, without a look at `roadRound`. Then whole fights are played with many bags.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_ID, DIFFICULTIES, KEEPSAKES, KEEPSAKE_IDS, ROADS, ROAD_HANDS, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, deckSuits, getPlayerView, howMany, isBossSide, isCrown, lifeWith, mostOf, roadBattle, roadBoss, roadView } from '@wizard/game-engine';
import type { Boss, KeepsakeId, Kit, RoadRound } from '@wizard/game-engine';
import { NOTHING, battleOf, bossOf, canUse, lastRound, lengthOf, nextStep, openFight, sleeping, startRun, usesLeft, yourMove } from '../src/road.ts';
import type { Fight, RoadMove, Run } from '../src/road.ts';

type Before = { life: number; max: number; beads: number; caught: number; first: boolean; beaten: number; risen: boolean };
type Promise_ = { hit: number; hurt: number; heal: number; kept: boolean; near: boolean };

/** What the words promise for this round, in exact numbers. `bag`: without what sleeps. */
function promised(bag: Kit, boss: Boss, { result: r, tricks }: RoadRound, at: Before): Promise_ {
  const n = (id: KeepsakeId) => bag.filter((k) => k === id).length;
  // Whoever has got somebody else's cards plays for the bid that came with them.
  const bidOf = (id: string) => r.bids[r.handFrom?.[id] ?? id]!;
  const everybody = Object.keys(r.bids);
  const missed = (id: string) => bidOf(id) !== r.tricksWon[id];
  const bid = bidOf(YOU_ID);
  const won = r.tricksWon[YOU_ID]!;
  const kept = bid === won;
  const near = n('steady') > 0 && Math.abs(bid - won) === 1;
  const missedIt = !kept && !near;
  const mine = tricks.filter((t) => t.winner === YOU_ID).map((t) => t.cards.find((c) => c.playerId === YOU_ID)!.card);
  const played = tricks.map((t) => t.cards.find((c) => c.playerId === YOU_ID)!.card);
  const twice = r.wild === 'doublePoints' ? 2 : 1;
  const theirs = everybody.filter(isBossSide);
  const part = (f: (d: number) => number) => theirs.reduce((sum, id) => sum + Math.max(0, f(r.scoreDelta[id]!)), 0) / theirs.length;

  // Your points. With a Steady Hand a bid that is off by one costs nothing and brings half of what it would have been worth.
  // Under chaos too few tricks cost the one who bid, not you. (What your own bid costs you in other hands goes off it, as in the card game.)
  let keepsakes = near ? (10 + 5 * bid) * twice : 0;
  const points = r.scoreDelta[YOU_ID]! + (near && !(r.handFrom && won < bid) ? 10 * twice : 0) + keepsakes;
  const base = Math.max(0, points) - keepsakes;
  let own = Math.max(0, -points);
  if (kept) {
    let more = 8 * n('stone') + 10 * bid * n('horn') + 6 * (at.beads + 1) * n('beads') + 3 * at.beaten * n('snowball');
    if (bid === 0) more += 20 * n('purse');
    if ([1, 3, 5, 7].includes(bid)) more += 15 * n('sock');
    if (n('chair') && Object.values(r.bids).reduce((a, b) => a + b, 0) === tricks.length) more += 15;
    if (n('bear')) more += Math.floor(at.life / 10);
    let all = base + more;
    if (n('mirror') && bid === r.bids[BOSS_ID]) all *= 2;
    if (n('rat') && at.life < at.max / 3) all *= 2;
    all *= 1 + 0.5 * n('paper');
    keepsakes += all - base;
  }
  keepsakes += 5 * won * n('magpie') + 15 * n('folk') * mine.filter((c) => c.kind === 'number' && c.rank <= 6).length;
  if (tricks[0]!.winner === YOU_ID) keepsakes += 12 * n('bird');
  if (tricks.at(-1)!.winner === YOU_ID) keepsakes += 15 * n('word');
  if (theirs.some(missed)) keepsakes += 15 * n('salt');
  keepsakes += 6 * n('cat') * everybody.filter((id) => id !== YOU_ID && missed(id)).length;
  if (missedIt) keepsakes += 10 * n('plates');
  keepsakes += 15 * n('rattle') * played.filter((c) => c.kind === 'jester').length + 15 * n('hat') * played.filter((c) => c.kind === 'wizard').length;
  if (n('crown') && mine.some(isCrown)) keepsakes += 20;

  const factor = (boss.fierceFrom && r.round >= boss.fierceFrom) || at.risen ? 1.5 : 1;
  if (missedIt) own *= 1 + 0.5 * n('paper');
  if (missedIt && at.caught < n('net') && !(at.first && n('umbrella'))) own = 0;
  const might = boss.might ?? 1;
  let hurt = own + part((d) => d) * might + (boss.stomps ?? 0) * might * theirs.reduce((sum, id) => sum + r.tricksWon[id]!, 0);
  if (kept && n('bridge')) hurt /= 2;
  hurt = Math.max(0, hurt - 7 * n('coat'));
  if (n('lid')) hurt = Math.min(hurt, 35 / factor);
  if (n('umbrella') && at.first) hurt = 0;
  if (n('hedgehog')) keepsakes += hurt / 3;
  if (n('shell')) keepsakes *= 1.5;
  // Stone skin takes from your blows only; what he loses by his own bid he loses.
  const hit = Math.max(0, base + keepsakes - (boss.armour ?? 0)) + part((d) => -d);
  return {
    hit: hit * factor, hurt: hurt * factor, kept, near,
    heal: 4 * n('herbs') + (kept ? 8 * n('soup') : 0) + (won === 0 ? 15 * n('slippers') : 0),
  };
}

/** One fight, played by a bot that uses what it has whenever the dice say so. Gives back what isn't as promised. */
function fightWith(run: Run, dice: () => number): { fight: Fight; wrong: string[] } {
  const wrong: string[] = [];
  let f = openFight(run, 'Ana');
  const boss = bossOf(run)!;
  const any = <T,>(list: readonly T[]) => list[Math.floor(dice() * list.length)]!;
  let checked = 0;
  let beads = run.beads;
  let caught = 0;
  /** What stands under the results comes to the change of both lives. */
  const told = (say: (what: string) => void) => {
    const now = battleOf(f);
    const was = battleOf({ ...f, rounds: f.rounds.slice(0, -1) });
    const t = lastRound(now, boss, Math.min(run.life, now.max.you));
    const you = Math.max(0, was.you - t.toYou + t.mended);
    const burns = now.burnt > was.burnt;
    if (burns ? you !== 0 || now.you !== 75 || !t.deeds.some((d) => d.id === 'candle') : you !== now.you) say(`TOLD you: ${was.you} - ${t.toYou} + ${t.mended} is not ${now.you}`);
    if (now.burnt > howMany(run.kit, 'candle') || now.burnt > was.burnt + 1) say('CANDLE burns too often');
    const hit = Math.max(0, was.boss - t.toBoss);
    if (now.risen === was.risen && hit + t.healed !== now.boss) say(`TOLD boss: ${was.boss} - ${t.toBoss} + ${t.healed} is not ${now.boss}`);
    if (t.fierce !== (was.risen || (boss.fierceFrom !== undefined && f.rounds.length >= boss.fierceFrom))) say('TOLD fierce');
  };
  for (let steps = 0; steps < 3000; steps++) {
    const b = battleOf(f);
    const say = (what: string) => wrong.push(`${boss.id} round ${f.rounds.length}: ${what} [${run.kit.join(' ')}]`);
    assert.ok(b.you >= 0 && b.you <= b.max.you && b.boss >= 0 && b.boss <= b.max.boss, 'life stays in its bounds');
    if (f.rounds.length > checked) {
      checked = f.rounds.length;
      // The first round that has happened.
      const first = f.rounds.slice(0, -1).every((r) => r.undone);
      const now = f.rounds.at(-1)!;
      const was = battleOf({ ...f, rounds: f.rounds.slice(0, -1) });
      const sleeps = sleeping(f);
      const bag = run.kit.filter((k) => k !== sleeps);
      const p = promised(bag, boss, now, { life: was.you, max: was.max.you, beads, caught, first, beaten: run.bosses, risen: was.risen });
      const blow = b.blows.at(-1)!;
      // Every keepsake that has to do with a third or a half may round once.
      const loose = 1 + 1.5 * ['paper', 'hedgehog', 'shell'].filter((k) => bag.includes(k as KeepsakeId)).length;
      const about = `bid ${now.result.bids[YOU_ID]} won ${now.result.tricksWon[YOU_ID]}${now.result.handFrom ? ' chaos' : ''} ${now.result.wild ?? ''} deeds ${blow.deeds.map((d) => `${d.id}:${d.hit ?? ''}/${d.hurt ?? ''}/${d.heal ?? ''}`).join(' ')}`;
      if (Math.abs(p.hit - blow.toBoss) > loose) say(`HIT ${blow.toBoss}, promised ${p.hit.toFixed(1)}; ${about}`);
      if (Math.abs(p.hurt - blow.toYou) > 0.51 + (bag.includes('coat') ? 0.5 : 0)) say(`HURT ${blow.toYou}, promised ${p.hurt.toFixed(1)}; ${about}`);
      const life = Math.max(0, Math.min(was.max.you, was.you - blow.toYou + p.heal));
      if (life !== b.you && !(b.you === 75 && life === 0 && b.burnt === was.burnt + 1)) say(`LIFE ${b.you}, promised ${life}; ${about}`);
      const deedHeal = blow.deeds.reduce((sum, d) => sum + (d.heal ?? 0), 0);
      if (deedHeal !== p.heal) say(`HEAL ${deedHeal}, promised ${p.heal}`);
      const hits = blow.deeds.reduce((sum, d) => sum + (d.hit ?? 0), 0);
      const yours = now.result.scoreDelta[YOU_ID]!;
      const theirs = Object.keys(now.result.bids).filter(isBossSide);
      const factor = (boss.fierceFrom && now.result.round >= boss.fierceFrom) || was.risen ? 1.5 : 1;
      const cost = p.near && !(now.result.handFrom && now.result.tricksWon[YOU_ID]! < now.result.bids[now.result.handFrom[YOU_ID]!]!) ? 10 * (now.result.wild === 'doublePoints' ? 2 : 1) : 0;
      const lines = (Math.max(0, yours + cost + (yours + cost < 0 ? hits : 0)) + (yours + cost < 0 ? 0 : hits) + theirs.reduce((sum, id) => sum + Math.max(0, -now.result.scoreDelta[id]!), 0) / theirs.length - (blow.bounced ?? 0)) * factor;
      if (yours + cost >= 0 && Math.abs(lines - blow.toBoss) > 1) say(`LINES ${lines}, hit ${blow.toBoss}; ${about}`);
      if (!sleeps || sleeps !== 'beads') beads = p.kept ? beads + 1 : p.near ? beads : 0;
      if (b.beads !== beads) say(`BEADS ${b.beads}, promised ${beads}`);
      if (!p.kept && !p.near && bag.includes('net') && !(first && bag.includes('umbrella'))) caught++;
      told(say);
      // The order in which things were found makes no difference.
      const other = [...run.kit].sort(() => dice() - 0.5);
      const again = battleOf({ ...f, run: { ...run, kit: other } });
      assert.deepEqual({ ...again, blows: again.blows.map((x) => [x.toBoss, x.toYou, x.you, x.boss]) }, { ...b, blows: b.blows.map((x) => [x.toBoss, x.toYou, x.you, x.boss]) });
    }
    if (b.winner) return { fight: f, wrong };
    const go = (m: RoadMove) => { const r = yourMove(f, m); assert.ok(r.ok, JSON.stringify(m)); f = r.fight; };
    if (b.can.length && (b.lastChance || dice() < 0.4)) {
      const type = b.lastChance && dice() < 0.2 ? 'take' : any(b.can);
      const old = battleOf(f);
      go({ type });
      const now = battleOf(f);
      const before = battleOf({ ...f, rounds: f.rounds.slice(0, -1) });
      if (type === 'hourglass') {
        if (now.you !== before.you || now.boss !== before.boss || now.beads !== before.beads || now.burnt !== before.burnt) say('UNDO is not as it was');
        beads = before.beads;
        const r = f.rounds.at(-1)!.result;
        const bid = r.bids[r.handFrom?.[YOU_ID] ?? YOU_ID]!;
        const dry = f.rounds.slice(0, -1).every((x) => x.undone) && run.kit.includes('umbrella') && sleeping(f) !== 'umbrella';
        const near = Math.abs(bid - r.tricksWon[YOU_ID]!) === 1 && run.kit.includes('steady') && sleeping(f) !== 'steady';
        if (bid !== r.tricksWon[YOU_ID] && !near && run.kit.includes('net') && sleeping(f) !== 'net' && !dry) caught--;
      }
      told(say);
      if (old.beads !== now.beads && type !== 'hourglass') say('the string changed');
      continue;
    }
    const usable = [...new Set(run.kit)].filter((id) => id !== 'coin' && id !== 'hourglass' && canUse(f, id));
    if (usable.length && dice() < 0.6) {
      const id = any(usable);
      const left = usesLeft(f, id);
      const card = any(f.game.hands[YOU_ID]!.filter((c) => !isCrown(c)));
      const others = f.game.players.filter((x) => x.id !== YOU_ID).map((x) => x.id);
      const m = { type: 'power', id, target: any(others), ...(card ? { cardId: card.id } : {}), suit: any(deckSuits(f.game.config.deck).filter((s) => s !== f.game.trump.suit)), delta: f.game.bids[YOU_ID] ? -1 : 1 } as RoadMove;
      const r = yourMove(f, m);
      if (r.ok) { f = r.fight; if (usesLeft(f, id) !== left - 1) say(`${id} is not used up`);
        // No card is there twice, everybody has as many as before, and there is one Crown, of the trump colour.
        const { hands, stock, trump, round, phase } = f.game;
        const all = [...Object.values(hands).flat(), ...stock].map((c) => c.id);
        const crowns = Object.values(hands).flat().filter(isCrown);
        if (phase === 'bidding' && (new Set(all).size !== all.length || Object.values(hands).some((h) => h.length !== ROAD_HANDS[round - 1]))) say(`${id}: the cards don't add up`);
        if (crowns.length > 1 || crowns.some((c) => c.kind === 'number' && c.suit !== trump.suit)) say(`${id}: the Crown`);
        continue;
      }
    }
    const next = nextStep(f);
    if (next) { f = next; continue; }
    const v = roadView(getPlayerView(f.game, YOU_ID), f.game, run.kit, f.spied);
    go(chooseBotMove(v, 'medium', { rng: dice, seen: cardsPlayedThisRound(f.game) })!);
  }
  throw new Error('the fight does not end');
}

const runWith = (seed: number, kit: Kit, bosses: number, dice: () => number, level = DIFFICULTIES[seed % 4]!): Run =>
  ({ ...startRun(NOTHING, 1000, seed, level), kit, bosses, picked: bosses + 1, life: Math.max(1, Math.ceil(dice() * lifeWith(kit))), beads: Math.floor(dice() * 4) });
const count = (n: number) => Number(process.env['BAGS'] ?? n);

describe('every keepsake does what it says', () => {
  for (const { id, name } of KEEPSAKES) {
    test(`${name}, one and as many as there can be`, () => {
      const wrong: string[] = [];
      for (let many = 1; many <= mostOf(id); many++) for (let i = 0; i < count(2); i++) {
        const dice = createRng(1000 * many + i);
        const level = DIFFICULTIES[i % 4]!;
        wrong.push(...fightWith(runWith(i, Array<KeepsakeId>(many).fill(id), Math.floor(dice() * lengthOf(level)), dice, level), dice).wrong);
      }
      assert.deepEqual(wrong, []);
    });
  }
  const bagOf = (dice: () => number, kit: KeepsakeId[] = []) => {
    const size = 5 + Math.floor(dice() * 11);
    while (kit.length < size) { const id = KEEPSAKE_IDS[Math.floor(dice() * KEEPSAKE_IDS.length)]!; if (howMany(kit, id) < mostOf(id)) kit.push(id); }
    return kit;
  };
  test('bags of 5 to 15, on every road and against every boss', () => {
    const wrong: string[] = [];
    const met = new Set<string>();
    // Every place on the four roads.
    const places = DIFFICULTIES.flatMap((level) => Array.from({ length: ROADS[level].bosses }, (_, bosses) => ({ level, bosses })));
    for (let i = 0; i < places.length * Math.ceil(count(2) / 3); i++) {
      const dice = createRng(77 + i);
      const { level, bosses } = places[i % places.length]!;
      const run = runWith(i, bagOf(dice), bosses, dice, level);
      met.add(bossOf(run)!.id);
      wrong.push(...fightWith(run, dice).wrong);
    }
    assert.deepEqual(wrong, []);
    assert.equal(met.size, 15);
  });
  test('under the results stands what is true after the coin', () => {
    const start = { life: 150, beads: 0, burnt: 0, beaten: 0, seed: 1 };
    const hit = (boss: Boss, kit: Kit, life: number, coin: 'double' | 'nothing') => {
      const result = { round: 1, dealer: YOU_ID, trumpSuit: null, bids: { you: 2, boss: 1 }, tricksWon: { you: 0, boss: 1 }, scoreDelta: { you: -20, boss: 30 }, totals: {} };
      const b = roadBattle(boss, { ...start, life }, kit, [{ result, tricks: [], coin }]);
      const { toYou, mended, healed, deeds } = lastRound(b, boss, life);
      return [b.you, toYou, mended, healed, deeds.map((d) => d.id).join()];
    };
    const lich = { ...roadBoss('lich', 0, [], 'medium'), life: { you: 150, boss: 100 } };
    // Nothing: no wound, so Mortimer drains nothing, and full life has no room for the herbs.
    assert.deepEqual(hit(lich, ['coin', 'herbs', 'plates'], 150, 'nothing'), [150, 0, 0, 0, 'plates,herbs']);
    assert.deepEqual(hit(lich, ['coin', 'herbs', 'plates'], 150, 'double'), [54, 100, 4, 10, 'plates,herbs']);
    // The candle burns after the coin has fallen, and that is said, too.
    assert.deepEqual(hit(lich, ['coin', 'candle'], 60, 'double'), [75, 100, 0, 0, 'candle']);
  });
  test('two or three that are strange together, against Nerine, the Sorcerer and Ignara', () => {
    const together: KeepsakeId[][] = [
      ['net', 'paper'], ['net', 'net', 'paper', 'paper', 'steady'], ['umbrella', 'lid'], ['umbrella', 'net', 'paper'], ['candle', 'coin'], ['candle', 'candle', 'hourglass'], ['candle', 'coin', 'hourglass'],
      ['crown', 'sleeve', 'sleeve', 'sleeve'], ['crown', 'fingers'], ['crown', 'sand', 'sand'], ['crown', 'vane', 'vane'], ['crown', 'sand', 'vane', 'fingers', 'sleeve'],
      ['hedgehog', 'coin', 'lid'], ['shell', 'hedgehog', 'steady'], ['mirror', 'rat', 'paper', 'bear'], ['soup', 'slippers', 'herbs', 'coin'], ['beads', 'steady', 'hourglass'],
    ];
    const wrong: string[] = [];
    const places = (['siren', 'wizard', 'dragon'] as const).map((id) => {
      for (let seed = 0; ; seed++) for (let bosses = 0; bosses < lengthOf('hard'); bosses++) if (bossOf({ ...startRun(NOTHING, 1, seed, 'hard'), bosses })!.id === id) return { seed, bosses };
    });
    for (const [i, kit] of together.entries()) for (const { seed, bosses } of places) for (let n = 0; n < Math.ceil(count(2) / 3); n++) {
      const dice = createRng(1000 * i + n);
      wrong.push(...fightWith({ ...runWith(seed, kit, bosses, dice, 'hard'), life: n % 2 ? 150 : 40 }, dice).wrong);
    }
    assert.deepEqual(wrong, []);
  });
});
