// Your own statistics (D-110): what is remembered of the games you played. Pure functions; the web app keeps the result
// on the player's device and shows it.
//
// A page can be reloaded, opened twice or come back days later, and always gets the whole history of its game again. So
// nothing is counted by event: `countGame` looks at the game as it stands and adds what isn't in the numbers yet. For
// that they remember the last games by their id, and how many rounds of each are counted.

import { MAX_ROUNDS } from './config.ts';
import type { GameConfig, PlayerId, RoundResult } from './types.ts';

export const OPPONENTS = ['bots', 'people', 'bosses'] as const;
export type Opponents = (typeof OPPONENTS)[number];

export type Tally = {
  games: number;
  wins: number;
  /** By bid (0, 1, 2 …): how often it came true, and how often it was made. */
  bids: [hits: number, made: number][];
  /** Points; null: none yet. */
  bestRound: number | null;
  bestGame: number | null;
};
export type Stats = Record<Opponents, Tally> & {
  /** Bids that came true one after the other: up to now, and the longest row. */
  row: number;
  longestRow: number;
  /** The last games, the newest at the end. `rounds`: so many are counted (or left out on purpose). `over`: so is its end. */
  counted: { id: string; rounds: number; over: boolean }[];
};

/** Room for this many games in `counted`. Only a game that can still be continued needs its place. */
const REMEMBERED = 100;

const noTally = (): Tally => ({ games: 0, wins: 0, bids: [], bestRound: null, bestGame: null });
export const noStats = (): Stats => ({ bots: noTally(), people: noTally(), bosses: noTally(), row: 0, longestRow: 0, counted: [] });

/** All numbers back to zero. The games stay known, so that one still open somewhere doesn't bring its old rounds back. */
export const fromZero = (s: Stats): Stats => ({ ...noStats(), counted: s.counted });

export type PlayedGame = {
  /** Different for every game, the same for this one after a reload. */
  id: string;
  against: Opponents;
  you: PlayerId;
  config: Pick<GameConfig, 'modifiers'>;
  history: readonly RoundResult[];
  /** Null until the game has ended. */
  won: boolean | null;
  /** Rounds in which a bot played for you while you were away. */
  botRounds?: readonly number[];
};

const more = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.max(a, b));

/**
 * The numbers with everything of this game that wasn't counted yet; the same object if there is nothing new.
 * Left out: games in teams or with chaos in every round (their points mean something else), rounds with chaos from the
 * Jester's wheel or a boss, and rounds a bot played for you. A game counts when it has ended and its last round was yours.
 */
export function countGame(stats: Stats, game: PlayedGame): Stats {
  const { history, you } = game;
  // The wheel and the bosses never bring chaos in round 1: if it is there, it is a rule of the whole game.
  if (!history.length || !(you in history[0]!.bids) || game.config.modifiers?.teams || history[0]!.chaos) return stats;
  const id = `${game.id}:${you}`; // two seats of one table can be played on one device
  const known = stats.counted.find((g) => g.id === id) ?? { id, rounds: 0, over: false };
  const fresh = history.slice(known.rounds);
  const ends = game.won !== null && !known.over;
  if (!fresh.length && !ends) return stats;

  const yours = (r: RoundResult) => !game.botRounds?.includes(r.round);
  const tally: Tally = { ...stats[game.against], bids: stats[game.against].bids.map(([hits, made]) => [hits, made]) };
  let { row, longestRow } = stats;
  for (const r of fresh) {
    if (r.chaos || !yours(r)) continue;
    const bid = r.bids[you]!;
    const hit = r.tricksWon[you] === bid;
    while (tally.bids.length <= bid) tally.bids.push([0, 0]);
    tally.bids[bid]![0] += hit ? 1 : 0;
    tally.bids[bid]![1] += 1;
    tally.bestRound = more(tally.bestRound, r.scoreDelta[you]!);
    row = hit ? row + 1 : 0;
    longestRow = Math.max(longestRow, row);
  }
  const last = history.at(-1)!;
  if (ends && yours(last)) {
    tally.games += 1;
    if (game.won) tally.wins += 1;
    tally.bestGame = more(tally.bestGame, last.totals[you]!);
  }
  const now = { id, rounds: Math.max(known.rounds, history.length), over: known.over || ends };
  return { ...stats, [game.against]: tally, row, longestRow, counted: [...stats.counted.filter((g) => g !== known), now].slice(-REMEMBERED) };
}

/** Several tallies as one. */
export function sumTallies(all: readonly Tally[]): Tally {
  return all.reduce((a, b) => ({
    games: a.games + b.games,
    wins: a.wins + b.wins,
    bids: Array.from({ length: Math.max(a.bids.length, b.bids.length) }, (_, i) => [(a.bids[i]?.[0] ?? 0) + (b.bids[i]?.[0] ?? 0), (a.bids[i]?.[1] ?? 0) + (b.bids[i]?.[1] ?? 0)]),
    bestRound: more(a.bestRound, b.bestRound),
    bestGame: more(a.bestGame, b.bestGame),
  }), noTally());
}

/** Reads what was saved. It may be damaged or from another version: what makes sense is kept, the rest starts at zero. */
export function readStats(saved: string | null): Stats {
  let raw: unknown;
  try { raw = JSON.parse(saved ?? 'null'); } catch { raw = null; }
  const field = (o: unknown, key: string | number): unknown => (o && typeof o === 'object' ? (o as Record<string | number, unknown>)[key] : undefined);
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const count = (v: unknown, most = Number.MAX_SAFE_INTEGER) => (Number.isSafeInteger(v) ? Math.min(most, Math.max(0, v as number)) : 0);
  const points = (v: unknown) => (Number.isSafeInteger(v) ? (v as number) : null);
  const tally = (t: unknown): Tally => {
    const games = count(field(t, 'games'));
    return {
      games,
      wins: count(field(t, 'wins'), games),
      bids: list(field(t, 'bids')).slice(0, MAX_ROUNDS + 1).map((b) => { const made = count(field(b, 1)); return [count(field(b, 0), made), made]; }),
      bestRound: points(field(t, 'bestRound')),
      bestGame: points(field(t, 'bestGame')),
    };
  };
  const row = count(field(raw, 'row'));
  return {
    bots: tally(field(raw, 'bots')),
    people: tally(field(raw, 'people')),
    bosses: tally(field(raw, 'bosses')),
    row,
    longestRow: Math.max(row, count(field(raw, 'longestRow'))),
    counted: list(field(raw, 'counted')).flatMap((g) => {
      const id = field(g, 'id');
      return typeof id === 'string' ? [{ id, rounds: count(field(g, 'rounds')), over: field(g, 'over') === true }] : [];
    }).slice(-REMEMBERED),
  };
}
