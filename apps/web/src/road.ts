// The Road (D-157): a run against all bosses with one life, and a keepsake after every win. Here is everything but the
// screens (roadpage.tsx), pure except for the last lines, so that a test can play it (test/road.test.ts). What the keepsakes
// do and how strong the bosses are is in the engine (road.ts there). The Road took the place of the boss run (D-134).
//
// As in the daily deal (D-109), what is saved is not the table but where it comes from: the run's seed, which gives the
// cards, the bots' dice, the coin and what you may choose from, and your moves in the fight that is on. Played again they
// lead to the same table, so a reload can neither change the cards nor undo anything.
import {
  KEEPSAKE_IDS, ROAD, YOU_ID, afterWin, applyAction, battleBot, battleDuel, battlePlayers, cardsPlayedThisRound, chooseBotMove, createRng, createRoadFight, currentPlayerId,
  getPlayerView, keepsake, lifeWith, nextRoadRound, powerFits, roadBattle, roadBoss, roadOffer, roadOrder, roundSeed, tossCoin, usePower,
} from '@wizard/game-engine';
import type { Boss, BossId, EngineError, GameState, KeepsakeId, PlayerId, PowerChoice, RoadBattle, RoadRound } from '@wizard/game-engine';
import { turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { storage } from './platform.ts';

/** How many bosses there are, the last one included. */
export const ROAD_LENGTH = roadOrder(0).length;

/** Bosses first, then the damage you did on the way. */
export type Score = { bosses: number; damage: number };
/** A move in a fight: one of the card game, something you carry, or "I leave it at that". */
export type RoadMove = ClientAction | ({ type: 'power'; id: KeepsakeId } & PowerChoice) | { type: 'coin' } | { type: 'hourglass' } | { type: 'take' };
export type Run = Score & {
  /** When it began: a later run has a higher number, always. */
  began: number;
  seed: number;
  /** What you carry, in the order you found it. */
  kit: readonly KeepsakeId[];
  /** How often you have chosen: once before every fight. */
  picked: number;
  /** As you come to the next fight, or came to the one that is on. */
  life: number;
  beads: number;
  burnt: boolean;
  /** The fight that is on: your moves, each with how many steps (yours, the bots', the dealer's) were made before it, and all steps. */
  moves: readonly { at: number; move: RoadMove }[];
  steps: number;
};
/** `last`: the run that ended last; what began before it is over too. */
export type Saved = { run: Run | null; best: Score | null; last: (Score & { began: number }) | null };

export const better = (a: Score, b: Score | null): boolean => !b || a.bosses > b.bosses || (a.bosses === b.bosses && a.damage > b.damage);

export function startRun(saved: Saved, now: number, seed: number): Run {
  return { began: Math.max(now, (saved.last?.began ?? 0) + 1), seed, bosses: 0, damage: 0, kit: [], picked: 0, life: lifeWith([]), beads: 0, burnt: false, moves: [], steps: 0 };
}
/** Has anything happened yet that would be lost? */
export const begun = (run: Run): boolean => run.picked > 0;
/** The score as it stands, with the fight that is on. */
const standing = (run: Run): Score => (run.steps ? scoreOf(openFight(run, '')) : { bosses: run.bosses, damage: run.damage });
/**
 * Enough of this run (D-159, the owner's wish): it ends as it stands and counts like one that was lost, and a new one begins.
 * One without a single hit leaves no trace.
 */
export function startOver(saved: Saved, now: number, seed: number): Saved {
  const { run } = saved;
  const score = run && standing(run);
  const ended: Saved = run && score && (score.bosses || score.damage) ? { run: null, last: { ...score, began: run.began }, best: better(score, saved.best) ? score : saved.best } : { ...saved, run: null };
  return { ...ended, run: startRun(ended, Math.max(now, (run?.began ?? 0) + 1), seed) };
}
/** Before every fight there is something to choose, before the first one too. */
export const choosing = (run: Run): boolean => run.picked <= run.bosses;
export const offerOf = (run: Run): KeepsakeId[] => roadOffer(run.seed, run.bosses, run.kit);
/** You take one of the three, or rest instead. */
export function choose(run: Run, what: KeepsakeId | 'rest'): Run {
  if (!choosing(run) || (what !== 'rest' && !offerOf(run).includes(what))) return run;
  const kit = what === 'rest' ? run.kit : [...run.kit, what];
  const more = what === 'rest' ? ROAD.rest : lifeWith(kit) - lifeWith(run.kit);
  return { ...run, kit, picked: run.picked + 1, life: Math.min(lifeWith(kit), run.life + more) };
}

const bossIdOf = (run: Run): BossId | undefined => roadOrder(run.seed)[run.bosses];
export function bossOf(run: Run): Boss | undefined {
  const id = bossIdOf(run);
  return id && roadBoss(id, run.bosses, run.kit);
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
  /** Whose cards the Spyglass shows. */
  readonly spied: PlayerId | null;
};
const seedOf = (run: Run) => roundSeed(run.seed, run.bosses);

function newFight(run: Run, yourName: string): Fight {
  const boss = bossOf(run)!;
  return { run: { ...run, moves: [], steps: 0 }, game: createRoadFight(boss, battlePlayers(boss, yourName), seedOf(run), run.kit), drawn: false, rounds: [], used: [], spied: null };
}
export function battleOf(f: Fight): RoadBattle {
  const { life, beads, burnt, bosses } = f.run;
  return roadBattle(bossOf(f.run)!, { life, beads, burnt, beaten: bosses }, f.run.kit, f.rounds, f.drawn ? (f.game.duel?.winner ?? null) : null);
}

/** The fight with this as its table now. */
export function step(f: Fight, game: GameState, more: Partial<Fight> = {}): Fight {
  // A round has just ended: what its keepsakes need to know is on the table now, and gone with the next deal.
  const rounds = !f.drawn && game.history.length > f.rounds.length ? [...f.rounds, { result: game.history.at(-1)!, tricks: game.completedTricks }] : f.rounds;
  return { ...f, game, rounds, run: { ...f.run, steps: f.run.steps + 1 }, ...more };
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
  return r && r.ok ? step(f, r.state) : null;
}

/** Can this keepsake be used right now? */
export function canUse(f: Fight, id: KeepsakeId): boolean {
  if (id === 'coin' || id === 'hourglass') return battleOf(f).can.includes(id);
  const spent = f.used.some((u) => u.id === id && (keepsake(id).per === 'fight' || u.round === f.game.round));
  return f.run.kit.includes(id) && !spent && !battleOf(f).winner && powerFits(f.game, id);
}

const no = (message: string): { ok: false; error: EngineError } => ({ ok: false, error: { code: 'INVALID_ACTION', message } });
export function yourMove(f: Fight, move: RoadMove): { ok: true; fight: Fight } | { ok: false; error: EngineError } {
  let next: Fight;
  if (move.type === 'power') {
    const { type: _, id, ...choice } = move;
    if (!canUse(f, id)) return no("That can't be used now.");
    const game = usePower(f.game, id, choice, f.run.kit);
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
    next = step(f, r.state);
  }
  return { ok: true, fight: { ...next, run: { ...next.run, moves: [...f.run.moves, { at: f.run.steps, move }] } } };
}

/** What is left of your life if the coin says nothing, if you keep what you got, and if it says double. */
export function atStake(f: Fight): { hurt: number; nothing: number; keep: number; double: number } {
  const last = f.rounds.at(-1)!;
  const [nothing, keep, double] = ([{ coin: 'nothing' }, {}, { coin: 'double' }] as const).map((way) => battleOf({ ...f, rounds: [...f.rounds.slice(0, -1), { ...last, ...way }] }).you) as [number, number, number];
  return { hurt: battleOf(f).blows.at(-1)!.toYou, nothing, keep, double };
}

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

/** The score with this fight in it. */
export function scoreOf(f: Fight): Score {
  const b = battleOf(f);
  // What the coin and the hourglass did to a round comes as a blow of its own; a round that never happened hurt nobody.
  const damage = b.blows.reduce((n, x) => n + x.toBoss, 0);
  return { bosses: f.run.bosses + (b.winner === 'you' ? 1 : 0), damage: f.run.damage + damage };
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
  if (b.winner === 'you' && score.bosses < ROAD_LENGTH) {
    return { ...saved, run: { ...f.run, ...score, life: afterWin(b, f.run.kit), beads: b.beads, burnt: b.burnt, moves: [], steps: 0 } };
  }
  return { run: null, last: { ...score, began: f.run.began }, best: better(score, saved.best) ? score : saved.best };
}

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const object = (v: unknown) => (typeof v === 'object' && v ? (v as Record<string, unknown>) : {});
function readScore(v: unknown): Score | null {
  const { bosses, damage } = object(v);
  return whole(bosses) && whole(damage) ? { bosses: Math.min(bosses, ROAD_LENGTH), damage } : null;
}
function readRun(v: unknown): Run | null {
  const r = object(v);
  const score = readScore(r);
  if (!score || score.bosses >= ROAD_LENGTH || !whole(r['began']) || !whole(r['seed'])) return null;
  const kit = (Array.isArray(r['kit']) ? r['kit'] : []).filter((k): k is KeepsakeId => (KEEPSAKE_IDS as readonly unknown[]).includes(k)).filter((k, i, all) => k === 'heart' || all.indexOf(k) === i);
  const list: unknown[] = Array.isArray(r['moves']) ? r['moves'] : [];
  const bad = list.findIndex((m) => !whole(object(m)['at']) || typeof object(object(m)['move'])['type'] !== 'string');
  const life = whole(r['life']) ? r['life'] : lifeWith(kit);
  return {
    ...score, began: r['began'], seed: r['seed'], kit, picked: whole(r['picked']) ? Math.min(r['picked'], score.bosses + 1) : score.bosses,
    life: Math.min(lifeWith(kit), Math.max(1, life)), beads: whole(r['beads']) ? r['beads'] : 0, burnt: r['burnt'] === true,
    moves: (bad < 0 ? list : list.slice(0, bad)) as Run['moves'], steps: whole(r['steps']) ? r['steps'] : 0,
  };
}
/** Reads what was saved, leaving out what is damaged. */
export function readRuns(raw: string | null): Saved {
  let all: Record<string, unknown> = {};
  try { all = object(JSON.parse(raw ?? '{}')); } catch { /* unreadable: start afresh */ }
  const last = readScore(all['last']);
  const lastBegan = object(all['last'])['began'];
  return { run: readRun(all['run']), best: readScore(all['best']), last: last && whole(lastBegan) ? { ...last, began: lastBegan } : null };
}

/** "3 bosses, 412 damage" */
export const scoreText = (s: Score): string => `${s.bosses} ${s.bosses === 1 ? 'boss' : 'bosses'}, ${s.damage} damage`;

const KEY = 'jg-road';
/** The boss run that was here before: its best counts for the achievements. */
const OLD_KEY = 'jg-bossrun';
export const loadRuns = (): Saved => readRuns(storage.get(KEY));
export const saveRuns = (s: Saved): void => storage.set(KEY, JSON.stringify(s));
/** The most bosses ever beaten in one run, also in the one that is on. */
export function mostInARun(s: Saved = loadRuns()): number {
  let old: unknown = 0;
  try { old = object(object(JSON.parse(storage.get(OLD_KEY) ?? '{}'))['best'])['bosses']; } catch { /* nothing to count */ }
  return Math.max(s.best?.bosses ?? 0, s.run?.bosses ?? 0, whole(old) ? Math.min(old, ROAD_LENGTH) : 0);
}
