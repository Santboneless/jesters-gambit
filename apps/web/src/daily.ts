// The daily deal (D-109): the same cards against the same bots for everybody on the same date. Everything here is pure, so
// that a test can play it (test/daily.test.ts); the screen is daily.tsx.
//
// A game is its date and your moves, nothing else. Cards, seats and the bots' dice all come from the date, and what is
// saved is the list of your moves: played again from the start, they lead to exactly the same table. The dice of a bot's
// move come from the date and the place in the game, never from a stream that runs on, so it makes no difference how long
// anybody thinks, how often a bot is asked, or whether the page was loaded again in between.
import { applyAction, cardsPlayedThisRound, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, getPlayerView, roundSeed, shuffle } from '@wizard/game-engine';
import type { BotLevel, EngineError, GameState } from '@wizard/game-engine';
import { turnKey } from '@wizard/shared-types';
import type { ClassicClientAction as ClientAction } from '@wizard/shared-types';
import { BOT_NAMES } from './botnames.ts';

export const YOU = 'you';
export const DAILY_LEVEL: BotLevel = 'medium';
const PLAYERS = 4;
/**
 * The rounds of a day (D-122): four, with different numbers of cards and 19 to 21 cards in all, so that no day takes longer
 * or tells more about the players than another. The biggest round comes last, which keeps the game open for longest; the
 * others come in any order. That makes 30 mixes.
 */
const SIZES = [[3, 4, 5, 7], [3, 4, 5, 8], [3, 4, 6, 7], [3, 4, 6, 8], [3, 5, 6, 7]] as const;
const ORDERS = [[1, 0, 2], [0, 2, 1], [2, 0, 1], [1, 2, 0], [0, 1, 2], [2, 1, 0]] as const;
const MIXES = SIZES.flatMap((s) => ORDERS.map((order): readonly number[] => [...order.map((i) => s[i]), s[3]]));

/** One of your moves, as it is saved: a bid or a number for the die, or the id of a card. */
type Move = number | string;
/** `steps`: how many moves were made in all, by you, the bots and the dealer. It says where between two of yours the game stood. */
export type Daily = { readonly date: string; readonly game: GameState; readonly moves: readonly Move[]; readonly steps: number };
export type DailyResult = { points: number; hits: number; rounds: number };
/** What is kept of a day. With a `result` it has counted, and nothing changes that any more. */
export type SavedDay = { moves: readonly Move[]; steps: number; result?: DailyResult };
export type SavedDays = Record<string, SavedDay>;

// ---- days -------------------------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The player's own date, e.g. "2026-12-24": everybody's day begins at their own midnight. */
export function localDay(d: Date): string {
  return [String(d.getFullYear()).padStart(4, '0'), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function dayBefore(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return localDay(new Date(y, m - 1, d - 1, 12));
}

/** "24 Dec" */
export function dayLabel(day: string): string {
  return `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
}

// ---- the game ---------------------------------------------------------------------------------
/** A number from a text (FNV-1a, then the engine's own mixing), the same in every browser. */
function seedFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return roundSeed(h >>> 0, 0);
}

/** How many cards the rounds of this day have, e.g. [5, 3, 6, 8]. Every mix comes once in 30 days. */
export const roundsOf = (date: string): readonly number[] => MIXES.at(((Date.parse(date) / 86_400_000) * 11) % MIXES.length)!;
/** "5, 3, 6 and 8 cards" */
export const roundsText = (date: string): string => roundsOf(date).join(', ').replace(/, (\d+)$/, ' and $1 cards');

export function newDaily(date: string, yourName: string): Daily {
  const seed = seedFrom(`daily ${date}`);
  // Who sits where and who deals first, from dice of their own.
  const rng = createRng(seedFrom(`daily table ${date}`));
  const players = shuffle(BOT_NAMES, rng).slice(0, PLAYERS - 1).map((name, i) => ({ id: `bot${i + 1}`, name }));
  players.splice(Math.floor(rng() * PLAYERS), 0, { id: YOU, name: yourName });
  const config = createConfig({ playerCount: PLAYERS, hands: roundsOf(date), firstDealer: Math.floor(rng() * PLAYERS) });
  return { date, game: createGame({ players, config, seed }), moves: [], steps: 0 };
}

/** The game's next step if it isn't yours: a bot's move, or the next deal. Null when it is your turn or the game is over. */
export function nextStep(d: Daily): Daily | null {
  const { game } = d;
  const id = currentPlayerId(game);
  if (id === YOU || game.phase === 'gameOver') return null;
  const move = id && chooseBotMove(getPlayerView(game, id), DAILY_LEVEL, {
    seen: cardsPlayedThisRound(game),
    rng: createRng(seedFrom(`daily dice ${d.date} ${turnKey(game, id)}`)),
  });
  const r = applyAction(game, id && move ? { ...move, playerId: id } : { type: 'startNextRound' });
  return r.ok ? { ...d, game: r.state, steps: d.steps + 1 } : null;
}

export function yourMove(d: Daily, action: ClientAction): { ok: true; daily: Daily } | { ok: false; error: EngineError } {
  const r = applyAction(d.game, { ...action, playerId: YOU });
  if (!r.ok) return r;
  // The base rules ask for nothing else (no trump to choose, no bids to change).
  const move = action.type === 'bid' ? action.bid : action.type === 'play' ? action.cardId : action.type === 'duelGuess' ? action.guess : '';
  return { ok: true, daily: { ...d, game: r.state, moves: [...d.moves, move], steps: d.steps + 1 } };
}

/** A saved move as an action again. The engine refuses whatever doesn't fit. */
function asAction(game: GameState, move: Move): ClientAction {
  return game.phase === 'bidding' ? { type: 'bid', bid: move as number }
    : game.phase === 'duel' ? { type: 'duelGuess', guess: move as number }
    : { type: 'play', cardId: move as string };
}

/** The game as it was left. If something in it was damaged, it goes on from the last move that makes sense. */
export function resumeDaily(date: string, yourName: string, day: SavedDay | undefined): Daily {
  let d = newDaily(date, yourName);
  if (!day) return d;
  while (d.moves.length < day.moves.length || d.steps < day.steps) {
    let next = nextStep(d);
    if (!next && d.moves.length < day.moves.length) {
      const r = yourMove(d, asAction(d.game, day.moves[d.moves.length]!));
      if (r.ok) next = r.daily;
    }
    if (!next) break;
    d = next;
  }
  return d;
}

// ---- the result -------------------------------------------------------------------------------
export function resultOf(game: GameState): DailyResult {
  return {
    points: game.scores[YOU] ?? 0,
    hits: game.history.filter((h) => h.bids[YOU] === h.tricksWon[YOU]).length,
    rounds: game.config.rounds,
  };
}

/** "90 points, 3 of 4 bids" */
export const resultText = (r: DailyResult): string => `${r.points} ${Math.abs(r.points) === 1 ? 'point' : 'points'}, ${r.hits} of ${r.rounds} bids`;
/** The line for the group chat in the C# version (tools/daily.mjs compares it); the browser has more to tell, see sharetext.ts. */
export const resultLine = (date: string, r: DailyResult): string => `Jester's Gambit, ${dayLabel(date)}: ${resultText(r)}`;

// ---- what is kept -----------------------------------------------------------------------------
/** More days than anybody goes back to. Every day has its own entry, so a clock set back finds what was played then. */
const DAYS_KEPT = 60;

const whole = (v: unknown): v is number => Number.isSafeInteger(v);

/** Reads the saved days, leaving out what is damaged. */
export function readDays(raw: string | null): SavedDays {
  let all: unknown;
  try { all = JSON.parse(raw ?? '{}'); } catch { return {}; }
  if (typeof all !== 'object' || all === null) return {};
  const days: SavedDays = {};
  for (const [day, v] of Object.entries(all as Record<string, Partial<Record<keyof SavedDay, unknown>> | null>)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])-\d\d$/.test(day) || typeof v !== 'object' || v === null) continue;
    const r = v.result as Partial<DailyResult> | null | undefined;
    const result = r && whole(r.points) && whole(r.hits) && whole(r.rounds) ? { points: r.points, hits: r.hits, rounds: r.rounds } : null;
    const list: unknown[] = Array.isArray(v.moves) ? v.moves : [];
    const bad = list.findIndex((m) => typeof m !== 'number' && typeof m !== 'string');
    const moves = (bad < 0 ? list : list.slice(0, bad)) as Move[];
    days[day] = { moves, steps: whole(v.steps) ? v.steps : 0, ...(result ? { result } : {}) };
  }
  return days;
}

/** The days with this game written down. The first result of a day stays, whatever comes after it. */
export function withGame(days: SavedDays, d: Daily): SavedDays {
  const result = days[d.date]?.result ?? (d.game.phase === 'gameOver' ? resultOf(d.game) : null);
  const all = { ...days, [d.date]: { moves: d.moves, steps: d.steps, ...(result ? { result } : {}) } };
  const old = Object.keys(all).filter((day) => day !== d.date).sort().slice(0, -DAYS_KEPT);
  for (const day of old) delete all[day];
  return all;
}

/** Whose deal is up: today's, unless yesterday's game is still open (midnight came in the middle of it). */
export function dayToPlay(days: SavedDays, today: string): string {
  const before = dayBefore(today);
  const open = days[before];
  return !days[today] && open && !open.result && open.moves.length > 0 ? before : today;
}
