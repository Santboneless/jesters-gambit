// Every keepsake does what it says (TEST-21). What a round should come to is worked out here a second time, from the words
// on the keepsakes and what lay on the table, without a look at `roadRound`. Then whole fights are played with many bags.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_ID, DIFFICULTIES, KEEPSAKES, KEEPSAKE_IDS, ROADS, ROAD_FOLK, ROAD_HANDS, YOU_ID, cardsPerTrick, cardsPlayedThisRound, chooseBotMove, createRng, deckSuits, getPlayerView, howMany, isBossSide, isCrown, lifeWith, mostOf, roadBattle, roadBoss, roadOrder, roadView, trickWinnerIndex } from '@wizard/game-engine';
import type { Boss, KeepsakeId, Kit, RoadLevel, RoadRound } from '@wizard/game-engine';
import { NOTHING, battleOf, bossOf, canUse, lastRound, lengthOf, nextStep, openFight, sleeping, startRun, usesLeft, yourMove } from '../src/road.ts';
import type { Fight, RoadMove, Run } from '../src/road.ts';

type Before = { life: number; max: number; bossMax: number; beads: number; caught: number; past: number; beaten: number; risen: boolean };
type Promise_ = { hit: number; loose: number; hurt: number; heal: number; leech: number; kept: boolean; near: boolean };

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
  // With stacked decks two of the cards in a trick are yours, and one of all of them has won it.
  const mine = tricks.map((t) => t.cards[trickWinnerIndex(t.cards, r.trumpSuit)]!).filter((c) => c.playerId === YOU_ID).map((c) => c.card);
  const played = tricks.flatMap((t) => t.cards.filter((c) => c.playerId === YOU_ID).map((c) => c.card));
  // Two against two: your points and your partner's count by halves.
  const share = boss.mate ? 1 / 2 : 1;
  const partner = boss.mate ? r.scoreDelta['mate']! / 2 : 0;
  const twice = r.wild === 'doublePoints' ? 2 : 1;
  const theirs = everybody.filter(isBossSide);
  const part = (f: (d: number) => number) => theirs.reduce((sum, id) => sum + Math.max(0, f(r.scoreDelta[id]!)), 0) / theirs.length;

  // Your points. With a Steady Hand a bid that is off by one costs nothing and brings half of what it would have been worth.
  // Under chaos too few tricks cost the one who bid, not you. (What your own bid costs you in other hands goes off it, as in the card game.)
  const half = near ? Math.round((10 + 5 * bid) * twice * share) : 0; // (whole points)
  const own0 = (r.scoreDelta[YOU_ID]! + (near && !(r.handFrom && won < bid) ? 10 * twice : 0)) * share;
  const base = Math.max(0, own0);
  let own = Math.max(0, -(own0 + half));
  /** What each kind adds, all of a kind together. */
  const adds: number[] = [Math.max(0, own0 + half) - base];
  const add = (id: KeepsakeId, much: number) => { adds.push(much * n(id)); };
  if (kept) {
    add('stone', 8);
    add('horn', 10 * bid);
    add('beads', 6 * (at.beads + 1));
    add('snowball', 3 * at.beaten);
    if (bid === 0) add('purse', 20);
    if ([1, 3, 5, 7].includes(bid)) add('sock', 15);
    if (Object.values(r.bids).reduce((a, b) => a + b, 0) === tricks.length) add('chair', 15);
    add('bear', Math.floor(at.life / 10));
  }
  add('magpie', 5 * won);
  add('folk', 15 * mine.filter((c) => c.kind === 'number' && c.rank <= 6).length);
  if (tricks[0]!.winner === YOU_ID) add('bird', 12);
  if (tricks.at(-1)!.winner === YOU_ID) add('word', 15);
  if (theirs.some(missed)) add('salt', 15);
  add('cat', 6 * everybody.filter((id) => id !== YOU_ID && missed(id)).length);
  if (missedIt) add('plates', 10);
  add('rattle', 15 * played.filter((c) => c.kind === 'jester').length);
  const sorcerers = played.filter((c) => c.kind === 'wizard').length;
  add('hat', 15 * sorcerers);
  if (mine.some(isCrown)) add('crown', 20);

  const factor = (boss.fierceFrom && r.round >= boss.fierceFrom) || at.risen ? 1.5 : 1;
  if (missedIt) own *= 1 + 0.5 * n('paper');
  if (missedIt && at.caught < n('net') && !(at.past === 0 && n('umbrella'))) own = 0;
  const might = boss.might ?? 1;
  // No keepsake forgives your partner's missed bid; what makes a round hurt less helps against it.
  let hurt = own + Math.max(0, -partner) + part((d) => d) * might + (boss.stomps ?? 0) * might * theirs.reduce((sum, id) => sum + r.tricksWon[id]!, 0);
  if (n('glass')) hurt = Math.round(hurt * 1.5);
  if (kept && n('bridge')) hurt /= 2;
  hurt = Math.max(0, hurt - 7 * n('coat'));
  if (n('lid')) hurt = Math.min(hurt, 35 / factor);
  if (n('umbrella') && at.past === 0) hurt = 0;
  add('hedgehog', hurt / 3);
  // First everything is added up, then it is multiplied.
  if (n('shadow')) adds.push(Math.max(...adds));
  let times = 1;
  if (kept) {
    times *= 1.5 ** n('paper') * (1 + 0.15 * n('drum') * (at.beads + 1));
    if (bid === 0) times *= 2 ** n('throne');
    if (bid === r.bids[BOSS_ID]) times *= 2 ** n('mirror');
    if (at.life < at.max / 3) times *= 2 ** n('rat');
  }
  times *= (1 + 0.3 * n('boots') * won) * 2 ** (n('star') * sorcerers) * (1 + 0.06 * n('pack') * bag.length) * 1.5 ** n('shell') * 3 ** n('glass');
  if (at.past % 2) times *= 3 ** n('jar');
  const blow = (base + Math.max(0, partner) + adds.reduce((a, b) => a + b, 0)) * times;
  // Stone skin takes from your blows only; what he loses by his own bid he loses, multiplied like the rest (D-202).
  const slip = part((d) => -d) * times;
  // "Whatever happened in it": the worm eats through stone (D-183).
  const hit = Math.max(0, blow - (boss.armour ?? 0)) + 0.1 * n('worm') * at.bossMax + slip
    + (boss.shame ?? 0) * everybody.filter((id) => id !== YOU_ID && !isBossSide(id) && missed(id)).length;
  return {
    hit: hit * factor, hurt: hurt * factor, kept, near,
    // The blow, the worm and what the hedgehog gives back are rounded once each.
    loose: 1 + factor * (0.5 + (n('worm') ? 0.5 : 0) + (n('hedgehog') ? times : 0)),
    heal: 4 * n('herbs') + (kept ? 8 * n('soup') : 0) + (won === 0 ? 15 * n('slippers') : 0), leech: n('leech') * Math.min(40, 0.15 * (blow + slip)),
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
  const goOn = (b: ReturnType<typeof battleOf>) => ({ feather: Math.round(b.max.you / 5), candle: 75 });
  /** What stands under the results comes to the change of both lives. */
  const told = (say: (what: string) => void) => {
    const now = battleOf(f);
    const was = battleOf({ ...f, rounds: f.rounds.slice(0, -1) });
    const t = lastRound(now, boss, Math.min(run.life, now.max.you));
    const you = Math.max(0, was.you - t.toYou + t.mended);
    // The feather burns first.
    const burns = now.ashes ? 'feather' : now.burnt > was.burnt ? 'candle' : null;
    if (burns && !was.ashes ? you !== 0 || now.you !== goOn(now)[burns] || !t.deeds.some((d) => d.id === burns) : you !== now.you && !(now.burnt > was.burnt && you === 0 && now.you === 75)) say(`TOLD you: ${was.you} - ${t.toYou} + ${t.mended} is not ${now.you}`);
    if (now.burnt > howMany(run.kit, 'candle') || now.burnt > was.burnt + 1 || now.ashes > howMany(run.kit, 'feather')) say('CANDLE burns too often');
    const hit = Math.max(0, was.boss - t.toBoss);
    if (now.risen === was.risen && hit + t.healed !== now.boss) say(`TOLD boss: ${was.boss} - ${t.toBoss} + ${t.healed} is not ${now.boss}`);
    if (!f.rounds.at(-1)!.undone && t.fierce !== (was.risen || (boss.fierceFrom !== undefined && f.rounds.length >= boss.fierceFrom))) say('TOLD fierce');
  };
  for (let steps = 0; steps < 3000; steps++) {
    const b = battleOf(f);
    const say = (what: string) => wrong.push(`${boss.id} round ${f.rounds.length}: ${what} [${run.kit.join(' ')}]`);
    assert.ok(b.you >= 0 && b.you <= b.max.you && b.boss >= 0 && b.boss <= b.max.boss, 'life stays in its bounds');
    if (f.rounds.length > checked) {
      checked = f.rounds.length;
      // Rounds that have happened before this one.
      const past = f.rounds.slice(0, -1).filter((r) => !r.undone).length;
      const now = f.rounds.at(-1)!;
      const was = battleOf({ ...f, rounds: f.rounds.slice(0, -1) });
      const sleeps = sleeping(f);
      const bag = run.kit.filter((k) => k !== sleeps);
      const p = promised(bag, boss, now, { life: was.you, max: was.max.you, bossMax: was.max.boss, beads, caught, past, beaten: run.bosses, risen: was.risen });
      const blow = b.blows.at(-1)!;
      const about = `bid ${now.result.bids[YOU_ID]} won ${now.result.tricksWon[YOU_ID]}${now.result.handFrom ? ' chaos' : ''} ${now.result.wild ?? ''} deeds ${blow.deeds.map((d) => `${d.id}:${d.hit ?? ''}/${d.hurt ?? ''}/${d.heal ?? ''}/${d.times ?? ''}`).join(' ')}`;
      if (Math.abs(p.hit - blow.toBoss) > p.loose) say(`HIT ${blow.toBoss}, promised ${p.hit.toFixed(1)}; ${about}`);
      if (Math.abs(p.hurt - blow.toYou) > 0.51 + (bag.includes('coat') ? 0.5 : 0)) say(`HURT ${blow.toYou}, promised ${p.hurt.toFixed(1)}; ${about}`);
      const deedHeal = blow.deeds.reduce((sum, d) => sum + (d.heal ?? 0), 0);
      if (Math.abs(deedHeal - p.heal - p.leech) > (p.leech ? 1 + 0.15 * howMany(bag, 'leech') * p.loose : 0)) say(`HEAL ${deedHeal}, promised ${p.heal} + ${p.leech.toFixed(1)}; ${about}`);
      const life = Math.max(0, Math.min(was.max.you, was.you - blow.toYou + deedHeal));
      const up = b.ashes > was.ashes ? goOn(b).feather : b.burnt === was.burnt + 1 ? 75 : -1;
      if (life !== b.you && !(b.you === up && life === 0)) say(`LIFE ${b.you}, promised ${life}; ${about}`);
      // What stands under the results, one after the other, comes to the blow.
      const factor = (boss.fierceFrom && now.result.round >= boss.fierceFrom) || was.risen ? 1.5 : 1;
      const lines = (blow.deeds.reduce((sum, d) => Math.round((sum + (d.hit ?? 0)) * (d.times ?? 1)), (blow.base ?? 0) + (blow.mate ?? 0) + (blow.slip ?? 0)) + (blow.shamed ?? 0) - (blow.bounced ?? 0)) * factor;
      if (Math.abs(lines - blow.toBoss) > 1 + blow.deeds.reduce((n, d) => n * (d.times ?? 1), blow.deeds.some((d) => d.times) ? 1 : 0) * factor) say(`LINES ${lines}, hit ${blow.toBoss}; ${about}`);
      if (!sleeps || sleeps !== 'beads') beads = p.kept ? beads + 1 : p.near ? beads : 0;
      if (b.beads !== beads) say(`BEADS ${b.beads}, promised ${beads}`);
      if (!p.kept && !p.near && bag.includes('net') && !(past === 0 && bag.includes('umbrella'))) caught++;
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
        if (phase === 'bidding' && (new Set(all).size !== all.length || Object.values(hands).some((h) => h.length !== ROAD_HANDS[round - 1]! * cardsPerTrick(f.game.config)))) say(`${id}: the cards don't add up`);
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

const runWith = (seed: number, kit: Kit, bosses: number, dice: () => number, level: RoadLevel = DIFFICULTIES[seed % 4]!): Run =>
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
  const bagOf = (dice: () => number, level?: RoadLevel, size = 5 + Math.floor(dice() * 11)) => {
    const kit: KeepsakeId[] = [];
    while (kit.length < size) { const id = KEEPSAKE_IDS[Math.floor(dice() * KEEPSAKE_IDS.length)]!; if (howMany(kit, id) < mostOf(id, level)) kit.push(id); }
    return kit;
  };
  test('bags of 5 to 15, on every road and against every boss', () => {
    const wrong: string[] = [];
    const met = new Set<string>();
    // Every place on the four roads, and every boss there is, those who were the last to come three times (D-201).
    const places = DIFFICULTIES.flatMap((level) => Array.from({ length: ROADS[level].bosses }, (_, bosses) => ({ level, bosses })));
    for (let i = 0; i < places.length * Math.ceil(count(2) / 3); i++) {
      const dice = createRng(77 + i);
      const { level, bosses } = places[i % places.length]!;
      const run = runWith(i, bagOf(dice), bosses, dice, level);
      met.add(bossOf(run)!.id);
      wrong.push(...fightWith(run, dice).wrong);
    }
    for (const [i, id] of ([...ROAD_FOLK, 'demon', 'king', 'siren', 'demon', 'king', 'siren'] as const).entries()) for (let more = 0; more < count(2) / 2; more++) {
      const dice = createRng(7000 + 100 * i + more);
      const seed = Array.from({ length: 500 }, (_, s) => 500 * more + s).find((s) => roadOrder(s, 'challenge').includes(id))!;
      const run = runWith(seed, bagOf(dice), roadOrder(seed, 'challenge').indexOf(id), dice, 'challenge');
      met.add(bossOf(run)!.id);
      wrong.push(...fightWith(run, dice).wrong);
    }
    assert.deepEqual(wrong, []);
    assert.deepEqual([...met].sort(), [...ROAD_FOLK].sort());
  });
  test('far down the endless road, with more in the bag than anybody can carry elsewhere', () => {
    const wrong: string[] = [];
    let biggest = 0;
    for (let i = 0; i < count(2) * 8; i++) {
      const dice = createRng(900 + i);
      const bosses = 15 + 5 * i;
      const { fight, wrong: w } = fightWith(runWith(i, bagOf(dice, 'endless', bosses), bosses, dice, 'endless'), dice);
      wrong.push(...w);
      biggest = Math.max(biggest, ...battleOf(fight).blows.map((b) => b.toBoss));
    }
    assert.deepEqual(wrong, []);
    assert.ok(biggest > 10_000, `the biggest blow: ${biggest}`);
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
      ['throne', 'throne', 'purse', 'mirror', 'shadow'], ['star', 'star', 'hat', 'crown'], ['glass', 'net', 'coat', 'bridge'], ['glass', 'paper', 'paper', 'lid'], ['feather', 'candle', 'coin', 'hourglass'], ['drum', 'drum', 'beads', 'steady'],
      ['shadow', 'hedgehog', 'shell', 'pack', 'pack'], ['shadow', 'steady'], ['worm', 'worm', 'thumb'], ['leech', 'leech', 'jar', 'jar', 'hourglass'], ['boots', 'boots', 'boots', 'magpie'],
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
