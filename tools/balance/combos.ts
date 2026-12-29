// Keepsakes together (docs/ITEM-TESTS.md): what every pair does in thousands of made-up rounds, by the same functions as the
// game, and what looks odd about it. An answer here is a place to look at, not yet a fault: the rules are RULES.md §12.
//
//   node tools/balance/combos.ts sweep                         every keepsake alone and with every other one: what breaks a promise
//   node tools/balance/combos.ts never                         pairs that can never do something in the same round
//   node tools/balance/combos.ts show paper,shell [bid] [won]  one bag in one round, line by line (add: past=1 life=40 gain=30 boss=golem …)
//   node tools/balance/combos.ts fight coin,lid boss=witch life=30 level=hard   such a fight to play yourself, in the browser and in C#
//   node tools/balance/combos.ts wild [runs] [seed]            whole fights with bags picked by chance, every power used by chance
import { BOSSES, KEEPSAKE_IDS, LAP, ROADS, ROAD_BOSSES, YOU_ID, chooseBotMove, createRng, deckSuits, getPlayerView, howMany, inShort, keepsake, lifeWith, mostOf, roadBossId, roadRound, roadView, scoreForRound } from '@wizard/game-engine';
import type { KeepsakeId, RoadLevel } from '@wizard/game-engine';
import { NOTHING, battleOf, canUse, lastRound, bossOf, nextStep, openFight, pointsOf, startRun, withFight, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, RoadMove, Run } from '../../apps/web/src/road.ts';

type Moment = Parameters<typeof roadRound>[1];
type Outcome = ReturnType<typeof roadRound>;
const moment = (bid: number, won: number, more: Partial<Moment> = {}): Moment => ({
  bid, won, bossBid: 9, bossMissed: false, others: 0, small: 0, jesters: 0, sorcerers: 0, first: false, last: false, crown: false, even: false,
  yours: scoreForRound(bid, won), doubled: false, passed: false, gain: 0, loss: 0, stomp: 0, factor: 1, life: 150, max: 150, bossMax: 200, beads: 0, past: 1, missed: 0, beaten: 4, ...more,
});
/** Rounds of all kinds. */
function* moments(): Generator<Moment> {
  for (const [bid, won] of [[0, 0], [0, 2], [1, 1], [2, 2], [3, 3], [5, 5], [2, 1], [2, 3], [3, 0], [1, 4], [7, 0]] as const) for (const past of [0, 1]) for (const missed of [0, 1]) for (const life of [150, 40]) for (const gain of [0, 45]) for (const some of [0, 1]) {
    yield moment(bid, won, { past, missed, life, gain, beads: some * 2, ...(some ? { bossBid: bid, bossMissed: true, others: 2, small: Math.min(1, won), jesters: 1, sorcerers: 1, first: won > 0, last: won > 0, crown: won > 0, even: true, loss: 10, stomp: 6 } : {}) });
  }
}
const say = (m: Moment) => `bid ${m.bid}, won ${m.won}, ${m.past ? 'second' : 'first'} round, ${m.life} life, boss scores ${m.gain}${m.bossMissed ? ', everything else happens too' : ''}${m.missed ? ', one miss before' : ''}`;
/** The lines the player reads, added up again. */
function reads(o: Outcome, m: Moment): { hit: number; hurt: number } {
  let [hit, by] = [o.base, 1];
  for (const { id, hit: h = 0, times = 1 } of o.deeds) if (id !== 'worm') { hit += h; by *= times; }
  hit = Math.round(hit * by) + m.loss + o.deeds.filter((d) => d.id === 'worm').reduce((n, d) => n + d.hit!, 0);
  const near = o.near ? 0 : Math.max(0, -m.yours);
  return { hit, hurt: near + m.gain + m.stomp + o.deeds.reduce((n, d) => n + (d.hurt ?? 0), 0) };
}

function sweep(): void {
  const odd = new Map<string, { n: number; like: string }>();
  const note = (what: string, like: string) => { const o = odd.get(what); if (o) o.n++; else odd.set(what, { n: 1, like }); };
  const name = (k: KeepsakeId) => keepsake(k).name;
  const all = [...moments()];
  for (const a of KEEPSAKE_IDS) {
    for (const m of all) {
      const [none, one] = [roadRound([], m), roadRound([a], m)];
      if (one.hit < none.hit) note(`${name(a)} alone makes you hit less`, say(m));
      if (one.hurt > none.hurt + 1e-9 && a !== 'paper' && a !== 'glass') note(`${name(a)} alone makes it hurt more`, say(m));
    }
    for (const b of KEEPSAKE_IDS) {
      if (a === b && mostOf(a) < 2) continue;
      for (const m of all) {
        const [o, only] = [roadRound([a, b], m), roadRound([a], m)];
        const like = say(m);
        const pair = `${name(a)} + ${name(b)}`;
        if (![o.hit, o.hurt, o.heal].every((n) => Number.isFinite(n) && n >= 0)) note(`${pair}: a number that is none, or below zero`, like);
        if (o.hit < only.hit) note(`${pair}: the second one makes you hit less`, `${like}: ${only.hit} to ${o.hit}`);
        if (o.hurt > only.hurt + 1e-9 && b !== 'paper' && b !== 'glass') note(`${pair}: the second one makes it hurt more`, `${like}: ${only.hurt} to ${o.hurt}`);
        if (o.heal < only.heal) note(`${pair}: the second one makes you heal less`, `${like}: ${only.heal} to ${o.heal}`);
        const r = roadRound([b, a], m);
        if (r.hit !== o.hit || Math.abs(r.hurt - o.hurt) > 1e-9 || r.heal !== o.heal) note(`${pair}: it matters which one was found first`, like);
        const lines = reads(o, m);
        if (Math.abs(lines.hit - o.hit) > 0) note(`${pair}: the lines don't add up to the blow`, `${like}: lines ${lines.hit}, blow ${o.hit}`);
        if (Math.abs(lines.hurt - o.hurt) > 1) note(`${pair}: the lines don't add up to what hurts you`, `${like}: lines ${inShort(lines.hurt)}, hurt ${inShort(o.hurt)}`);
      }
    }
  }
  console.log(`${all.length} rounds with every keepsake alone and in ${KEEPSAKE_IDS.length ** 2} pairs. ${odd.size ? 'Odd:' : 'Nothing odd.'}`);
  for (const [what, { n, like }] of [...odd].sort((x, y) => y[1].n - x[1].n)) console.log(`- ${what} (${n} times), e.g. ${like}`);
}

function never(): void {
  const rounds = [...moments()];
  const works = KEEPSAKE_IDS.filter((k) => rounds.some((m) => roadRound([k], m).deeds.some((d) => d.id === k)));
  for (const [i, a] of works.entries()) for (const b of works.slice(i + 1)) {
    if (!rounds.some((m) => { const did = new Set(roadRound([a, b], m).deeds.map((d) => d.id)); return did.has(a) && did.has(b); })) console.log(`${keepsake(a).name} + ${keepsake(b).name}`);
  }
}

function show(kit: KeepsakeId[], args: string[]): void {
  const plain = args.filter((x) => !x.includes('='));
  const more = Object.fromEntries(args.filter((x) => x.includes('=')).map((x) => { const [k, v] = x.split('='); return [k!, v === 'yes' ? true : Number(v)]; }));
  const m = moment(Number(plain[0] ?? 2), Number(plain[1] ?? plain[0] ?? 2), more as Partial<Moment>);
  const o = roadRound(kit, m);
  console.log(`${kit.map((k) => keepsake(k).name).join(', ')}: ${say(m)}\nyour bid: ${o.base}`);
  for (const d of o.deeds) console.log(`  ${keepsake(d.id).name}: ${[d.hit && `+${d.hit}`, d.times && `×${inShort(d.times)}`, d.hurt && `${d.hurt > 0 ? 'hurts' : 'blocks'} ${Math.abs(d.hurt)}`, d.heal && `+${d.heal} life`, d.text].filter(Boolean).join(', ')}`);
  console.log(`the boss loses ${o.hit}, you lose ${inShort(o.hurt)}, you get ${o.heal} back`);
}

/** The save for one fight with this bag, and the same for the robot of the C# version. */
function fight(kit: KeepsakeId[], args: string[]): void {
  const { boss, ...q } = Object.fromEntries(args.map((x) => x.split('='))) as Record<string, string>;
  const level = (q.level ?? 'medium') as RoadLevel;
  // Where nothing is said, the place at which this boss turns up first.
  const places = q.bosses ? [Number(q.bosses)] : Array.from({ length: Math.min(ROADS[level].bosses, LAP) }, (_, i) => i).filter((i) => boss || i === 4);
  const seeds = Array.from({ length: 500 }, (_, i) => i + Number(q.seed ?? 1));
  const [bosses, seed] = places.flatMap((p) => seeds.filter((s) => !boss || roadBossId(s, level, p) === boss).slice(0, 1).map((s) => [p, s] as const))[0] ?? [];
  if (bosses === undefined || seed === undefined) throw new Error(`"${boss}" is never there. The bosses: ${[...BOSSES, ...ROAD_BOSSES].map((b) => b.id).join(', ')}. Not every road has all of them, and each has its places.`);
  const life = Math.min(Number(q.life ?? Infinity), lifeWith(kit, bosses));
  const run: Run = { ...startRun(NOTHING, Date.now(), seed, level), bosses, picked: bosses + 1, kit, life, beads: Number(q.beads ?? 0), burnt: Number(q.burnt ?? 0) };
  console.log(`${bossOf(run)!.name}, boss ${bosses + 1} on the road "${level}", seed ${seed}.\n\nBrowser: open the game, paste this into the console, then Solo > The Road (your own road there is gone after it):`);
  console.log(`localStorage.setItem('jg-road', ${JSON.stringify(JSON.stringify({ ...NOTHING, run }))}); location.reload();\n\nC#, a line for the robot (NATIVE.md):\nroad ${level[0]!.toUpperCase()}${level.slice(1)} ${bosses} ${life} ${kit.join(',')} ${seed}`);
}

/** One fight. Throws when something can't be. */
function wildFight(seed: number, tell = false): { steps: number; kit: KeepsakeId[] } {
  const dice = createRng(seed);
  const some = <T,>(list: readonly T[]): T => list[Math.floor(dice() * list.length)]!;
  const level = some(['easy', 'medium', 'hard', 'challenge', 'endless'] as const);
  const kit: KeepsakeId[] = [];
  for (let n = 2 + Math.floor(dice() * 12); n > 0; n--) { const k = some(KEEPSAKE_IDS); if (howMany(kit, k) < mostOf(k, level)) kit.push(k); }
  const bosses = Math.floor(dice() * (level === 'endless' ? 40 : level === 'easy' ? 6 : level === 'medium' ? 9 : level === 'hard' ? 12 : 15));
  const most = lifeWith(kit, bosses);
  const run: Run = { ...startRun(NOTHING, 1, seed, level), bosses, picked: bosses + 1, kit, life: Math.max(1, Math.round(most * dice())), beads: Math.floor(dice() * 4), burnt: Math.min(howMany(kit, 'candle'), Math.floor(dice() * 2)) };
  let f: Fight = openFight(run, 'You');
  if (tell) console.log(`${level}, boss ${bosses + 1} (${bossOf(run)!.name}), ${run.life} life: ${kit.join(' ')}`);
  const fine = (what: string, ok: boolean) => { if (!ok) throw new Error(what); };
  for (let steps = 0; steps < 2000; steps++) {
    const b = battleOf(f);
    fine('your life is out of bounds', b.you >= 0 && b.you <= b.max.you && Number.isInteger(b.you));
    fine('the boss\'s life is out of bounds', b.boss >= 0 && b.boss <= b.max.boss && Number.isInteger(b.boss));
    fine('points that are none', Object.values(pointsOf(f)).every((n) => Number.isFinite(n) && n >= 0));
    if (b.blows.length) {
      const { toBoss, toYou, mended, healed } = lastRound(b, bossOf(f.run)!, Math.min(run.life, b.max.you));
      fine('the last round is no number', [toBoss, toYou, mended, healed].every((n) => Number.isFinite(n) && n >= 0));
    }
    for (const p of f.game.players) fine('a card is there twice', new Set(f.game.hands[p.id]!.map((c) => c.id)).size === f.game.hands[p.id]!.length);
    const cards = f.game.players.flatMap((p) => f.game.hands[p.id]!.map((c) => c.id));
    fine('a card is in two hands', new Set(cards).size === cards.length);
    if (b.winner) {
      const after = withFight({ ...NOTHING, run }, f);
      if (after.run) fine('the next fight begins with a life that can\'t be', after.run.life > 0 && after.run.life <= lifeWith(after.run.kit, after.run.bosses));
      return { steps, kit };
    }
    const next = nextStep(f);
    if (next) { f = next; continue; }
    let move: RoadMove;
    const afterRound = b.lastChance || f.game.phase === 'roundOver';
    const powers = [...new Set(kit)].filter((k) => canUse(f, k));
    if (afterRound) move = b.can.length && dice() < 0.8 ? { type: some(b.can) } : { type: 'take' };
    else if (powers.length && dice() < 0.6) {
      const id = some(powers);
      const free = f.game.hands[YOU_ID]!.filter((c) => c.id !== 'crown');
      const suits = deckSuits(f.game.config.deck).filter((s) => s !== f.game.trump.suit);
      move = { type: 'power', id, ...(keepsake(id).needs === 'player' ? { target: some(f.game.players.filter((p) => p.id !== YOU_ID)).id } : keepsake(id).needs === 'card' ? { cardId: some(free)?.id ?? '' } : keepsake(id).needs === 'suit' ? { suit: some(suits) } : keepsake(id).needs ? { delta: dice() < 0.5 ? 1 : -1 } : {}) };
    } else {
      const view = roadView(getPlayerView(f.game, YOU_ID), f.game, kit, f.spied);
      move = chooseBotMove(view, some(['easy', 'medium'] as const), { rng: dice })!;
    }
    if (tell) console.log(JSON.stringify(move));
    const r = yourMove(f, move);
    // Some choices can't be done (the bid is at its end already): then the bot plays on.
    if (!r.ok) {
      if (move.type !== 'power' && move.type !== 'take') throw new Error(`${JSON.stringify(move)}: ${r.error.message}`);
      if (move.type === 'take') throw new Error('nothing can be done, and nothing goes on');
      const view = roadView(getPlayerView(f.game, YOU_ID), f.game, kit, f.spied);
      const again = yourMove(f, chooseBotMove(view, 'easy', { rng: dice })!);
      if (!again.ok) throw new Error(again.error.message);
      f = again.fight;
    } else f = r.fight;
  }
  throw new Error('it does not end');
}
function wild(runs: number, from: number): void {
  let bad = 0;
  const seen = new Set<string>();
  for (let seed = from; seed < from + runs; seed++) {
    try { const { kit } = wildFight(seed); for (const a of kit) for (const b of kit) if (a < b) seen.add(`${a} ${b}`); } catch (e) { if (bad++ < 20) console.log(`seed ${seed}: ${(e as Error).message}`); }
  }
  const pairs = (KEEPSAKE_IDS.length * (KEEPSAKE_IDS.length - 1)) / 2;
  console.log(`${runs} fights, ${bad} with something that can't be. ${seen.size} of ${pairs} pairs were in a bag together.`);
}

if (process.argv[1]?.endsWith('combos.ts')) {
  const [what = 'sweep', ...rest] = process.argv.slice(2);
  if (what === 'show') show(rest[0]!.split(',') as KeepsakeId[], rest.slice(1));
  else if (what === 'never') never();
  else if (what === 'fight') fight(rest[0]!.split(',') as KeepsakeId[], rest.slice(1));
  else if (what === 'wild') wild(Number(rest[0] ?? 1000), Number(rest[1] ?? 1));
  else if (what === 'one') wildFight(Number(rest[0]), true);
  else sweep();
}
