// The Road (D-157): a run against all bosses with one life, and a keepsake after every win. Here is everything but the
// screens (roadpage.tsx), pure except for the last lines, so that a test can play it (test/road.test.ts). What the keepsakes
// do and how strong the bosses are is in the engine (road.ts there). The Road took the place of the boss run (D-134).
//
// As in the daily deal (D-109), what is saved is not the table but where it comes from: the run's seed, which gives the
// cards, the bots' dice, the coin and what you may choose from, and your moves in the fight that is on. Played again they
// lead to the same table, so a reload can neither change the cards nor undo anything.
import {
  DIFFICULTIES, HUGE, KEEPSAKE_IDS, ROAD, ROADS, ROAD_LEVELS, YOU_ID, afterWin, applyAction, asleep, battleBot, battleDuel, battlePlayers, cardsPlayedThisRound, chooseBotMove, createRng, createRoadFight, currentPlayerId, handsMoved,
  getPlayerView, howMany, isBossSide, keepsake, lifeWith, mostOf, nextRoadRound, powerFits, roadBattle, roadBoss, roadBossId, roadOffer, roadPoints, roundSeed, tossCoin, usePower,
} from '@wizard/game-engine';
import type { Boss, BossId, Deed, EngineError, GameState, KeepsakeId, PlayerId, Points, PowerChoice, RoadBattle, RoadLevel, RoadRound, RunSeen } from '@wizard/game-engine';
import { turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { asWritten, bag, withRest } from './newer.ts';
import { big } from './numbers.ts';
import { storage } from './platform.ts';

/** How many bosses there are on this road, the last one included. Without an end: `Infinity`. */
export const lengthOf = (level: RoadLevel): number => ROADS[level].bosses;

/** Bosses first, then the points (D-178), then the damage you did on the way. (Runs from before there were points have none.) */
export type Score = { bosses: number; points: number; damage: number };
/** A run that has ended. */
export type Ended = Score & { began: number; level: RoadLevel };
/** A move in a fight: one of the card game, something you carry, or "I leave it at that". */
export type RoadMove = ClientAction | ({ type: 'power'; id: KeepsakeId } & PowerChoice) | { type: 'coin' } | { type: 'hourglass' } | { type: 'take' };
export type Run = Score & {
  /** When it began: a later run has a higher number, always. */
  began: number;
  /** Which of the four roads (D-162), or the endless one. */
  level: RoadLevel;
  /** The roads walked to their end before this run began: what was found behind them can be on this one (D-177). */
  open: readonly RoadLevel[];
  seed: number;
  /** What you carry, in the order you found it. */
  kit: readonly KeepsakeId[];
  /** How often you have chosen: once before every fight. */
  picked: number;
  /** As you come to the next fight, or came to the one that is on. */
  life: number;
  beads: number;
  burnt: number;
  /** The fight that is on: your moves, each with how many steps (yours, the bots', the dealer's) were made before it, and all steps. */
  moves: readonly { at: number; move: RoadMove }[];
  steps: number;
};
/** `last`: the run that ended last; what began before it is over too. */
export type Saved = { run: Run | null; /** On each of the four roads. */ best: Partial<Record<RoadLevel, Score>>; last: Ended | null; /** The best runs on all roads together, the one with the most points first. */ top: readonly Ended[] };
export const NOTHING: Saved = { run: null, best: {}, last: null, top: [] };
/** So many of them are kept. */
export const TOP = 10;

export function better(a: Score, b: Score | null | undefined): boolean {
  if (!b) return true;
  return (a.bosses - b.bosses || a.points - b.points || a.damage - b.damage) > 0;
}

export function startRun(saved: Saved, now: number, seed: number, level: RoadLevel): Run {
  return { began: Math.max(now, (saved.last?.began ?? 0) + 1), level, open: walked(saved), seed, bosses: 0, points: 0, damage: 0, kit: [], picked: 0, life: lifeWith([]), beads: 0, burnt: 0, moves: [], steps: 0 };
}
/** A run is over with this score: it is the last one, and perhaps the best on its road. */
function ended(saved: Saved, { began, level }: Run, score: Score): Saved {
  const last: Ended = { ...score, began, level };
  const top = score.points ? [...saved.top, last].sort((a, b) => b.points - a.points || b.bosses - a.bosses).slice(0, TOP) : saved.top;
  return { run: null, last, top, best: better(score, saved.best[level]) ? { ...saved.best, [level]: score } : saved.best };
}
/** Has anything happened yet that would be lost? */
export const begun = (run: Run): boolean => run.picked > 0;
/** The score as it stands, with the fight that is on. */
const standing = (run: Run): Score => (run.steps ? scoreOf(openFight(run, '')) : { bosses: run.bosses, points: run.points, damage: run.damage });
/** Enough of this run: it ends as it stands and counts like one that was lost. One without a single hit leaves no trace. */
export function giveUp(saved: Saved): Saved {
  const { run } = saved;
  const score = run && standing(run);
  return run && score && (score.bosses || score.damage) ? ended(saved, run, score) : { ...saved, run: null };
}
/** The same, and a new one begins at once (D-159, the owner's wish), on the same road. */
export function startOver(saved: Saved, now: number, seed: number, level: RoadLevel): Saved {
  const over = giveUp(saved);
  return { ...over, run: startRun(over, Math.max(now, (saved.run?.began ?? 0) + 1), seed, level) };
}
/** Before every fight there is something to choose, before the first one too. */
export const choosing = (run: Run): boolean => run.picked <= run.bosses;
export const offerOf = (run: Run): KeepsakeId[] => roadOffer(run.seed, run.bosses, run.kit, run.level, run.open);
/** You take one of the three, or rest instead. */
export function choose(run: Run, what: KeepsakeId | 'rest'): Run {
  if (!choosing(run) || (what !== 'rest' && !offerOf(run).includes(what))) return run;
  const kit = what === 'rest' ? run.kit : [...run.kit, what];
  const more = what === 'rest' ? ROAD.rest : lifeWith(kit, run.bosses) - lifeWith(run.kit, run.bosses);
  return { ...run, kit, picked: run.picked + 1, life: Math.min(lifeWith(kit, run.bosses), run.life + more) };
}

const bossIdOf = (run: Run): BossId | undefined => roadBossId(run.seed, run.level, run.bosses);
export function bossOf(run: Run): Boss | undefined {
  const id = bossIdOf(run);
  return id && roadBoss(id, run.bosses, run.kit, run.level);
}
/** For the statistics and the achievements: the same fight after a reload. */
export const fightId = (run: Run): string => `road-${run.began}-${run.bosses}`;

// ---- the fight --------------------------------------------------------------------------------
export type Fight = {
  readonly run: Run;
  readonly game: GameState;
  /** The fight was a draw, and you and the boss toss the coin for it (the card game may have a tie of its own: not that). */
  readonly drawn: boolean;
  readonly rounds: readonly RoadRound[];
  /** What has been used in this fight, and in which round. */
  readonly used: readonly { id: KeepsakeId; round: number }[];
  /** Whose cards the Spyglass shows, in this round. */
  readonly spied: PlayerId | null;
};
const seedOf = (run: Run) => roundSeed(run.seed, run.bosses);

function newFight(run: Run, yourName: string): Fight {
  const boss = bossOf(run)!;
  return { run: { ...run, moves: [], steps: 0 }, game: createRoadFight(boss, battlePlayers(boss, yourName), seedOf(run), run.kit), drawn: false, rounds: [], used: [], spied: null };
}
export function battleOf(f: Fight): RoadBattle {
  const { life, beads, burnt, bosses } = f.run;
  return roadBattle(bossOf(f.run)!, { life, beads, burnt, beaten: bosses, seed: seedOf(f.run) }, f.run.kit, f.rounds, f.drawn ? (f.game.duel?.winner ?? null) : null);
}

/** The fight with this as its table now. */
export function step(f: Fight, game: GameState, more: Partial<Fight> = {}): Fight {
  // A round has just ended: what its keepsakes need to know is on the table now, and gone with the next deal.
  const rounds = !f.drawn && game.history.length > f.rounds.length ? [...f.rounds, { result: game.history.at(-1)!, tricks: game.completedTricks }] : f.rounds;
  // In a new round the Spyglass looks at nobody yet (D-176).
  return { ...f, game, rounds, ...(game.round !== f.game.round ? { spied: null } : {}), run: { ...f.run, steps: f.run.steps + 1 }, ...more };
}
/** The next step if it isn't yours: a bot's move, the next deal, or the coin after a draw. Null when it is your turn or the fight is over. */
export function nextStep(f: Fight): Fight | null {
  const { game, run } = f;
  const boss = bossOf(run)!;
  const battle = battleOf(f);
  if (battle.winner || battle.lastChance) return null;
  if (battle.draw && !f.drawn) return step(f, battleDuel(game), { drawn: true });
  const id = currentPlayerId(game);
  if (id === YOU_ID) return null;
  if (!id) {
    const r = nextRoadRound(boss, game, run.kit, battle.risen);
    return r.ok ? step(f, r.state) : null;
  }
  const { level, persona } = battleBot(boss, id);
  // Dice from the run and the place in the fight: it makes no difference how often a bot is asked.
  const rng = createRng([...`${run.bosses} ${turnKey(game, id)}`].reduce((h, c) => roundSeed(h, c.charCodeAt(0)), run.seed));
  const move = chooseBotMove(getPlayerView(game, id), level, { seen: cardsPlayedThisRound(game), persona, rng });
  const r = move && applyAction(game, { ...move, playerId: id });
  return r && r.ok ? step(f, handsMoved(r.state, run.kit)) : null;
}

/** Can this keepsake be used right now? */
export function canUse(f: Fight, id: KeepsakeId): boolean {
  if (id === 'coin' || id === 'hourglass') return battleOf(f).can.includes(id);
  return usesLeft(f, id) > 0 && !battleOf(f).winner && powerFits(f.game, id);
}
/** How often you can still use it in this round, or in this fight: once for every one you have. */
export const usesLeft = (f: Fight, id: KeepsakeId): number =>
  howMany(f.run.kit, id) - f.used.filter((u) => u.id === id && (keepsake(id).per === 'fight' || u.round === f.game.round)).length;
/** The keepsake that sleeps in this round, if the boss sings (`asleep`). */
export const sleeping = (f: Fight): KeepsakeId | null => asleep(bossOf(f.run)!, seedOf(f.run), f.game.round, f.run.kit);

const no = (message: string): { ok: false; error: EngineError } => ({ ok: false, error: { code: 'INVALID_ACTION', message } });
export function yourMove(f: Fight, move: RoadMove): { ok: true; fight: Fight } | { ok: false; error: EngineError } {
  let next: Fight;
  if (move.type === 'power') {
    const { type: _, id, ...choice } = move;
    if (!canUse(f, id)) return no("That can't be used now.");
    const game = usePower(f.game, id, choice, f.run.kit, f.used.filter((u) => u.id === id && u.round === f.game.round).length);
    if (!game) return no("That can't be done.");
    next = step(f, game, { used: [...f.used, { id, round: game.round }], ...(id === 'spyglass' ? { spied: choice.target! } : {}) });
  } else if (move.type === 'coin' || move.type === 'hourglass' || move.type === 'take') {
    const battle = battleOf(f);
    if (move.type === 'take' ? !battle.lastChance : !battle.can.includes(move.type)) return no("That can't be used now.");
    const last = f.rounds.at(-1)!;
    const now: RoadRound = { ...last, ...(move.type === 'coin' ? { coin: tossCoin(seedOf(f.run), last.result.round) } : move.type === 'hourglass' ? { undone: true } : { taken: true }) };
    next = step(f, f.game, { rounds: [...f.rounds.slice(0, -1), now], ...(move.type === 'hourglass' ? { used: [...f.used, { id: 'hourglass' as const, round: f.game.round }] } : {}) });
  } else {
    const r = applyAction(f.game, { ...move, playerId: YOU_ID });
    if (!r.ok) return r;
    next = step(f, handsMoved(r.state, f.run.kit));
  }
  return { ok: true, fight: { ...next, run: { ...next.run, moves: [...f.run.moves, { at: f.run.steps, move }] } } };
}

/** What is left of your life if the coin says nothing, if you keep what you got, and if it says double. */
export function atStake(f: Fight): { hurt: number; nothing: number; keep: number; double: number } {
  const last = f.rounds.at(-1)!;
  const [nothing, keep, double] = ([{ coin: 'nothing' }, {}, { coin: 'double' }] as const).map((way) => battleOf({ ...f, rounds: [...f.rounds.slice(0, -1), { ...last, ...way }] }).you) as [number, number, number];
  return { hurt: battleOf(f).blows.at(-1)!.toYou, nothing, keep, double };
}

/** What the last round did in the end, with what the coin made of it. `from`: your life when the fight began. */
export type Told = { toBoss: number; toYou: number; mended: number; healed: number; deeds: readonly Deed[]; /** Every blow counted one and a half times. */ fierce: boolean; own: readonly BossDid[] };
/** What the boss itself did to your blow, after your keepsakes: it missed its bid, some of it bounced off, or it was in a fury. */
export type BossDid = { what: 'slip' | 'armour' | 'fury'; hit?: number; times?: number };
export function lastRound(battle: RoadBattle, boss: Boss, from: number): Told {
  const { blows, max } = battle;
  const { round } = blows.at(-1)!;
  const now = blows.filter((b) => b.round === round);
  const first = now[0]!;
  const before = blows.filter((b) => b.round < round);
  const risen = before.some((b) => b.rose && !before.some((x) => x.round === b.round && x.after === 'undone'));
  const after = now.at(-1)!.after;
  const deeds = now.flatMap((b) => b.deeds).filter((d) => d.id !== 'coin' && d.id !== 'hourglass');
  if (after === 'undone') return { toBoss: 0, toYou: 0, mended: 0, healed: 0, deeds: [], fierce: false, own: [] };
  const toYou = after === 'nothing' ? 0 : now.reduce((n, b) => n + b.toYou, 0);
  // Life that finds no room is none; how much room there is depends on what the coin said.
  const room = max.you - (before.at(-1)?.you ?? from) + toYou;
  const mended = Math.min(deeds.reduce((n, d) => n + (d.heal ?? 0), 0), room);
  let left = mended;
  const real = deeds.map((d): Deed => {
    if (!d.heal) return d;
    const { heal, ...rest } = d;
    const some = Math.min(heal, left);
    left -= some;
    return some ? { ...rest, heal: some } : { ...rest, text: 'your life is full' };
  });
  const fierce = risen || (boss.fierceFrom !== undefined && round >= boss.fierceFrom);
  const own: BossDid[] = [
    ...(first.slip ? [{ what: 'slip', hit: Math.round(first.slip) } as const] : []),
    ...(first.bounced ? [{ what: 'armour', hit: -first.bounced } as const] : []),
    ...(fierce && first.toBoss ? [{ what: 'fury', times: 1.5 } as const] : []),
  ];
  return {
    toBoss: first.toBoss, toYou, mended, own,
    // Without a wound there is nothing to drain.
    healed: after === 'nothing' ? 0 : now.reduce((n, b) => n + b.healed, 0), deeds: real, fierce,
  };
}
/**
 * What the boss's side scored in the last round, and what your life feels of it, wherever that isn't the same: far down the
 * road it counts for more, and of three heads each counts a third. As it is before your keepsakes and any fire.
 */
export function biteOf(f: Fight): { points: number; counts: number; heads: number; further: boolean } | null {
  const last = f.rounds.at(-1);
  if (!last) return null;
  const sides = Object.entries(last.result.scoreDelta).filter(([id]) => isBossSide(id)).map(([, d]) => d);
  const might = bossOf(f.run)!.might ?? 1;
  const points = sides.reduce((n, d) => n + Math.max(0, d), 0);
  if (!points || (might === 1 && sides.length === 1)) return null;
  return { points, counts: Math.round((points / sides.length) * might), heads: sides.length, further: might > 1 };
}
/** How many candles are still to burn, if your life runs out. */
export const candlesLeft = (f: Fight): number => howMany(f.run.kit, 'candle') - battleOf(f).burnt;
/** What burns, and lets you go on, if your life runs out now. */
export const rescue = (f: Fight): 'feather' | 'candle' | null => (howMany(f.run.kit, 'feather') > battleOf(f).ashes ? 'feather' : candlesLeft(f) > 0 ? 'candle' : null);

/** The fight as it was left. If something in it was damaged, it goes on from the last move that makes sense. */
export function openFight(run: Run, yourName: string): Fight {
  let f = newFight(run, yourName);
  while (f.run.moves.length < run.moves.length || f.run.steps < run.steps) {
    const mine = run.moves[f.run.moves.length];
    if (mine && mine.at <= f.run.steps) {
      const r = yourMove(f, mine.move);
      if (!r.ok) break;
      f = r.fight;
      continue;
    }
    const next = nextStep(f);
    if (!next) break;
    f = next;
  }
  return f;
}

/** What this fight has brought so far. */
export const pointsOf = (f: Fight): Points => roadPoints(f.run.level, f.run.bosses, battleOf(f), f.rounds);
/** The score with this fight in it. */
export function scoreOf(f: Fight): Score {
  const b = battleOf(f);
  // What the coin and the hourglass did to a round comes as a blow of its own; a round that never happened hurt nobody.
  const undone = new Set(b.blows.filter((x) => x.after === 'undone').map((x) => x.round));
  const damage = b.blows.reduce((n, x) => n + (undone.has(x.round) ? 0 : x.toBoss), 0);
  return { bosses: f.run.bosses + (b.winner === 'you' ? 1 : 0), points: f.run.points + pointsOf(f).all, damage: Math.min(HUGE, f.run.damage + damage) };
}

/** What the achievements want to know of the run (D-196). Before every fight you chose a keepsake or a rest. */
export function runSeen(f: Fight, battle: RoadBattle = battleOf(f)): RunSeen {
  const { level, kit, picked } = f.run;
  const score = scoreOf(f);
  return { beaten: score.bosses, life: battle.you, road: level, points: score.points, kit, rests: picked - kit.length };
}

// ---- what is kept -----------------------------------------------------------------------------
/** Has this run got further than `run`, been lost or been followed by another one (in a second window)? */
export function wentOn(saved: Saved, run: Run): boolean {
  if ((saved.last?.began ?? -1) >= run.began) return true;
  const now = saved.run;
  if (!now || now.began < run.began) return false;
  if (now.began > run.began) return true;
  const far = (r: Run) => [r.bosses, r.picked, r.moves.length];
  const [a, b] = [far(now), far(run)];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i]! > b[i]!;
}

/** With this fight written down; a decided one moves the run on, or ends it. What has gone on elsewhere stays as it is. */
export function withFight(saved: Saved, f: Fight): Saved {
  if (wentOn(saved, f.run)) return saved;
  const b = battleOf(f);
  if (!b.winner) return { ...saved, run: f.run };
  const score = scoreOf(f);
  if (b.winner === 'you' && score.bosses < lengthOf(f.run.level)) {
    return { ...saved, run: { ...f.run, ...score, life: afterWin(b, f.run.kit, score.bosses), beads: b.beads, burnt: b.burnt, moves: [], steps: 0 } };
  }
  return ended(saved, f.run, score);
}

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** No clock goes further (the last day of `Date`), and after it there has to be room for the next run. */
const isBegan = (v: unknown): v is number => whole(v) && v <= 8.64e15;
const object = (v: unknown) => (typeof v === 'object' && v ? (v as Record<string, unknown>) : {});
/** Before there were four roads there was one, with ten bosses: that counts as today's medium. */
const readLevel = (v: unknown): RoadLevel => ROAD_LEVELS.find((d) => d === v) ?? 'medium';
function readScore(v: unknown, level: RoadLevel): Score | null {
  const { bosses, points, damage } = object(v);
  return whole(bosses) && whole(damage) ? { bosses: Math.min(bosses, lengthOf(level)), points: whole(points) ? points : 0, damage } : null;
}
function readEnded(v: unknown): Ended | null {
  const { began, level } = object(v);
  const score = readScore(v, readLevel(level));
  return score && isBegan(began) ? { ...score, began, level: readLevel(level) } : null;
}
/** A run on a road that only a newer version knows. */
const isNewer = (v: unknown): boolean => { const { level } = bag(v); return typeof level === 'string' && !(ROAD_LEVELS as readonly string[]).includes(level); };
function readRun(v: unknown): Run | null {
  if (isNewer(v)) return null;
  const r = object(v);
  const old = r['level'] === undefined;
  const level = readLevel(r['level']);
  const score = readScore(r, level);
  if (!score || !isBegan(r['began']) || !whole(r['seed'])) return null;
  // Nine of the ten were beaten: only the last one was left, and so it is here.
  if (score.bosses >= lengthOf(level)) { if (!old) return null; score.bosses = lengthOf(level) - 1; }
  const kit = (Array.isArray(r['kit']) ? r['kit'] : []).filter((k): k is KeepsakeId => (KEEPSAKE_IDS as readonly unknown[]).includes(k)).filter((k, i, all) => howMany(all.slice(0, i), k) < mostOf(k, level));
  // On the old road somebody else stood here: the fight that was on begins again, with everything you brought.
  const list: unknown[] = Array.isArray(r['moves']) && !old ? r['moves'] : [];
  const bad = list.findIndex((m) => !whole(object(m)['at']) || typeof object(object(m)['move'])['type'] !== 'string');
  const most = lifeWith(kit, score.bosses);
  const life = whole(r['life']) ? r['life'] : most;
  return {
    ...score, began: r['began'], level, open: DIFFICULTIES.filter((d) => Array.isArray(r['open']) && r['open'].includes(d)), seed: r['seed'], kit, picked: whole(r['picked']) ? Math.min(r['picked'], score.bosses + 1) : score.bosses,
    life: Math.min(most, Math.max(1, life)), beads: whole(r['beads']) ? r['beads'] : 0, burnt: Math.min(howMany(kit, 'candle'), whole(r['burnt']) ? r['burnt'] : r['burnt'] === true ? 1 : 0),
    moves: (bad < 0 ? list : list.slice(0, bad)) as Run['moves'], steps: whole(r['steps']) && !old ? r['steps'] : 0,
  };
}
/** Reads what was saved, leaving out what is damaged. */
export function readRuns(raw: string | null): Saved {
  let all: Record<string, unknown> = {};
  try { all = object(JSON.parse(raw ?? '{}')); } catch { /* unreadable: start afresh */ }
  const best: Saved['best'] = {};
  for (const d of ROAD_LEVELS) {
    // The best of the old road stood here by itself.
    const score = readScore(object(all['best'])[d], d) ?? (d === 'medium' ? readScore(all['best'], d) : null);
    if (score) best[d] = score;
  }
  return { run: readRun(all['run']) ?? readRun(all['waiting']), best, last: readEnded(all['last']), top: (Array.isArray(all['top']) ? all['top'] : []).filter((t) => !isNewer(t)).flatMap((t) => readEnded(t) ?? []).sort((a, b) => b.points - a.points || b.bosses - a.bosses).slice(0, TOP) };
}

/** "3 of 9", and on the endless road only how many. */
export const bossesText = (bosses: number, level: RoadLevel): string => (level === 'endless' ? `${bosses} ${bosses === 1 ? 'boss' : 'bosses'}` : `${bosses} of ${lengthOf(level)} bosses`);
/** "3 of 9 bosses, 1,412 points" */
export const scoreText = (s: Score, level: RoadLevel): string => `${bossesText(s.bosses, level)}, ${s.points || !s.damage ? `${big(s.points)} points` : `${big(s.damage)} damage`}`;

const KEY = 'jg-road';
/** The boss run that was here before: its best counts for the achievements. */
const OLD_KEY = 'jg-bossrun';
export const loadRuns = (): Saved => readRuns(storage.get(KEY));
/** With what a newer version knows (newer.ts). A run that only it can go on with waits until there is no other. */
export function saveRuns(s: Saved): void {
  const { waiting: before, ...there } = asWritten(KEY);
  const waiting = [there['run'], before].find(isNewer);
  // The best of the one old road stood where the four are now.
  const { bosses: _, damage: __, ...best } = bag(there['best']);
  storage.set(KEY, JSON.stringify({ ...withRest(there, s), best: withRest(best, s.best), ...(waiting ? { waiting } : {}) }));
}
/** The most bosses ever beaten in one run, also in the one that is on. */
export function mostInARun(s: Saved = loadRuns()): number {
  let old: unknown = 0;
  try { old = object(object(JSON.parse(storage.get(OLD_KEY) ?? '{}'))['best'])['bosses']; } catch { /* nothing to count */ }
  return Math.max(...Object.values(s.best).map((b) => b.bosses), s.run?.bosses ?? 0, whole(old) ? Math.min(old, lengthOf('medium')) : 0);
}
/** The roads that were walked to the end. */
export const walked = (s: Saved = loadRuns()): RoadLevel[] => DIFFICULTIES.filter((d) => s.best[d]?.bosses === lengthOf(d));
/** Behind the end of all four begins the endless one (D-179). */
export const endlessOpen = (s: Saved): boolean => walked(s).length === DIFFICULTIES.length;
/** What a run on this road has opened: it was the first to reach the end. `before`: as it was saved before that. */
export const opened = (before: readonly RoadLevel[], s: Saved): RoadLevel | null => walked(s).find((d) => !before.includes(d)) ?? null;

// ---- which road next ---------------------------------------------------------------------------
const LEVEL_KEY = 'jg-road-level';
export const saveLevel = (level: RoadLevel): void => storage.set(LEVEL_KEY, level);
/** The road that is already ticked: the one you chose last, or the next one if you have just walked it to the end. The first time the shortest. */
export function suggested(s: Saved, chosen: string | null = storage.get(LEVEL_KEY)): RoadLevel {
  const { last } = s;
  const roads = ROAD_LEVELS.filter((d) => d !== 'endless' || endlessOpen(s));
  if (last && last.bosses === lengthOf(last.level)) return roads[roads.indexOf(last.level) + 1] ?? last.level;
  return roads.find((d) => d === chosen) ?? last?.level ?? roads.findLast((d) => s.best[d]) ?? 'easy';
}
