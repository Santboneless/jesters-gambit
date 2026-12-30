// The Road (D-157, D-162): how far does one come on each of the four, and what is each keepsake worth? Bots play whole runs, by
// the same functions as the game (apps/web/src/road.ts). A bot that `knows` thinks about what it carries when it bids and plays;
// the others play as if they had nothing. One that is `wise` takes what is worth most (`TASTE`), the others pick by chance.
// The coin and the hourglass are used when they save the run (the hourglass also after a bad round), the Spyglass at once,
// Quick Fingers when the boss has made its bid, the Weathercock for the colour they hold most of, and the rest when a bot that
// counts finds them useful.
//
//   node tools/balance/road.ts far [runs] [level] [wise] [0.3-2-1.5]     how far on this road (or on all four): medium, one that knows, one that is wise too
//   OPEN=1 node tools/balance/road.ts far …                              the same with everything found that waits behind the four roads (D-177)
//   OPEN=1 node tools/balance/road.ts far [runs] endless wise            how far without an end (D-179)
//   node tools/balance/road.ts each [runs] [ids]      every keepsake alone, from the start of the medium road, against a run without any
//   node tools/balance/road.ts more [runs] [ids]      the same with as many of it as there can be
//   node tools/balance/road.ts pairs [runs]           some pairs that should go together
//   node tools/balance/road.ts bosses [runs]          who ends the most runs, for how often it is met
import { DIFFICULTIES, Imagined, KEEPSAKES, ROADS, ROAD_LEVELS, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, getPlayerView, howMany, keepsake, lifeWith, mostOf, roadRound, roadView, roundSeed, scoreForRound, tricksInRound } from '@wizard/game-engine';
import type { BossId, BotLevel, KeepsakeId, Persona, PlayerView, RoadLevel, Suit } from '@wizard/game-engine';
import { NOTHING, battleOf, bossOf, canUse, choose, choosing, lengthOf, nextStep, offerOf, openFight, sleeping, startRun, withFight, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, RoadMove, Run } from '../../apps/web/src/road.ts';

export type Player = { level: BotLevel; knows: boolean; wise?: boolean };
export type Plan = { player: Player; road?: RoadLevel; /** Carried from the start, and nothing found on the way. */ only?: KeepsakeId[]; /** Everything is found that waits behind the four roads. */ open?: boolean };
/** What a wise bot thinks they are worth: bosses more than without any (`each`, docs/BALANCE.md §9). The next one of a kind a little less. */
const TASTE: Partial<Record<KeepsakeId, number>> = {
  umbrella: 1.1, slippers: 1, coat: 1, purse: 0.8, beads: 0.9, basket: 0.8, hedgehog: 0.7, soup: 0.8, herbs: 0.7, salt: 0.6, cat: 0.6, bear: 0.6, plates: 0.6, magpie: 0.6, heart: 0.6, stone: 0.5, crown: 1.6, steady: 1.5, candle: 1.3, thumb: 1.2, bridge: 1.1, shell: 1.3, hourglass: 0.8, fingers: 0.6, vane: 0.6,
  drum: 0.8, acorn: 0.6, boots: 0.4, throne: 1.1, leech: 0.6, shadow: 0.9, star: 0.4, worm: 1.2, feather: 1.4, pack: 1.1, jar: 1, glass: 0.9, paper: 0.9,
};
export const taste = (run: Run, id: KeepsakeId) => (TASTE[id] ?? 0.4) * 0.9 ** howMany(run.kit, id);

/** What a bid and its tricks are worth with these keepsakes, more than by the points alone. */
function extra(f: Fight): NonNullable<Persona['extra']> {
  const b = battleOf(f);
  const bossBid = f.game.bids['boss'] ?? -1;
  const awake = f.run.kit.filter((k) => k !== sleeping(f));
  // Two against two your points count by halves, and what a keepsake adds is whole: twice as much in points.
  const part = bossOf(f.run)!.mate ? 1 / 2 : 1;
  return (bid, won) => {
    const yours = scoreForRound(bid, won) * part;
    const o = roadRound(awake, { bid, won, bossBid, bossMissed: false, others: 0, small: 0, jesters: 0, sorcerers: 0, first: false, last: false, crown: false, even: f.game.players.reduce((n, p) => n + (p.id === YOU_ID ? bid : (f.game.bids[p.id] ?? 0)), 0) === tricksInRound(f.game.config, f.game.round), yours, part, doubled: false, gain: 0, loss: 0, stomp: 0, factor: 1, life: b.you, max: b.max.you, bossMax: b.max.boss, beads: b.beads, past: f.rounds.length, missed: f.rounds.length, beaten: f.run.bosses });
    return (o.hit - o.hurt + o.heal - yours) / part;
  };
}

/** What a bid of one less, this bid and one more are worth on average (without a bid: around the best one). */
function worthOfBids(view: PlayerView, rng: () => number, bid?: number): number[] {
  const world = new Imagined(view, [], rng);
  const at = (b: number): number => {
    if (b < 0 || b > view.tricks) return -Infinity;
    const bids = view.players.map((p, s) => (s === world.me ? b : (p.bid ?? Math.round(view.tricks / view.players.length))));
    let sum = 0;
    for (let i = 0; i < 60; i++) {
      world.deal();
      sum += world.points(bids, world.play(world.playedBy(bids), null, []), null, [])[world.me]!;
    }
    return sum / 60;
  };
  const all = Array.from({ length: view.tricks + 1 }, (_, b) => (bid === undefined || Math.abs(b - bid) <= 1 ? at(b) : -Infinity));
  const mid = bid ?? all.indexOf(Math.max(...all));
  return [all[mid - 1] ?? -Infinity, all[mid]!, all[mid + 1] ?? -Infinity];
}

/** What such a player does now. (The robot in e2e/robot/ plays by it too.) */
export function move(f: Fight, p: Player): RoadMove {
  const { game } = f;
  const view = roadView(getPlayerView(game, YOU_ID), game, f.run.kit, f.spied);
  const cards = view.hand; // (not the face-down ones)
  const rng = createRng(roundSeed(f.run.seed + f.run.bosses, f.run.steps));
  if (game.phase === 'bidding') {
    if (canUse(f, 'spyglass')) return { type: 'power', id: 'spyglass', target: 'boss' };
    const weak = cards.filter((c) => c.kind === 'number' && c.suit !== game.trump.suit && c.id !== 'crown').sort((a, b) => (a.kind === 'number' && b.kind === 'number' ? a.rank - b.rank : 0));
    // The boss has said how many it wants, and now its best card is gone.
    if (weak.length && canUse(f, 'fingers') && (game.bids['boss'] ?? 0) > 0) return { type: 'power', id: 'fingers', cardId: weak[0]!.id };
    if (canUse(f, 'vane')) {
      const by = new Map<Suit, number>();
      for (const c of cards) if (c.kind === 'number') by.set(c.suit, (by.get(c.suit) ?? 0) + 100 + c.rank);
      const suit = [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (suit && suit !== game.trump.suit && by.get(suit)! > 220) return { type: 'power', id: 'vane', suit };
    }
    if (canUse(f, 'sand') && worthOfBids(view, rng)[1]! < 6) return { type: 'power', id: 'sand' };
    // Neither high nor low: that is the card one can't count on.
    const vague = weak.filter((c) => c.kind === 'number' && c.rank >= 6 && c.rank <= 11);
    if (vague.length && canUse(f, 'sleeve')) return { type: 'power', id: 'sleeve', cardId: vague[vague.length >> 1]!.id };
  }
  if (canUse(f, 'thoughts')) {
    const [less, now, more] = worthOfBids(view, rng, game.bids[YOU_ID]!);
    if (Math.max(less!, more!) > now! + 6) return { type: 'power', id: 'thoughts', delta: less! > more! ? -1 : 1 };
  }
  const persona: Persona = p.knows ? { sharp: 80, budget: 120, extra: extra(f) } : {};
  return chooseBotMove(view, p.level, { rng, seen: cardsPlayedThisRound(game), persona })!;
}

/** One run to its end. `clicks`: your moves. `look`: sees every fight after every step (achievements.ts). */
export function play(plan: Plan, seed: number, look?: (f: Fight) => void) {
  const dice = createRng(roundSeed(seed, 77));
  const road = plan.road ?? 'medium';
  let run: Run = { ...startRun(NOTHING, 1, seed, road), open: plan.open ? DIFFICULTIES : [] };
  if (plan.only) run = { ...run, kit: plan.only, picked: 99, life: lifeWith(plan.only) };
  let [clicks, rounds, fights] = [0, 0, 0];
  const met: BossId[] = [];
  /** Every fight: how many rounds, what one costs both sides on average, and the life of both. */
  const took: { rounds: number; lost: number; hit: number; max: number; boss: number }[] = [];
  for (;;) {
    if (choosing(run)) {
      const three = offerOf(run);
      clicks++;
      const best = three.reduce((a, b) => (taste(run, b) > taste(run, a) ? b : a));
      run = choose(run, run.life < lifeWith(run.kit, run.bosses) * 0.35 && dice() < 0.7 ? 'rest' : plan.player.wise ? best : three[Math.floor(dice() * three.length)]!);
    }
    let f = openFight(run, 'You');
    fights++;
    for (let n = 0; ; n++) {
      if (n > 3000) throw new Error(`run ${seed} does not end`);
      look?.(f);
      const b = battleOf(f);
      if (b.winner) break;
      const bad = b.blows.at(-1);
      const own: RoadMove | null = b.lastChance ? { type: b.can[0]! } : b.can.includes('hourglass') && !bad!.after && bad!.toYou - bad!.toBoss > 40 ? { type: 'hourglass' } : null;
      const next = own ? null : nextStep(f);
      if (next) { f = next; continue; }
      const mine = own ?? move(f, plan.player);
      clicks++;
      const r = yourMove(f, mine);
      if (!r.ok) throw new Error(`${JSON.stringify(mine)}: ${r.error.message}`);
      f = r.fight;
      if (f.run.steps > 0 && currentPlayerId(f.game) === undefined) throw new Error('nobody');
    }
    rounds += f.rounds.length;
    const s = withFight(NOTHING, f);
    met.push(bossOf(run)!.id);
    const end = battleOf(f);
    took.push({ rounds: f.rounds.length, lost: end.blows.reduce((n, b) => n + b.toYou, 0) / f.rounds.length, hit: end.blows.reduce((n, b) => n + b.toBoss, 0) / f.rounds.length, max: end.max.you, boss: end.max.boss });
    if (!s.run) return { bosses: s.last!.bosses, points: s.last!.points, damage: s.last!.damage, clicks, rounds: rounds / fights, all: s.last!.bosses === lengthOf(road), kit: f.run.kit, met, took };
    run = s.run;
  }
}

export function many(plan: Plan, runs: number, from = 1) {
  const all = Array.from({ length: runs }, (_, i) => play(plan, from + i));
  const avg = (f: (r: (typeof all)[number]) => number) => all.reduce((a, r) => a + f(r), 0) / runs;
  const whole = all.filter((r) => r.all);
  return { runs: all, bosses: avg((r) => r.bosses), all: whole.length / runs, points: avg((r) => r.points), clicks: avg((r) => r.clicks), whole: whole.reduce((a, r) => a + r.clicks, 0) / Math.max(1, whole.length), rounds: avg((r) => r.rounds) };
}

if (process.argv[1]?.endsWith('road.ts')) {
  const what = process.argv[2] ?? 'far';
  const runs = Number(process.argv[3] ?? 100);
  const line = (name: string, r: ReturnType<typeof many>, zero?: number) =>
    console.log(`| ${name} | ${r.bosses.toFixed(1)}${zero === undefined ? '' : ` (${r.bosses - zero >= 0 ? '+' : ''}${(r.bosses - zero).toFixed(1)})`} | ${Math.round(100 * r.all)} % | ${r.rounds.toFixed(1)} | ${Math.round(r.clicks)} | ${r.whole ? Math.round(r.whole) : '-'} | ${Math.round(r.points)} |`);
  const by: Record<string, Player> = {
    'medium': { level: 'medium', knows: false }, 'medium, knows': { level: 'medium', knows: true }, 'medium, knows and is wise': { level: 'medium', knows: true, wise: true }, 'hard': { level: 'hard', knows: false },
  };
  const top = () => console.log('| Who | Bosses | Whole road | Rounds a fight | Clicks | Clicks, whole road | Points |\n|---|---|---|---|---|---|---|');
  if (what === 'far') {
    // To try another strength of the first and of the last boss, and how hard that one hits.
    const [from, to, might] = (process.argv[6] ?? '').split('-').map(Number);
    if (from && to && might) Object.assign(ROADS[process.argv[4] as RoadLevel], { from, to, might });
    for (const road of process.argv[4] ? [process.argv[4] as RoadLevel] : ROAD_LEVELS.slice(0, 4)) {
      console.log(`\n${road}, ${lengthOf(road)} bosses`);
      top();
      for (const [name, player] of Object.entries(by)) {
        if (process.argv[5] && !name.endsWith(process.argv[5])) continue;
        const r = many({ player, road, open: !!process.env['OPEN'] }, runs);
        line(name, r);
        console.log(`  at least 1, 2, 3 …: ${Array.from({ length: Math.min(lengthOf(road), Math.max(...r.runs.map((x) => x.bosses)) + 1) }, (_, i) => `${Math.round((100 * r.runs.filter((x) => x.bosses > i).length) / runs)}`).join(' ')} %`);
      }
    }
  } else if (what === 'bosses') {
    const [met, fell] = [new Map<BossId, number>(), new Map<BossId, number>()];
    for (const road of DIFFICULTIES) {
      for (const r of many({ player: by['medium, knows']!, road }, runs).runs) {
        for (const b of r.met) met.set(b, (met.get(b) ?? 0) + 1);
        if (!r.all) fell.set(r.met.at(-1)!, (fell.get(r.met.at(-1)!) ?? 0) + 1);
      }
    }
    for (const [b, n] of met) console.log(`${b}: ends ${Math.round((100 * (fell.get(b) ?? 0)) / n)} % of the ${n} fights`);
  } else {
    top();
    const player = by['medium, knows']!;
    const zero = many({ player, only: [] }, runs);
    line('none', zero);
    const ids = process.argv[4] ? (process.argv[4].split(',') as KeepsakeId[]) : KEEPSAKES.map((k) => k.id);
    const sets: KeepsakeId[][] = what === 'pairs'
      ? [['hedgehog', 'soup'], ['beads', 'steady'], ['purse', 'slippers'], ['purse', 'mirror'], ['magpie', 'horn'], ['magpie', 'folk'], ['paper', 'net'], ['paper', 'coin'], ['heart', 'rat'], ['heart', 'bear'], ['beads', 'soup'], ['crown', 'horn'], ['crown', 'word'], ['snowball', 'beads'], ['bridge', 'coat'], ['shell', 'beads'], ['plates', 'net'], ['vane', 'horn']]
      : what === 'more' ? ids.filter((k) => mostOf(k) > 1).map((k) => Array.from({ length: mostOf(k) }, () => k)) : ids.map((k) => [k]);
    for (const only of sets) line([...new Set(only)].map((k) => `${keepsake(k).name}${howMany(only, k) > 1 ? ` × ${howMany(only, k)}` : ''}`).join(' + '), many({ player, only }, runs), zero.bosses);
  }
}
