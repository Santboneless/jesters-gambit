// The daily deal (D-109): the same cards against the same bots for everybody on the same date. Everything here is pure, so
// that a test can play it (test/daily.test.ts); the screen is daily.tsx.
//
// A game is its date and your moves, nothing else. Cards, seats and the bots' dice all come from the date, and what is
// saved is the list of your moves: played again from the start, they lead to exactly the same table. The dice of a bot's
// move come from the date and the place in the game, never from a stream that runs on, so it makes no difference how long
// anybody thinks, how often a bot is asked, or whether the page was loaded again in between.
import { applyAction, cardsPlayedThisRound, chooseBotMove, createConfig, createGame, createRng, currentPlayerId, getPlayerView, roundSeed, shuffle } from '@wizard/game-engine';
import type { BotLevel, BotMove, CoinSide, ConfigOptions, EngineError, GameState, Persona, Player, PlayerId, RoundResult } from '@wizard/game-engine';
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

/**
 * One of your moves, as it is saved: a bid, the id of a card, or the side of the coin you called. The weekly challenge (weekly.ts) has
 * more of them: a bid with a side bet is "2 bot1 3", a bid you changed "bot1 -1", and "-" is a change you did without.
 */
type Move = number | string;
/** `steps`: how many moves were made in all, by you, the bots and the dealer. It says where between two of yours the game stood. */
export type Daily = { readonly date: string; /** What the bots' dice are made from. */ readonly dice: string; readonly game: GameState; readonly moves: readonly Move[]; readonly steps: number };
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

/** So many days earlier. */
export function daysBefore(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return localDay(new Date(y, m - 1, d - n, 12));
}

/** "24 Dec" */
export function dayLabel(day: string): string {
  return `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
}

// ---- the game ---------------------------------------------------------------------------------
/** A number from a text (FNV-1a, then the engine's own mixing), the same in every browser. */
export function seedFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return roundSeed(h >>> 0, 0);
}

/** How many cards the rounds of this day have, e.g. [5, 3, 6, 8]. Every mix comes once in 30 days. */
export const roundsOf = (date: string): readonly number[] => MIXES.at(((Date.parse(date) / 86_400_000) * 11) % MIXES.length)!;
/** "5, 3, 6 and 8 cards" */
export const cardsText = (hands: readonly number[]): string => hands.join(', ').replace(/, (\d+)$/, ' and $1 cards');
export const roundsText = (date: string): string => cardsText(roundsOf(date));

export const newDaily = (date: string, yourName: string): Daily => newTable('daily', date, yourName, { hands: roundsOf(date) });

/** `kind` keeps the cards and the dice of a week apart from those of its Monday. `deal`: what the cards are made from, if not from the date. */
export function newTable(kind: 'daily' | 'weekly', date: string, yourName: string, rules: Omit<ConfigOptions, 'playerCount' | 'firstDealer'>, deal = date): Daily {
  const seed = seedFrom(`${kind} ${deal}`);
  // Who sits where and who deals first, from dice of their own.
  const rng = createRng(seedFrom(`${kind} table ${deal}`));
  const players = shuffle(BOT_NAMES, rng).slice(0, PLAYERS - 1).map((name, i): Player => ({ id: `bot${i + 1}`, name, bot: true }));
  players.splice(Math.floor(rng() * PLAYERS), 0, { id: YOU, name: yourName });
  const config = createConfig({ ...rules, playerCount: PLAYERS, firstDealer: Math.floor(rng() * PLAYERS) });
  return { date, dice: `${kind} dice ${date}`, game: createGame({ players, config, seed }), moves: [], steps: 0 };
}

/** A bot's move with dice from a text and the place in the game. (Free play and the story go by it, too: savekinds.ts.) */
export const botMove = (game: GameState, id: PlayerId, dice: string, level: BotLevel, persona: Persona = {}): BotMove | null =>
  chooseBotMove(getPlayerView(game, id), level, { seen: cardsPlayedThisRound(game), persona, rng: createRng(seedFrom(`${dice} ${turnKey(game, id)}`)) });

/** The game's next step if it isn't yours: a bot's move, or the next deal. Null when it is your turn or the game is over. */
export function nextStep(d: Daily): Daily | null {
  const { game } = d;
  const id = currentPlayerId(game);
  if (id === YOU || game.phase === 'gameOver') return null;
  const move = id && botMove(game, id, d.dice, DAILY_LEVEL);
  const r = applyAction(game, id && move ? { ...move, playerId: id } : { type: 'startNextRound' });
  return r.ok ? { ...d, game: r.state, steps: d.steps + 1 } : null;
}

export function yourMove(d: Daily, action: ClientAction): { ok: true; daily: Daily } | { ok: false; error: EngineError } {
  const r = applyAction(d.game, { ...action, playerId: YOU });
  if (!r.ok) return r;
  return { ok: true, daily: { ...d, game: r.state, moves: [...d.moves, asMove(action)], steps: d.steps + 1 } };
}

function asMove(a: ClientAction): Move {
  switch (a.type) {
    case 'bid': return a.sideBet ? `${a.bid} ${a.sideBet.target} ${a.sideBet.tricks}` : a.bid;
    case 'play': return a.cardId;
    case 'callCoin': return a.side;
    case 'adjustBid': return `${a.target} ${a.delta}`;
    case 'skipAdjust': return '-';
    case 'chooseTrump': return a.suit; // no day and no week asks for it
  }
}

/** A saved move as an action again. The engine refuses whatever doesn't fit. */
function asAction(game: GameState, move: Move): ClientAction {
  const [a = '', b = '', c] = String(move).split(' ');
  return game.phase === 'bidding' ? (c === undefined ? { type: 'bid', bid: move as number } // as it is: what isn't a number is damaged, here and in C#
      : { type: 'bid', bid: a === '' ? NaN : Number(a), sideBet: { target: b, tricks: Number(c) } })
    : game.phase === 'adjustBids' ? (move === '-' ? { type: 'skipAdjust' } : { type: 'adjustBid', target: a, delta: Number(b) })
    : game.phase === 'duel' ? { type: 'callCoin', side: move as CoinSide }
    : { type: 'play', cardId: move as string };
}

/** The game as it was left. If something in it was damaged, it goes on from the last move that makes sense. */
export const resumeDaily = (date: string, yourName: string, day: SavedDay | undefined): Daily => resume(newDaily(date, yourName), day);

/** `d`: the table as it was dealt. */
export function resume(d: Daily, day: SavedDay | undefined): Daily {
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
/** Did your bid come true? Under chaos somebody else plays for it. */
export const bidMet = (r: RoundResult): boolean => (r.chaos ? (r.chaos[YOU]?.asBidder ?? 0) > 0 : r.bids[YOU] === r.tricksWon[YOU]);

export function resultOf(game: GameState): DailyResult {
  return {
    points: game.scores[YOU] ?? 0,
    hits: game.history.filter(bidMet).length,
    rounds: game.config.rounds,
  };
}

/** "90 points" */
export const pointsText = (r: DailyResult): string => `${r.points} ${Math.abs(r.points) === 1 ? 'point' : 'points'}`;
/** "90 points, 3 of 4 bids" */
export const resultText = (r: DailyResult): string => `${pointsText(r)}, ${r.hits} of ${r.rounds} bids`;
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
export const dayToPlay = (days: SavedDays, today: string): string => dealToPlay(days, today, daysBefore(today, 1));

/** The same for any two deals, one after the other. A new one that was only looked at doesn't take the open one's place (#32). */
export function dealToPlay(all: SavedDays, now: string, before: string): string {
  const [open, fresh] = [all[before], all[now]];
  return !fresh?.moves.length && !fresh?.result && open && !open.result && open.moves.length > 0 ? before : now;
}
