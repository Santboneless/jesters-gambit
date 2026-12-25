// The Road (D-157): how far does one come, and what is each keepsake worth? Bots play whole runs, by the same functions as
// the game (apps/web/src/road.ts). A bot that `knows` thinks about what it carries when it bids and plays; the others play
// as if they had nothing. The coin and the hourglass are used when they save the run (the hourglass also after a bad round),
// the Spyglass at once, Quick Fingers when the boss has made its bid, and the rest when a bot that counts finds them useful.
//
//   node tools/balance/road.ts                 how far: easy, medium, hard, and a medium one that knows, with random choices
//   node tools/balance/road.ts each [runs]     every keepsake alone, from the start, against a run without any
//   node tools/balance/road.ts pairs [runs]    some pairs that should go together
import { Imagined, KEEPSAKES, YOU_ID, cardsPlayedThisRound, chooseBotMove, createRng, currentPlayerId, getPlayerView, keepsake, lifeWith, roadRound, roadView, roundSeed, scoreForRound } from '@wizard/game-engine';
import type { BotLevel, KeepsakeId, Persona, PlayerView } from '@wizard/game-engine';
import { ROAD_LENGTH, battleOf, canUse, choose, choosing, nextStep, offerOf, openFight, startRun, withFight, yourMove } from '../../apps/web/src/road.ts';
import type { Fight, RoadMove, Run, Saved } from '../../apps/web/src/road.ts';

export type Player = { level: BotLevel; knows: boolean };
type Plan = { player: Player; /** Carried from the start, and nothing found on the way. */ only?: KeepsakeId[] };
const NOTHING: Saved = { run: null, best: null, last: null };

/** What a bid and its tricks are worth with these keepsakes, more than by the points alone. */
function extra(f: Fight): NonNullable<Persona['extra']> {
  const b = battleOf(f);
  const bossBid = f.game.bids['boss'] ?? -1;
  return (bid, won) => {
    const yours = scoreForRound(bid, won);
    const o = roadRound(f.run.kit, { bid, won, bossBid, bossMissed: false, small: 0, jesters: 0, sorcerers: 0, last: false, crown: false, even: f.game.players.reduce((n, p) => n + (p.id === YOU_ID ? bid : (f.game.bids[p.id] ?? 0)), 0) === f.game.hands[YOU_ID]!.length + f.game.completedTricks.length, yours, doubled: false, gain: 0, loss: 0, life: b.you, max: b.max.you, beads: b.beads, missed: f.rounds.length, beaten: f.run.bosses });
    return o.hit - o.hurt + o.heal - yours;
  };
}

/** What a bid of one less, this bid and one more are worth on average (without a bid: around the best one). */
function worthOfBids(view: PlayerView, rng: () => number, bid?: number): number[] {
  const world = new Imagined(view, [], rng);
  const at = (b: number): number => {
    if (b < 0 || b > view.handSize) return -Infinity;
    const bids = view.players.map((p, s) => (s === world.me ? b : (p.bid ?? Math.round(view.handSize / view.players.length))));
    let sum = 0;
    for (let i = 0; i < 60; i++) {
      world.deal();
      sum += world.points(bids, world.play(world.playedBy(bids), null, []), null, [])[world.me]!;
    }
    return sum / 60;
  };
  const all = Array.from({ length: view.handSize + 1 }, (_, b) => (bid === undefined || Math.abs(b - bid) <= 1 ? at(b) : -Infinity));
  const mid = bid ?? all.indexOf(Math.max(...all));
  return [all[mid - 1] ?? -Infinity, all[mid]!, all[mid + 1] ?? -Infinity];
}

function move(f: Fight, p: Player): RoadMove {
  const { game } = f;
  const cards = game.hands[YOU_ID]!;
  const view = roadView(getPlayerView(game, YOU_ID), game, f.run.kit, f.spied);
  const rng = createRng(roundSeed(f.run.seed + f.run.bosses, f.run.steps));
  if (game.phase === 'bidding') {
    if (canUse(f, 'spyglass')) return { type: 'power', id: 'spyglass', target: 'boss' };
    const weak = cards.filter((c) => c.kind === 'number' && c.suit !== game.trump.suit && c.id !== 'crown').sort((a, b) => (a.kind === 'number' && b.kind === 'number' ? a.rank - b.rank : 0));
    // The boss has said how many it wants, and now its best card is gone.
    if (weak.length && canUse(f, 'fingers') && (game.bids['boss'] ?? 0) > 0) return { type: 'power', id: 'fingers', cardId: weak[0]!.id };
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

/** One run to its end. `clicks`: your moves. */
export function play(plan: Plan, seed: number) {
  const dice = createRng(roundSeed(seed, 77));
  let run: Run = startRun(NOTHING, 1, seed);
  if (plan.only) run = { ...run, kit: plan.only, picked: ROAD_LENGTH, life: lifeWith(plan.only) };
  let [clicks, rounds, fights] = [0, 0, 0];
  for (;;) {
    if (choosing(run)) {
      const three = offerOf(run);
      clicks++;
      run = choose(run, run.life < lifeWith(run.kit) * 0.35 && dice() < 0.7 ? 'rest' : three[Math.floor(dice() * three.length)]!);
    }
    let f = openFight(run, 'You');
    fights++;
    for (let n = 0; ; n++) {
      if (n > 3000) throw new Error(`run ${seed} does not end`);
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
    if (!s.run) return { bosses: s.last!.bosses, damage: s.last!.damage, clicks, rounds: rounds / fights, all: s.last!.bosses === ROAD_LENGTH, kit: f.run.kit };
    run = s.run;
  }
}

export function many(plan: Plan, runs: number, from = 1) {
  const all = Array.from({ length: runs }, (_, i) => play(plan, from + i));
  const avg = (f: (r: (typeof all)[number]) => number) => all.reduce((a, r) => a + f(r), 0) / runs;
  const whole = all.filter((r) => r.all);
  return { runs: all, bosses: avg((r) => r.bosses), all: whole.length / runs, clicks: avg((r) => r.clicks), whole: whole.reduce((a, r) => a + r.clicks, 0) / Math.max(1, whole.length), rounds: avg((r) => r.rounds) };
}

if (process.argv[1]?.endsWith('road.ts')) {
  const what = process.argv[2] ?? 'far';
  const runs = Number(process.argv[3] ?? 100);
  const line = (name: string, r: ReturnType<typeof many>, zero?: number) =>
    console.log(`| ${name} | ${r.bosses.toFixed(1)}${zero === undefined ? '' : ` (${r.bosses - zero >= 0 ? '+' : ''}${(r.bosses - zero).toFixed(1)})`} | ${Math.round(100 * r.all)} % | ${r.rounds.toFixed(1)} | ${Math.round(r.clicks)} | ${r.whole ? Math.round(r.whole) : '-'} |`);
  console.log('| Who | Bosses | Whole road | Rounds a fight | Clicks | Clicks, whole road |\n|---|---|---|---|---|---|');
  if (what === 'far') {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const r = many({ player: { level, knows: false } }, level === 'hard' ? Math.ceil(runs / 2) : runs);
      line(level, r);
      console.log(`  at least 1, 2, 3 …: ${Array.from({ length: ROAD_LENGTH }, (_, i) => `${Math.round((100 * r.runs.filter((x) => x.bosses > i).length) / r.runs.length)}`).join(' ')} %`);
    }
    line('medium, knows', many({ player: { level: 'medium', knows: true } }, runs));
    line('medium, no keepsakes', many({ player: { level: 'medium', knows: false }, only: [] }, runs));
  } else {
    const player: Player = { level: 'medium', knows: true };
    const zero = many({ player, only: [] }, runs);
    line('none', zero);
    const sets: KeepsakeId[][] = what === 'pairs'
      ? [['hedgehog', 'soup'], ['beads', 'steady'], ['purse', 'slippers'], ['purse', 'mirror'], ['magpie', 'horn'], ['magpie', 'folk'], ['paper', 'net'], ['paper', 'coin'], ['heart', 'rat'], ['beads', 'soup'], ['crown', 'horn'], ['crown', 'word'], ['snowball', 'beads']]
      : process.argv[4] ? process.argv[4].split(',').map((k) => [k as KeepsakeId]) : KEEPSAKES.map((k) => [k.id]);
    for (const only of sets) line(only.map((k) => keepsake(k).name).join(' + '), many({ player, only }, runs), zero.bosses);
  }
}
