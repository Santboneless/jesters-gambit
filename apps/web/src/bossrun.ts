// The boss run (D-134): the bosses of the story one after another, on Medium, with one life. Here is everything but the
// screens (bossrun.tsx), pure except for the last lines, so that a test can play it (test/bossrun.test.ts).
//
// As in the daily deal (D-109), what is saved is not the table but where it comes from: the run's seed, which gives the
// cards and the bots' dice of every battle, and your moves in the battle that is on. Played again they lead to the same
// table, so a reload can neither change the cards nor undo anything.
import { BOSSES, BOSS_ID, YOU_ID, applyAction, battleBot, battleDuel, battlePlayers, battleState, cardsPlayedThisRound, chooseBotMove, createBattle, createRng, currentPlayerId, getPlayerView, nextBattleRound, roundSeed } from '@wizard/game-engine';
import type { Battle, Boss, Difficulty, EngineError, GameState } from '@wizard/game-engine';
import { turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { storage } from './platform.ts';

/** One difficulty for everybody, so that runs can be compared. How far one comes: docs/BALANCE.md §6. */
export const RUN_LEVEL: Difficulty = 'medium';
/** The order of the story: it gets harder almost step by step. The secret one comes after the nine, as there. */
export const ROAD: readonly Boss[] = BOSSES;

/** Bosses first, then points. */
export type Score = { bosses: number; points: number };
export type Run = Score & {
  /** When it began: a later run has a higher number, always. */
  began: number;
  seed: number;
  /** The battle that is on: your moves, and how many were made in all (by you, the bots and the dealer). */
  moves: readonly ClientAction[];
  steps: number;
};
/** `last`: the run that ended last; what began before it is over too. */
export type Saved = { run: Run | null; best: Score | null; last: (Score & { began: number }) | null };

export const better = (a: Score, b: Score | null): boolean => !b || a.bosses > b.bosses || (a.bosses === b.bosses && a.points > b.points);

// ---- the battle -------------------------------------------------------------------------------
/** `dice`: the battle was a draw, and you and the boss roll for it (the card game may have a duel of its own: not that). */
export type Fight = { readonly run: Run; readonly game: GameState; readonly dice: boolean };

export const startRun = (saved: Saved, now: number, seed: number): Run =>
  ({ began: Math.max(now, (saved.last?.began ?? 0) + 1), seed, bosses: 0, points: 0, moves: [], steps: 0 });
export const bossOf = (run: Score): Boss | undefined => ROAD[run.bosses];
/** For the statistics and the achievements: the same battle after a reload. */
export const battleId = (run: Run): string => `run-${run.began}-${run.bosses}`;

function newFight(run: Run, yourName: string): Fight {
  const boss = bossOf(run)!;
  const seed = roundSeed(run.seed, run.bosses);
  const dealer = Math.floor(createRng(roundSeed(seed, 0))() * battlePlayers(boss, yourName).length);
  return { run: { ...run, moves: [], steps: 0 }, game: createBattle(boss, yourName, seed, dealer), dice: false };
}
export const battleOf = (f: Fight): Battle => battleState(bossOf(f.run)!, f.game.history, f.dice ? (f.game.duel?.winner ?? null) : null);

const step = (f: Fight, game: GameState, more: Partial<Fight> = {}): Fight => ({ ...f, game, run: { ...f.run, steps: f.run.steps + 1 }, ...more });
/** The next step if it isn't yours: a bot's move, the next deal, or the dice after a draw. Null when it is your turn or the battle is over. */
export function nextStep(f: Fight): Fight | null {
  const { game, run } = f;
  const boss = bossOf(run)!;
  const battle = battleOf(f);
  if (battle.winner) return null;
  if (battle.draw && !f.dice) return step(f, battleDuel(game), { dice: true });
  const id = currentPlayerId(game);
  if (id === YOU_ID) return null;
  if (!id) {
    const r = nextBattleRound(boss, game);
    return r.ok ? step(f, r.state) : null;
  }
  const { level, persona } = battleBot(boss, id);
  // Dice from the run and the place in the battle: it makes no difference how often a bot is asked.
  const rng = createRng([...`${run.bosses} ${turnKey(game, id)}`].reduce((h, c) => roundSeed(h, c.charCodeAt(0)), run.seed));
  const move = chooseBotMove(getPlayerView(game, id), level, { seen: cardsPlayedThisRound(game), persona, rng });
  const r = move && applyAction(game, { ...move, playerId: id });
  return r && r.ok ? step(f, r.state) : null;
}

export function yourMove(f: Fight, action: ClientAction): { ok: true; fight: Fight } | { ok: false; error: EngineError } {
  const r = applyAction(f.game, { ...action, playerId: YOU_ID });
  if (!r.ok) return r;
  const next = step(f, r.state);
  return { ok: true, fight: { ...next, run: { ...next.run, moves: [...f.run.moves, action] } } };
}

/** The battle as it was left. If something in it was damaged, it goes on from the last move that makes sense. */
export function openFight(run: Run, yourName: string): Fight {
  let f = newFight(run, yourName);
  while (f.run.moves.length < run.moves.length || f.run.steps < run.steps) {
    let next = nextStep(f);
    if (!next && !battleOf(f).winner && f.run.moves.length < run.moves.length) {
      const r = yourMove(f, run.moves[f.run.moves.length]!);
      if (r.ok) next = r.fight;
    }
    if (!next) break;
    f = next;
  }
  return f;
}

/** The score with this battle in it: for a win the life you have left, for a loss the life you took from the boss. */
export function scoreOf(f: Fight): Score {
  const b = battleOf(f);
  const { bosses, points } = f.run;
  return b.winner === 'you' ? { bosses: bosses + 1, points: points + b.you } : b.winner ? { bosses, points: points + b.max.boss - b.boss } : { bosses, points };
}

// ---- what is kept -----------------------------------------------------------------------------
/** Has this run got further than `run`, been lost or been followed by another one (in a second window)? */
export function wentOn(saved: Saved, run: Run): boolean {
  if ((saved.last?.began ?? -1) >= run.began) return true;
  const now = saved.run;
  if (!now || now.began < run.began) return false;
  return now.began > run.began || now.bosses > run.bosses || (now.bosses === run.bosses && now.moves.length > run.moves.length);
}

/** With this battle written down; a decided one moves the run on, or ends it. What has gone on elsewhere stays as it is. */
export function withFight(saved: Saved, f: Fight): Saved {
  if (wentOn(saved, f.run)) return saved;
  const { winner } = battleOf(f);
  if (!winner) return { ...saved, run: f.run };
  const score = scoreOf(f);
  if (winner === 'you' && score.bosses < ROAD.length) return { ...saved, run: { ...f.run, ...score, moves: [], steps: 0 } };
  return { run: null, last: { ...score, began: f.run.began }, best: better(score, saved.best) ? score : saved.best };
}

const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const object = (v: unknown) => (typeof v === 'object' && v ? (v as Record<string, unknown>) : {});
function readScore(v: unknown): Score | null {
  const { bosses, points } = object(v);
  return whole(bosses) && whole(points) ? { bosses: Math.min(bosses, ROAD.length), points } : null;
}
/** Reads what was saved, leaving out what is damaged. */
export function readRuns(raw: string | null): Saved {
  let all: Record<string, unknown> = {};
  try { all = object(JSON.parse(raw ?? '{}')); } catch { /* unreadable: start afresh */ }
  const run = object(all['run']);
  const score = readScore(run);
  const last = readScore(all['last']);
  const lastBegan = object(all['last'])['began'];
  const list: unknown[] = Array.isArray(run['moves']) ? run['moves'] : [];
  const bad = list.findIndex((m) => typeof object(m)['type'] !== 'string');
  return {
    run: score && score.bosses < ROAD.length && whole(run['began']) && whole(run['seed'])
      ? { ...score, began: run['began'], seed: run['seed'], moves: (bad < 0 ? list : list.slice(0, bad)) as ClientAction[], steps: whole(run['steps']) ? run['steps'] : 0 } : null,
    best: readScore(all['best']),
    last: last && whole(lastBegan) ? { ...last, began: lastBegan } : null,
  };
}

/** "3 bosses, 412 points" */
export const scoreText = (s: Score): string => `${s.bosses} ${s.bosses === 1 ? 'boss' : 'bosses'}, ${s.points} ${s.points === 1 ? 'point' : 'points'}`;

const KEY = 'jg-bossrun';
/** Where nothing can be saved (some private windows), a run lasts as long as the page. */
let unsaved: string | null = null;
export const loadRuns = (): Saved => readRuns(storage.get(KEY) ?? unsaved);
export const saveRuns = (s: Saved): void => storage.set(KEY, (unsaved = JSON.stringify(s)));
/** The most bosses ever beaten in one run, also in the one that is on. */
export const mostInARun = (s: Saved = loadRuns()): number => Math.max(s.best?.bosses ?? 0, s.run?.bosses ?? 0);
