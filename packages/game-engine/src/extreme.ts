// Sealed Fate (EX1): a game of its own; its rules follow a published card game by Stefan Dorra. You predict how many tricks you win
// *and in which colours*, by taking coloured seals; every trick you win lets you give one back.
// Fewest penalty points wins. Rules: docs/RULES.md §10, decisions D-044.
//
// Colours: five, 1–9 / 1–12 / 1–15 each for 3 / 4 / 5 players, so all 15 cards per player are dealt.
// Crimson (our red, "hearts") is always trump; the others are Gold, Azure, Verdant and Onyx.
// No Sorcerers or Jesters, so `legalPlays` (no trumping while you can follow) and `trickWinnerIndex`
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
  /** The doomsayer scores this minus the black seals the others took. */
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

/**
 * What the doomsayer starts at, before the black seals the others took come off. The 4 (or 5) of the published game makes it the
 * obvious choice for whoever goes first; at 7 it is a real decision for every seat (D-069).
 */
export const MAGICIAN_START = 7;
export const MAGICIAN_START_LOW = 5;

/** 3 players: 1–9 per colour and 6 rounds; 4: 1–12 and 4 rounds; 5: 1–15 and 5 rounds. */
export function createExtremeConfig(playerCount: number, magicianStart = MAGICIAN_START): ExtremeConfig {
  const ranks: Record<number, number> = { 3: 9, 4: 12, 5: 15 };
  if (!ranks[playerCount]) throw new Error('Sealed Fate is for 3 to 5 players');
  if (!Number.isInteger(magicianStart) || magicianStart < 4 || magicianStart > 9) throw new Error('the doomsayer starts at 4 to 9');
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
  // The four colours plus Onyx, no Sorcerers or Jesters: 5 × maxRank = 15 cards per player.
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
  if (state.magician) return fail('INVALID_PREDICTION', 'the doomsayer is already taken this round');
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
    // Nothing to give back: a black seal (the doomsayer never takes one).
    s.seals[winner]!.black += 1;
    s.blackLeft -= 1;
  }
  afterTrick(s);
  return { ok: true, state: s };
}

/**
 * Which seals the trick's winner may give back. Red led → a Crimson seal. A Crimson card that trumped
 * another colour → Crimson or the led colour. Otherwise → the led colour. A white joker always works.
 * The doomsayer gives back nothing.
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
 * The Extreme bot imagines deals of the cards it can't see and plays them out (like the classic bots, see sim.ts).
 * Predicting: it looks at which colours its tricks come in, tries seal sets around that and the doomsayer, and
 * takes what costs least. Playing: the card that leaves it the fewest penalty points.
 */
export type ExtremeBotMove =
  | { type: 'predict'; seals: Record<string, number> }
  | { type: 'takeMagician' }
  | { type: 'play'; cardId: string }
  | { type: 'returnSeal'; seal: string };

/** Small copy of a round: colours are indexes into EXTREME_COLOURS (0 = Crimson), cards are colour × 16 + rank. */
type World = { n: number; me: number; hands: number[][]; seals: number[][]; white: number[]; black: number[]; blackLeft: number; magician: number; trick: number[]; lead: number };
const code = (c: Card) => (c.kind === 'number' ? EXTREME_COLOURS.indexOf(c.suit) * 16 + c.rank : 0);
const beatsCard = (c: number, best: number) => (c >> 4 === best >> 4 ? c > best : c >> 4 === 0);

/** Plays a world to the end; everyone wins the tricks they hold a seal for and ducks the rest. `tally` counts tricks by led colour. */
function playWorld(w: World, first: number, tally?: number[]): void {
  const { n } = w;
  let seat = (w.lead + w.trick.length) % n;
  let forced = first;
  for (;;) {
    while (w.trick.length < n) {
      const h = w.hands[seat]!;
      const trick = w.trick;
      const led = trick.length ? trick[0]! >> 4 : -1;
      let best = trick[0] ?? -1;
      for (const c of trick) if (c !== best && beatsCard(c, best)) best = c;
      let pick = -1;
      if (forced >= 0) pick = h.indexOf(forced);
      else {
        const follow = led >= 0 && h.some((c) => c >> 4 === led);
        const seals = w.seals[seat]!;
        const last = trick.length === n - 1;
        let win = -1;
        let lose = -1;
        let low = -1;
        for (let i = 0; i < h.length; i++) {
          const c = h[i]!;
          const colour = c >> 4;
          if (follow && colour !== led) continue;
          const rank = c & 15;
          if (low < 0 || rank < (h[low]! & 15)) low = i;
          const wins = best < 0 || beatsCard(c, best);
          const wanted = seat !== w.magician && ((seals[led < 0 ? colour : led]! > 0) || (colour === 0 && seals[0]! > 0));
          if (wins && wanted) {
            // Last to play: win as cheaply as possible; before that, to be safe, with the best card.
            if (win < 0 || (last ? rank < (h[win]! & 15) : rank > (h[win]! & 15))) win = i;
          } else if (!wins && (lose < 0 || rank > (h[lose]! & 15))) lose = i;
        }
        pick = win >= 0 ? win : lose >= 0 ? lose : low;
      }
      forced = -1;
      trick.push(h[pick]!);
      h[pick] = h[h.length - 1]!;
      h.length--;
      seat = (seat + 1) % n;
    }
    let at = 0;
    for (let i = 1; i < n; i++) if (beatsCard(w.trick[i]!, w.trick[at]!)) at = i;
    const winner = (w.lead + at) % n;
    const led = w.trick[0]! >> 4;
    const trumped = w.trick[at]! >> 4 === 0;
    if (tally && winner === w.me) tally[led]!++;
    if (winner !== w.magician) {
      const seals = w.seals[winner]!;
      if (seals[led]! > 0) seals[led]!--;
      else if (trumped && seals[0]! > 0) seals[0]!--;
      else if (w.white[winner]! > 0) w.white[winner]!--;
      else if (w.blackLeft > 0) {
        w.black[winner]!++;
        w.blackLeft--;
      }
    }
    w.lead = winner;
    w.trick = [];
    seat = winner;
    if (w.hands[winner]!.length === 0) return;
  }
}

const EXTREME_SAMPLES = 40;

/** The seals a hand is worth at first sight: high Crimson cards and the top cards of the other colours. */
function roughSeals(hand: readonly number[], max: number): number[] {
  const want = [0, 0, 0, 0, 0];
  for (const c of hand) if ((c & 15) >= (c >> 4 === 0 ? max - 4 : max - 1)) want[c >> 4]!++;
  return want;
}

export function chooseExtremeBotMove(v: ExtremeView, rng: () => number = Math.random): ExtremeBotMove | null {
  if (!v.you || v.currentPlayer !== v.you) return null;
  const n = v.players.length;
  const me = v.players.findIndex((p) => p.id === v.you);
  if (v.phase === 'returnSeal') {
    // Keep the white joker for a trick no coloured seal fits; give back a coloured one when possible.
    const coloured = v.returnOptions.find((o) => o !== 'white');
    return { type: 'returnSeal', seal: coloured ?? 'white' };
  }
  const mine = v.hand.map(code);
  const max = v.config.maxRank;
  const seen = new Set([...mine, ...v.currentTrick.map((p) => code(p.card))]);
  const pool: number[] = [];
  for (let c = 0; c < EXTREME_COLOURS.length; c++) for (let r = 1; r <= max; r++) if (!seen.has(c * 16 + r)) pool.push(c * 16 + r);
  const deal = (): number[][] => {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    let at = 0;
    return v.players.map((p, s) => (s === me ? mine.slice() : pool.slice(at, (at += p.handCount))));
  };
  const lead = v.currentTrick.length ? v.players.findIndex((p) => p.id === v.currentTrick[0]!.playerId) : v.phase === 'predict' ? (v.players.findIndex((p) => p.isDealer) + 1) % n : me;
  const base = (hands: number[][]): World => ({
    n, me, lead,
    hands: hands.map((h) => h.slice()),
    seals: v.players.map((p) => EXTREME_COLOURS.map((c) => p.seals.colours[c] ?? 0)),
    white: v.players.map((p) => p.seals.white),
    black: v.players.map((p) => p.seals.black),
    blackLeft: v.blackLeft,
    magician: v.players.findIndex((p) => p.id === v.magician),
    trick: v.currentTrick.map((p) => code(p.card)),
  });
  /** This bot's penalty at the end of a world. */
  const cost = (w: World): number => {
    if (w.magician === me) return Math.max(0, v.config.magicianStart - w.black.reduce((a, b, s) => a + (s === me ? 0 : b), 0));
    return w.seals[me]!.reduce((a, b) => a + b, 0) * EXTREME_PENALTY.colour + w.black[me]! * EXTREME_PENALTY.black + w.white[me]! * EXTREME_PENALTY.white;
  };

  if (v.phase === 'predict') {
    const deals = Array.from({ length: EXTREME_SAMPLES }, deal);
    /** The others still to predict take what their imagined hand looks like. */
    const ready = (hands: number[][]): World => {
      const w = base(hands);
      v.players.forEach((p, s) => { if (s !== me && !p.predicted) w.seals[s] = roughSeals(hands[s]!, max); });
      return w;
    };
    const atTable = EXTREME_COLOURS.map((c) => (v.pool[c] ?? 0) + v.players.filter((p) => p.id !== v.you).reduce((a, p) => a + (p.seals.colours[c] ?? 0), 0));
    const clip = (want: number[]) => want.map((x, c) => Math.max(0, Math.min(x, atTable[c]!)));
    const average = (want: number[], tally?: number[]) => {
      let sum = 0;
      for (const hands of deals) {
        const w = ready(hands);
        w.seals[me] = want.slice();
        playWorld(w, -1, tally);
        sum += cost(w);
      }
      return sum / deals.length;
    };
    // Start from first sight, look where the tricks really came from, then feel around for something better.
    let best = clip(roughSeals(mine, max));
    const tally = [0, 0, 0, 0, 0];
    let bestCost = average(best, tally);
    const natural = clip(tally.map((x) => Math.round(x / deals.length)));
    const c0 = average(natural);
    if (c0 < bestCost) { best = natural; bestCost = c0; }
    for (let step = 0; step < 3; step++) {
      let next = best;
      let nextCost = bestCost;
      for (let c = 0; c < 5; c++) for (const d of [-1, 1]) {
        const want = clip(best.map((x, i) => (i === c ? x + d : x)));
        if (want[c] === best[c]) continue;
        const k = average(want);
        if (k < nextCost) { next = want; nextCost = k; }
      }
      if (next === best) break;
      best = next;
      bestCost = nextCost;
    }
    if (!v.magician) {
      let sum = 0;
      for (const hands of deals) {
        const w = ready(hands);
        w.magician = me;
        w.seals[me] = [0, 0, 0, 0, 0];
        playWorld(w, -1);
        sum += cost(w);
      }
      if (sum / deals.length < bestCost) return { type: 'takeMagician' };
    }
    return { type: 'predict', seals: Object.fromEntries(EXTREME_COLOURS.map((c, i) => [c, best[i]!]).filter(([, x]) => x)) };
  }

  // Playing.
  const legal = v.hand.filter((c) => v.legalCardIds.includes(c.id));
  if (legal.length === 0) return null;
  if (legal.length === 1) return { type: 'play', cardId: legal[0]!.id };
  const totals = legal.map(() => 0);
  for (let i = 0; i < EXTREME_SAMPLES; i++) {
    const hands = deal();
    legal.forEach((c, k) => {
      const w = base(hands);
      playWorld(w, code(c));
      totals[k]! += cost(w);
    });
  }
  let best = 0;
  totals.forEach((t, i) => { if (t < totals[best]!) best = i; });
  return { type: 'play', cardId: legal[best]!.id };
}

function fail(code: ErrorCode, message: string): ExtremeResult {
  return { ok: false, error: { code, message } };
}
