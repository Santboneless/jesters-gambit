// Wizard Extreme (EX1): the official spin-off, as its own game. You predict how many tricks you win
// *and in which colours*, by taking coloured seals; every trick you win lets you give one back.
// Fewest penalty points wins. Rules: docs/RULES.md §10, decisions D-044.
//
// Colours: five, 1–9 / 1–12 / 1–15 each for 3 / 4 / 5 players, so all 15 cards per player are dealt.
// Crimson (our red, "hearts") is always trump; the others are Gold, Azure, Verdant and Onyx.
// No Wizards or Jesters, so `legalPlays` (no trumping while you can follow) and `trickWinnerIndex`
// from rules.ts apply unchanged. Pure and deterministic like the main engine.

import { clone } from './clone.ts';
import { createDeck } from './deck.ts';
import { createRng, roundSeed, shuffle } from './rng.ts';
import { ledSuit, legalPlays, trickWinnerIndex } from './rules.ts';
import type { Card, CompletedTrick, EngineError, ErrorCode, PlayedCard, Player, PlayerId, Suit } from './types.ts';

/** Crimson is always trump. */
export const EXTREME_TRUMP: Suit = 'hearts';
/** The five colours, trump first. */
export const EXTREME_COLOURS: readonly Suit[] = ['hearts', 'diamonds', 'spades', 'clubs', 'black'];
/** Seals in the pool at the start of a round: 5 of the trump colour, 3 of each other colour. */
export const EXTREME_POOL: Readonly<Record<string, number>> = { hearts: 5, diamonds: 3, spades: 3, clubs: 3, black: 3 };
export const EXTREME_CARDS_PER_PLAYER = 15;
/** At most this many black seals are handed out per round; after that, nobody takes one. */
export const EXTREME_BLACK_SEALS = 6;
/** Penalty per seal left at the end of a round. */
export const EXTREME_PENALTY = { colour: 2, black: 3, white: 4 } as const;

/** A player's seals: coloured ones by colour, white jokers (any trick) and black ones (penalties). */
export type SealSet = { colours: Record<string, number>; white: number; black: number };

export type ExtremeConfig = {
  playerCount: number;
  maxRank: number;
  rounds: number;
  /** The black magician scores this minus the black seals the others took (4, or 5 as a variant). */
  magicianStart: number;
};

export type ExtremePhase = 'predict' | 'playing' | 'returnSeal' | 'roundOver' | 'gameOver';

export type ExtremeRoundResult = {
  round: number;
  magician: PlayerId | null;
  /** Seals each player took when predicting (after any were taken from them), and what was left. */
  predicted: Record<PlayerId, SealSet>;
  left: Record<PlayerId, SealSet>;
  tricksWon: Record<PlayerId, number>;
  penalty: Record<PlayerId, number>;
  totals: Record<PlayerId, number>;
};

export type ExtremeState = {
  kind: 'extreme';
  config: ExtremeConfig;
  players: Player[];
  /** Secret. */
  seed: number;
  phase: ExtremePhase;
  round: number;
  dealerIndex: number;
  turnIndex: number;
  /** Secret: each player's hand. */
  hands: Record<PlayerId, Card[]>;
  pool: Record<string, number>;
  seals: Record<PlayerId, SealSet>;
  predicted: Record<PlayerId, SealSet | null>;
  magician: PlayerId | null;
  blackLeft: number;
  currentTrick: PlayedCard[];
  leaderIndex: number;
  lastTrick: CompletedTrick | null;
  tricksWon: Record<PlayerId, number>;
  /** After a trick, when the winner may choose which seal to give back. */
  pendingReturn: { winner: PlayerId; options: string[] } | null;
  penalties: Record<PlayerId, number>;
  history: ExtremeRoundResult[];
};

export type ExtremeAction =
  | { type: 'predict'; playerId: PlayerId; seals: Record<string, number> }
  | { type: 'takeMagician'; playerId: PlayerId }
  | { type: 'play'; playerId: PlayerId; cardId: string }
  /** `seal` is a colour, or "white" for a joker seal. */
  | { type: 'returnSeal'; playerId: PlayerId; seal: string }
  | { type: 'startNextRound' };

export type ExtremeResult = { ok: true; state: ExtremeState } | { ok: false; error: EngineError };

const emptySeals = (): SealSet => ({ colours: Object.fromEntries(EXTREME_COLOURS.map((c) => [c, 0])), white: 0, black: 0 });
const sealCount = (s: SealSet) => Object.values(s.colours).reduce((a, b) => a + b, 0) + s.white + s.black;

/** 3 players: 1–9 per colour and 6 rounds; 4: 1–12 and 4 rounds; 5: 1–15 and 5 rounds. */
export function createExtremeConfig(playerCount: number, magicianStart = 4): ExtremeConfig {
  const ranks: Record<number, number> = { 3: 9, 4: 12, 5: 15 };
  if (!ranks[playerCount]) throw new Error('Wizard Extreme is for 3 to 5 players');
  if (magicianStart !== 4 && magicianStart !== 5) throw new Error('the black magician starts at 4 or 5');
  return { playerCount, maxRank: ranks[playerCount]!, rounds: playerCount === 3 ? 6 : playerCount, magicianStart };
}

export function createExtremeGame(opts: { players: Player[]; config: ExtremeConfig; seed: number }): ExtremeState {
  const { players, config } = opts;
  if (players.length !== config.playerCount) throw new Error(`config is for ${config.playerCount} players`);
  const zero = () => Object.fromEntries(players.map((p) => [p.id, 0]));
  const s: ExtremeState = {
    kind: 'extreme',
    config,
    players: players.map((p) => ({ ...p })),
    seed: opts.seed >>> 0,
    phase: 'predict',
    round: 0,
    dealerIndex: players.length - 2, // startRound moves it on: the last seat deals round 1, seat 1 starts
    turnIndex: 0,
    hands: {},
    pool: {},
    seals: {},
    predicted: {},
    magician: null,
    blackLeft: EXTREME_BLACK_SEALS,
    currentTrick: [],
    leaderIndex: 0,
    lastTrick: null,
    tricksWon: zero(),
    pendingReturn: null,
    penalties: zero(),
    history: [],
  };
  return startRound(s);
}

function startRound(prev: ExtremeState): ExtremeState {
  const s = clone(prev);
  const n = s.players.length;
  s.round += 1;
  s.dealerIndex = (s.dealerIndex + 1) % n;
  // The four colours plus Onyx, no Wizards or Jesters: 5 × maxRank = 15 cards per player.
  const deck = shuffle(createDeck({ maxRank: s.config.maxRank, wizards: 0, jesters: 0, extraSuits: ['black'] }), createRng(roundSeed(s.seed, s.round)));
  s.hands = Object.fromEntries(s.players.map((p, i) => [p.id, deck.slice(i * EXTREME_CARDS_PER_PLAYER, (i + 1) * EXTREME_CARDS_PER_PLAYER)]));
  s.pool = { ...EXTREME_POOL };
  s.seals = Object.fromEntries(s.players.map((p) => [p.id, emptySeals()]));
  s.predicted = Object.fromEntries(s.players.map((p) => [p.id, null]));
  s.magician = null;
  s.blackLeft = EXTREME_BLACK_SEALS;
  s.currentTrick = [];
  s.lastTrick = null;
  s.tricksWon = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  s.pendingReturn = null;
  s.leaderIndex = (s.dealerIndex + 1) % n;
  s.turnIndex = s.leaderIndex; // predictions go clockwise from the dealer's left
  s.phase = 'predict';
  return s;
}

export function extremeCurrentPlayer(s: ExtremeState): PlayerId | null {
  if (s.phase === 'roundOver' || s.phase === 'gameOver') return null;
  if (s.phase === 'returnSeal') return s.pendingReturn?.winner ?? null;
  return s.players[s.turnIndex]?.id ?? null;
}

export function extremeLegalPlays(s: ExtremeState, playerId: PlayerId): Card[] {
  // You must follow the led colour if you can; otherwise anything (a discard, or a Crimson trump).
  return legalPlays(s.hands[playerId] ?? [], s.currentTrick, { trump: EXTREME_TRUMP, mayTrumpInsteadOfFollowing: false });
}

/**
 * Where the seals of a prediction come from: the pool first; when a colour runs out, from the other
 * player holding the most of it (nearest to your left on a tie), who gets a white joker seal instead.
 * Returns null when there are not enough seals of some colour at the table.
 */
export function sealSources(s: ExtremeState, playerId: PlayerId, want: Record<string, number>): { colour: string; from: PlayerId }[] | null {
  return sealSourcesAt(s.players.map((p) => ({ id: p.id, seals: s.seals[p.id]! })), s.pool, playerId, want);
}

/** The same check from what every player can see (seals and pool are public): for the seal picker. */
export function viewSealSources(v: ExtremeView, want: Record<string, number>): { colour: string; from: PlayerId }[] | null {
  return v.you ? sealSourcesAt(v.players, v.pool, v.you, want) : null;
}

function sealSourcesAt(
  players: readonly { id: PlayerId; seals: SealSet }[],
  pool: Record<string, number>,
  playerId: PlayerId,
  want: Record<string, number>,
): { colour: string; from: PlayerId }[] | null {
  const s = { players, pool };
  const n = s.players.length;
  const me = s.players.findIndex((p) => p.id === playerId);
  const held = Object.fromEntries(s.players.map((p) => [p.id, { ...p.seals.colours }]));
  const takes: { colour: string; from: PlayerId }[] = [];
  for (const colour of EXTREME_COLOURS) {
    let need = Math.max(0, (want[colour] ?? 0) - (s.pool[colour] ?? 0));
    while (need > 0) {
      let best: PlayerId | null = null;
      for (let k = 1; k < n; k++) {
        const id = s.players[(me + k) % n]!.id;
        if ((held[id]![colour] ?? 0) > (best ? held[best]![colour]! : 0)) best = id;
      }
      if (!best) return null;
      held[best]![colour]! -= 1;
      takes.push({ colour, from: best });
      need -= 1;
    }
  }
  return takes;
}

export function applyExtremeAction(state: ExtremeState, action: ExtremeAction): ExtremeResult {
  if (action.type === 'startNextRound') {
    if (state.phase !== 'roundOver') return fail('WRONG_PHASE', 'the round is not over');
    return { ok: true, state: startRound(state) };
  }
  if (!state.players.some((p) => p.id === action.playerId)) return fail('UNKNOWN_PLAYER', 'unknown player');
  if (extremeCurrentPlayer(state) !== action.playerId) return fail('NOT_YOUR_TURN', 'not your turn');
  switch (action.type) {
    case 'predict':
      return predict(state, action.playerId, action.seals);
    case 'takeMagician':
      return takeMagician(state, action.playerId);
    case 'play':
      return playCard(state, action.playerId, action.cardId);
    case 'returnSeal':
      return returnSeal(state, action.playerId, action.seal);
    default:
      return fail('INVALID_ACTION', 'unknown action type');
  }
}

function predict(state: ExtremeState, playerId: PlayerId, want: unknown): ExtremeResult {
  if (state.phase !== 'predict') return fail('WRONG_PHASE', 'not predicting now');
  if (!want || typeof want !== 'object') return fail('INVALID_PREDICTION', 'pick the seals you want');
  const w = want as Record<string, unknown>;
  for (const [k, v] of Object.entries(w)) {
    if (!EXTREME_COLOURS.includes(k as Suit)) return fail('INVALID_PREDICTION', `unknown colour ${k}`);
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return fail('INVALID_PREDICTION', 'seal counts are whole numbers');
  }
  const counts = w as Record<string, number>;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total > EXTREME_CARDS_PER_PLAYER) return fail('INVALID_PREDICTION', `at most ${EXTREME_CARDS_PER_PLAYER} seals`);
  const takes = sealSources(state, playerId, counts);
  if (!takes) return fail('INVALID_PREDICTION', 'there are not enough seals of that colour at the table');
  const s = clone(state);
  const mine = s.seals[playerId]!;
  for (const colour of EXTREME_COLOURS) {
    const n = counts[colour] ?? 0;
    const fromPool = Math.min(n, s.pool[colour] ?? 0);
    s.pool[colour] = (s.pool[colour] ?? 0) - fromPool;
    mine.colours[colour] = (mine.colours[colour] ?? 0) + n;
  }
  for (const t of takes) {
    s.seals[t.from]!.colours[t.colour]! -= 1;
    s.seals[t.from]!.white += 1;
  }
  s.predicted[playerId] = clone(mine);
  nextPredictor(s);
  return { ok: true, state: s };
}

function takeMagician(state: ExtremeState, playerId: PlayerId): ExtremeResult {
  if (state.phase !== 'predict') return fail('WRONG_PHASE', 'not predicting now');
  if (state.magician) return fail('INVALID_PREDICTION', 'the black magician is already taken this round');
  const s = clone(state);
  s.magician = playerId;
  s.predicted[playerId] = emptySeals();
  nextPredictor(s);
  return { ok: true, state: s };
}

function nextPredictor(s: ExtremeState): void {
  const n = s.players.length;
  if (s.players.every((p) => s.predicted[p.id] !== null)) {
    s.phase = 'playing';
    s.turnIndex = s.leaderIndex;
  } else s.turnIndex = (s.turnIndex + 1) % n;
}

function playCard(state: ExtremeState, playerId: PlayerId, cardId: unknown): ExtremeResult {
  if (state.phase !== 'playing') return fail('WRONG_PHASE', 'not playing now');
  const hand = state.hands[playerId] ?? [];
  const card = hand.find((c) => c.id === cardId);
  if (!card) return fail('CARD_NOT_IN_HAND', 'that card is not in your hand');
  if (!extremeLegalPlays(state, playerId).some((c) => c.id === card.id)) return fail('MUST_FOLLOW_SUIT', 'you must follow the led colour');
  const s = clone(state);
  const n = s.players.length;
  s.hands[playerId] = s.hands[playerId]!.filter((c) => c.id !== card.id);
  s.currentTrick.push({ playerId, card });
  if (s.currentTrick.length < n) {
    s.turnIndex = (s.turnIndex + 1) % n;
    return { ok: true, state: s };
  }
  const winner = s.currentTrick[trickWinnerIndex(s.currentTrick, EXTREME_TRUMP)]!.playerId;
  const options = returnOptions(s, winner, s.currentTrick);
  s.lastTrick = { cards: s.currentTrick, winner };
  s.tricksWon[winner] = (s.tricksWon[winner] ?? 0) + 1;
  s.currentTrick = [];
  s.leaderIndex = s.players.findIndex((p) => p.id === winner);
  if (options.length > 1) {
    s.pendingReturn = { winner, options };
    s.phase = 'returnSeal';
    return { ok: true, state: s };
  }
  if (options.length === 1) giveBack(s, winner, options[0]!);
  else if (winner !== s.magician && s.blackLeft > 0) {
    // Nothing to give back: a black seal (the black magician never takes one).
    s.seals[winner]!.black += 1;
    s.blackLeft -= 1;
  }
  afterTrick(s);
  return { ok: true, state: s };
}

/**
 * Which seals the trick's winner may give back. Red led → a Crimson seal. A Crimson card that trumped
 * another colour → Crimson or the led colour. Otherwise → the led colour. A white joker always works.
 * The black magician gives back nothing.
 */
export function returnOptions(s: ExtremeState, winner: PlayerId, trick: readonly PlayedCard[]): string[] {
  if (winner === s.magician) return [];
  const led = ledSuit(trick)!;
  const won = trick.find((p) => p.playerId === winner)!.card as Card & { suit: Suit };
  const colours = led === EXTREME_TRUMP ? [EXTREME_TRUMP] : won.suit === EXTREME_TRUMP ? [led, EXTREME_TRUMP] : [led];
  const mine = s.seals[winner]!;
  const options: string[] = colours.filter((c) => (mine.colours[c] ?? 0) > 0);
  if (mine.white > 0) options.push('white');
  return options;
}

function giveBack(s: ExtremeState, playerId: PlayerId, seal: string): void {
  const mine = s.seals[playerId]!;
  if (seal === 'white') mine.white -= 1;
  else {
    mine.colours[seal]! -= 1;
    s.pool[seal] = (s.pool[seal] ?? 0) + 1;
  }
}

function returnSeal(state: ExtremeState, playerId: PlayerId, seal: unknown): ExtremeResult {
  if (state.phase !== 'returnSeal' || !state.pendingReturn) return fail('WRONG_PHASE', 'nothing to give back now');
  if (typeof seal !== 'string' || !state.pendingReturn.options.includes(seal)) return fail('INVALID_SEAL', 'you cannot give back that seal for this trick');
  const s = clone(state);
  giveBack(s, playerId, seal);
  s.pendingReturn = null;
  s.phase = 'playing';
  afterTrick(s);
  return { ok: true, state: s };
}

function afterTrick(s: ExtremeState): void {
  s.turnIndex = s.leaderIndex;
  if (s.players.every((p) => (s.hands[p.id] ?? []).length === 0)) finishRound(s);
}

/** Penalty points for the seals left at the end of a round. */
export function sealPenalty(seals: SealSet): number {
  const colours = Object.values(seals.colours).reduce((a, b) => a + b, 0);
  return colours * EXTREME_PENALTY.colour + seals.black * EXTREME_PENALTY.black + seals.white * EXTREME_PENALTY.white;
}

function finishRound(s: ExtremeState): void {
  const blacks = s.players.filter((p) => p.id !== s.magician).reduce((a, p) => a + s.seals[p.id]!.black, 0);
  const penalty: Record<PlayerId, number> = {};
  for (const p of s.players) {
    penalty[p.id] = p.id === s.magician ? Math.max(0, s.config.magicianStart - blacks) : sealPenalty(s.seals[p.id]!);
    s.penalties[p.id] = (s.penalties[p.id] ?? 0) + penalty[p.id]!;
  }
  s.history.push({
    round: s.round,
    magician: s.magician,
    predicted: clone(s.predicted) as Record<PlayerId, SealSet>,
    left: clone(s.seals),
    tricksWon: { ...s.tricksWon },
    penalty,
    totals: { ...s.penalties },
  });
  s.phase = s.round >= s.config.rounds ? 'gameOver' : 'roundOver';
}

/** The players with the fewest penalty points (ties share the win); empty before the end. */
export function extremeWinners(s: ExtremeState): PlayerId[] {
  if (s.phase !== 'gameOver') return [];
  const best = Math.min(...s.players.map((p) => s.penalties[p.id] ?? 0));
  return s.players.filter((p) => s.penalties[p.id] === best).map((p) => p.id);
}

// ---- what a player sees ---------------------------------------------------------------------

export type ExtremeView = {
  kind: 'extreme';
  config: ExtremeConfig;
  you: PlayerId | null;
  phase: ExtremePhase;
  round: number;
  players: (Player & { seat: number; handCount: number; seals: SealSet; predicted: boolean; tricksWon: number; penalty: number; isDealer: boolean })[];
  currentPlayer: PlayerId | null;
  pool: Record<string, number>;
  magician: PlayerId | null;
  blackLeft: number;
  currentTrick: PlayedCard[];
  lastTrick: CompletedTrick | null;
  hand: Card[];
  legalCardIds: string[];
  /** Your choice of seal to give back, when you won a trick with more than one option. */
  returnOptions: string[];
  history: ExtremeRoundResult[];
  winners: PlayerId[];
};

/** Seals are public; hands are private. */
export function getExtremeView(s: ExtremeState, viewer: PlayerId | null): ExtremeView {
  const toAct = extremeCurrentPlayer(s);
  return clone({
    kind: 'extreme' as const,
    config: s.config,
    you: viewer,
    phase: s.phase,
    round: s.round,
    players: s.players.map((p, seat) => ({
      ...p,
      seat,
      handCount: s.hands[p.id]?.length ?? 0,
      seals: s.seals[p.id]!,
      predicted: s.predicted[p.id] !== null,
      tricksWon: s.tricksWon[p.id] ?? 0,
      penalty: s.penalties[p.id] ?? 0,
      isDealer: seat === s.dealerIndex,
    })),
    currentPlayer: toAct,
    pool: s.pool,
    magician: s.magician,
    blackLeft: s.blackLeft,
    currentTrick: s.currentTrick,
    lastTrick: s.lastTrick,
    hand: viewer ? (s.hands[viewer] ?? []) : [],
    legalCardIds: viewer && s.phase === 'playing' && toAct === viewer ? extremeLegalPlays(s, viewer).map((c) => c.id) : [],
    returnOptions: viewer && s.pendingReturn?.winner === viewer ? s.pendingReturn.options : [],
    history: s.history,
    winners: extremeWinners(s),
  });
}

// ---- bots -------------------------------------------------------------------------------------

/**
 * A simple Extreme bot. Predicting: a seal for each card likely to win (high Crimson cards, the top
 * cards of the other colours); the black magician when it expects almost nothing. Playing: win cheaply
 * when it holds a seal it can give back for this trick, otherwise stay below the winning card.
 */
export type ExtremeBotMove =
  | { type: 'predict'; seals: Record<string, number> }
  | { type: 'takeMagician' }
  | { type: 'play'; cardId: string }
  | { type: 'returnSeal'; seal: string };

export function chooseExtremeBotMove(v: ExtremeView): ExtremeBotMove | null {
  if (!v.you || v.currentPlayer !== v.you) return null;
  const me = v.players.find((p) => p.id === v.you)!;
  if (v.phase === 'predict') {
    const max = v.config.maxRank;
    const want: Record<string, number> = {};
    for (const c of v.hand) {
      if (c.kind !== 'number') continue;
      const strong = c.suit === EXTREME_TRUMP ? c.rank >= max - 4 : c.rank >= max - 1;
      if (strong) want[c.suit] = (want[c.suit] ?? 0) + 1;
    }
    const total = Object.values(want).reduce((a, b) => a + b, 0);
    if (total <= 1 && !v.magician) return { type: 'takeMagician' };
    // Never ask for more of a colour than exists at the table (pool + others' seals).
    for (const colour of Object.keys(want)) {
      const atTable = (v.pool[colour] ?? 0) + v.players.filter((p) => p.id !== v.you).reduce((a, p) => a + (p.seals.colours[colour] ?? 0), 0);
      want[colour] = Math.min(want[colour]!, atTable);
    }
    return { type: 'predict', seals: want };
  }
  if (v.phase === 'returnSeal') {
    // Keep the white joker for a trick no coloured seal fits; give back a coloured one when possible.
    const coloured = v.returnOptions.find((o) => o !== 'white');
    return { type: 'returnSeal', seal: coloured ?? 'white' };
  }
  // Playing.
  const legal = v.hand.filter((c) => v.legalCardIds.includes(c.id)) as (Card & { suit: Suit; rank: number })[];
  if (legal.length === 0) return null;
  const byRank = [...legal].sort((a, b) => a.rank - b.rank);
  const trick = v.currentTrick;
  const beats = (c: Card) => trickWinnerIndex([...trick, { playerId: v.you!, card: c }], EXTREME_TRUMP) === trick.length;
  const led = trick.length ? ledSuit(trick) : null;
  const wantsTrick = (c: Card & { suit: Suit }) => {
    if (v.magician === v.you) return false;
    const colour = led ?? c.suit;
    const fits = colour === EXTREME_TRUMP ? [EXTREME_TRUMP] : c.suit === EXTREME_TRUMP ? [colour, EXTREME_TRUMP] : [colour];
    return fits.some((f) => (me.seals.colours[f] ?? 0) > 0);
  };
  const winners = byRank.filter((c) => beats(c) && wantsTrick(c));
  if (winners.length) return { type: 'play', cardId: (trick.length === v.players.length - 1 ? winners[0]! : winners.at(-1)!).id };
  const losers = byRank.filter((c) => !beats(c));
  return { type: 'play', cardId: (losers.at(-1) ?? byRank[0]!).id };
}

function fail(code: ErrorCode, message: string): ExtremeResult {
  return { ok: false, error: { code, message } };
}
