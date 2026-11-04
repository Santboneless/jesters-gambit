// Game state machine. `applyAction` is the single entry point for every change:
//   chooseTrump → bidding → playing → roundOver → (next round) … → [duel on a tie] → gameOver
// It never mutates its input and never throws for player mistakes; it returns
// { ok: false, error } so the server can reject the action and keep the room intact.

import { clone } from './clone.ts';
import { createDeck } from './deck.ts';
import { createRng, roundSeed, shuffle } from './rng.ts';
import { legalPlays, scoreForRound, trickWinnerIndex } from './rules.ts';
import { DUEL_DIE, SUITS } from './types.ts';
import type {
  Action,
  Card,
  ActionResult,
  EngineError,
  ErrorCode,
  GameConfig,
  GameState,
  Player,
  PlayerId,
  RoundResult,
  SideBet,
  TrumpState,
} from './types.ts';

export type CreateGameOptions = {
  players: Player[];
  config: GameConfig;
  /** 32-bit integer. The server must choose it securely and keep it secret. */
  seed: number;
};

export function createGame({ players, config, seed }: CreateGameOptions): GameState {
  if (players.length !== config.playerCount) {
    throw new Error(`config is for ${config.playerCount} players, got ${players.length}`);
  }
  const ids = new Set(players.map((p) => p.id));
  if (ids.size !== players.length) throw new Error('player ids must be unique');

  const zero = (): Record<PlayerId, number> => Object.fromEntries(players.map((p) => [p.id, 0]));
  const base: GameState = {
    config,
    players: players.map((p) => ({ ...p })),
    seed: seed >>> 0,
    phase: 'bidding',
    round: 0,
    dealerIndex: (config.firstDealer - 1 + players.length) % players.length,
    turnIndex: 0,
    hands: {},
    stock: [],
    trump: { card: null, suit: null, decidedBy: null, eachTrickLead: false },
    bids: {},
    tricksWon: zero(),
    currentTrick: [],
    leaderIndex: 0,
    completedTricks: [],
    scores: zero(),
    history: [],
    duel: null,
    hidden: {},
  };
  return startRound(base);
}

/** Deal the next round (advances round number and dealer). Mutates a fresh copy. */
function startRound(prev: GameState): GameState {
  const s = clone(prev);
  const n = s.players.length;
  s.round += 1;
  s.dealerIndex = (s.dealerIndex + 1) % n;

  const rng = createRng(roundSeed(s.seed, s.round));
  const deck = shuffle(createDeck(s.config.deck), rng);

  s.hands = Object.fromEntries(s.players.map((p) => [p.id, []]));
  // Deal one card at a time, starting left of the dealer.
  let next = 0;
  for (let c = 0; c < s.round; c++) {
    for (let k = 1; k <= n; k++) {
      const player = s.players[(s.dealerIndex + k) % n] as Player;
      (s.hands[player.id] as typeof deck).push(deck[next++] as (typeof deck)[number]);
    }
  }
  s.stock = deck.slice(next);

  s.bids = Object.fromEntries(s.players.map((p) => [p.id, null]));
  s.sideBets = {};
  s.tricksWon = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  s.currentTrick = [];
  s.completedTricks = [];
  s.leaderIndex = (s.dealerIndex + 1) % n;

  s.hidden = hideCards(s);
  s.trump = determineTrump(s);
  if (s.trump.card?.kind === 'wizard' && s.config.trumpRule === 'standard') {
    s.phase = 'chooseTrump';
    s.turnIndex = s.dealerIndex;
  } else {
    s.phase = 'bidding';
    s.turnIndex = (s.dealerIndex + 1) % n;
  }
  return s;
}

/**
 * Half-blind (EX4): in round r each player gets ⌊r / 2⌋ random cards hidden from themselves.
 * Uses its own random stream, so the deal of a seed is the same with or without the modifier.
 */
function hideCards(s: GameState): Record<PlayerId, string[]> {
  const count = Math.floor(s.round / 2);
  if (!s.config.modifiers?.halfBlind || count === 0) return {};
  const rng = createRng(roundSeed(roundSeed(s.seed, 0xb11d), s.round));
  return Object.fromEntries(
    s.players.map((p) => [p.id, shuffle((s.hands[p.id] ?? []).map((c) => c.id), rng).slice(0, count)]),
  );
}

/**
 * Final round: no card is turned up (original: every card is dealt; expanded: house rule
 * even if a few cards remain). Otherwise turn up the top stock card.
 * A number card sets trump. Otherwise (Wizard, Jester, or no card):
 *   "leadEachTrick" → no fixed trump; each trick is decided by the colour its leader opens with
 *                     (handled by the normal led-suit logic in trickWinnerIndex);
 *   "standard"      → Wizard: dealer chooses (phase chooseTrump); Jester / none: no trump.
 */
function determineTrump(s: GameState): TrumpState {
  const top = s.round === s.config.rounds ? undefined : s.stock[0];
  const card = top ?? null;
  if (top?.kind === 'number') return { card, suit: top.suit, decidedBy: 'turnedUp', eachTrickLead: false };
  return { card, suit: null, decidedBy: null, eachTrickLead: s.config.trumpRule === 'leadEachTrick' };
}

/** Cards this player may play right now under the game's rules (ignores whose turn it is). */
export function legalPlaysInState(state: GameState, playerId: PlayerId): Card[] {
  return legalPlays(state.hands[playerId] ?? [], state.currentTrick, {
    trump: state.trump.suit,
    mayTrumpInsteadOfFollowing: state.config.mayTrumpInsteadOfFollowing,
    colourAfterWizardLead: state.config.colourAfterWizardLead,
  });
}

export function currentPlayerId(state: GameState): PlayerId | null {
  if (state.phase === 'roundOver' || state.phase === 'gameOver') return null;
  return state.players[state.turnIndex]?.id ?? null;
}

export function applyAction(state: GameState, action: Action): ActionResult {
  switch (action.type) {
    case 'chooseTrump':
      return chooseTrump(state, action.playerId, action.suit);
    case 'bid':
      return placeBid(state, action.playerId, action.bid, action.sideBet ?? null);
    case 'play':
      return playCard(state, action.playerId, action.cardId);
    case 'duelGuess':
      return duelGuess(state, action.playerId, action.guess);
    case 'startNextRound':
      if (state.phase !== 'roundOver') return fail('WRONG_PHASE', 'the round is not over');
      return { ok: true, state: startRound(state) };
    default:
      return fail('INVALID_ACTION', 'unknown action type');
  }
}

function checkTurn(state: GameState, playerId: PlayerId): EngineError | null {
  if (!state.players.some((p) => p.id === playerId)) {
    return { code: 'UNKNOWN_PLAYER', message: `unknown player ${playerId}` };
  }
  if (currentPlayerId(state) !== playerId) return { code: 'NOT_YOUR_TURN', message: 'not your turn' };
  return null;
}

function chooseTrump(state: GameState, playerId: PlayerId, suit: unknown): ActionResult {
  if (state.phase !== 'chooseTrump') return fail('WRONG_PHASE', 'trump is not being chosen');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  if (!(SUITS as readonly unknown[]).includes(suit)) return fail('INVALID_SUIT', 'unknown suit');

  const s = clone(state);
  s.trump = { card: s.trump.card, suit: suit as (typeof SUITS)[number], decidedBy: 'dealer', eachTrickLead: false };
  s.phase = 'bidding';
  s.turnIndex = (s.dealerIndex + 1) % s.players.length;
  return { ok: true, state: s };
}

function placeBid(state: GameState, playerId: PlayerId, bid: unknown, sideBet: SideBet | null): ActionResult {
  if (state.phase !== 'bidding') return fail('WRONG_PHASE', 'not in bidding phase');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  if (typeof bid !== 'number' || !Number.isInteger(bid) || bid < 0 || bid > state.round) {
    return fail('INVALID_BID', `bid must be an integer from 0 to ${state.round}`);
  }
  if (sideBet) {
    if (!state.config.modifiers?.sideBets) return fail('INVALID_SIDE_BET', 'side bets are not on in this game');
    const { target, tricks } = sideBet;
    if (target === playerId || !state.players.some((p) => p.id === target)) {
      return fail('INVALID_SIDE_BET', 'a side bet is on another player at the table');
    }
    if (typeof tricks !== 'number' || !Number.isInteger(tricks) || tricks < 0 || tricks > state.round) {
      return fail('INVALID_SIDE_BET', `a side bet is a number of tricks from 0 to ${state.round}`);
    }
  }

  const placed = Object.values(state.bids).filter((b): b is number => b !== null);
  const isLastBidder = placed.length === state.players.length - 1;
  if (state.config.forbidBidSumEqualsHandSize && isLastBidder) {
    const sum = placed.reduce((a, b) => a + b, 0);
    if (sum + bid === state.round) {
      return fail('BID_SUM_FORBIDDEN', `total bids may not equal ${state.round}`);
    }
  }

  const s = clone(state);
  s.bids[playerId] = bid;
  if (sideBet) s.sideBets = { ...s.sideBets, [playerId]: { target: sideBet.target, tricks: sideBet.tricks } };
  if (isLastBidder) {
    s.hidden = {}; // half-blind: everyone sees their whole hand again
    s.phase = 'playing';
    s.turnIndex = s.leaderIndex;
  } else {
    s.turnIndex = (s.turnIndex + 1) % s.players.length;
  }
  return { ok: true, state: s };
}

function playCard(state: GameState, playerId: PlayerId, cardId: unknown): ActionResult {
  if (state.phase !== 'playing') return fail('WRONG_PHASE', 'not in playing phase');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };

  const hand = state.hands[playerId] ?? [];
  const card = hand.find((c) => c.id === cardId);
  if (!card) return fail('CARD_NOT_IN_HAND', 'that card is not in your hand');
  if (!legalPlaysInState(state, playerId).some((c) => c.id === card.id)) {
    const msg = state.config.mayTrumpInsteadOfFollowing && state.trump.suit
      ? 'you must follow the led suit, play a trump, or play a Wizard/Jester'
      : 'you must follow the led suit (or play a Wizard/Jester)';
    return fail('MUST_FOLLOW_SUIT', msg);
  }

  const s = clone(state);
  const n = s.players.length;
  s.hands[playerId] = (s.hands[playerId] as typeof hand).filter((c) => c.id !== card.id);
  s.currentTrick.push({ playerId, card });

  if (s.currentTrick.length < n) {
    s.turnIndex = (s.turnIndex + 1) % n;
    return { ok: true, state: s };
  }

  // Trick complete.
  const winner = (s.currentTrick[trickWinnerIndex(s.currentTrick, s.trump.suit)] as { playerId: PlayerId })
    .playerId;
  s.completedTricks.push({ cards: s.currentTrick, winner });
  s.tricksWon[winner] = (s.tricksWon[winner] ?? 0) + 1;
  s.currentTrick = [];
  s.leaderIndex = s.players.findIndex((p) => p.id === winner);
  s.turnIndex = s.leaderIndex;

  if (s.completedTricks.length === s.round) finishRound(s);
  return { ok: true, state: s };
}

function finishRound(s: GameState): void {
  const result: RoundResult = {
    round: s.round,
    dealer: (s.players[s.dealerIndex] as Player).id,
    trumpSuit: s.trump.suit,
    bids: {},
    tricksWon: { ...s.tricksWon },
    scoreDelta: {},
    totals: {},
  };
  for (const { id } of s.players) {
    const bid = s.bids[id] as number;
    let delta = scoreForRound(bid, s.tricksWon[id] ?? 0);
    // Side bet (EX5): scored like a bid on the target's tricks; both exact earns a bonus.
    const bet = s.sideBets?.[id];
    if (bet) {
      const { points, bonus } = scoreSideBet(bid, s.tricksWon[id] ?? 0, bet.tricks, s.tricksWon[bet.target] ?? 0);
      (result.sideBets ??= {})[id] = { ...bet, points, bonus };
      delta += points + bonus;
    }
    result.bids[id] = bid;
    result.scoreDelta[id] = delta;
    s.scores[id] = (s.scores[id] ?? 0) + delta;
    result.totals[id] = s.scores[id] as number;
  }
  s.history.push(result);
  if (s.round < s.config.rounds) {
    s.phase = 'roundOver';
    return;
  }
  // Teams: the best team total wins; tied teams send all their players to the dice duel.
  const totals = s.config.modifiers?.teams ? teamTotals(s) : null;
  const scoreOf = (seat: number) => (totals ? totals[teamOfSeat(seat, s.players.length)]! : (s.scores[s.players[seat]!.id] ?? 0));
  const best = Math.max(...s.players.map((_, seat) => scoreOf(seat)));
  const tied = s.players.filter((_, seat) => scoreOf(seat) === best).map((p) => p.id);
  const tiedSides = totals ? totals.filter((t) => t === best).length : tied.length;
  if (tiedSides < 2) {
    s.phase = 'gameOver';
    return;
  }
  s.duel = { players: tied, order: tied, guesses: {}, rolls: [], winner: null };
  s.phase = 'duel';
  s.turnIndex = seatOf(s, tied[0] as PlayerId);
}

/**
 * The game's winner: the duel winner, else the only player with the highest total. Null before the end.
 * Teams: the winning team's first player (see `winningTeam`).
 */
export function gameWinner(state: GameState): PlayerId | null {
  if (state.phase !== 'gameOver') return null;
  if (state.duel) return state.duel.winner;
  if (state.config.modifiers?.teams) {
    const team = winningTeam(state);
    return state.players.find((_, seat) => teamOfSeat(seat, state.players.length) === team)?.id ?? null;
  }
  const best = Math.max(...state.players.map((p) => state.scores[p.id] ?? 0));
  return state.players.find((p) => state.scores[p.id] === best)?.id ?? null;
}

/** Teams (EX6): seat i plays with seat i + n/2, so team = seat mod n/2 (teams 0 … n/2 − 1). */
export function teamOfSeat(seat: number, playerCount: number): number {
  return seat % (playerCount / 2);
}

/** Teams (EX6): each team's total score, by team number. */
export function teamTotals(state: GameState): number[] {
  const totals = Array.from({ length: state.players.length / 2 }, () => 0);
  state.players.forEach((p, seat) => (totals[teamOfSeat(seat, state.players.length)]! += state.scores[p.id] ?? 0));
  return totals;
}

/** Teams (EX6): the winning team at game over (after a duel: the duel winner's team), else null. */
export function winningTeam(state: GameState): number | null {
  if (state.phase !== 'gameOver' || !state.config.modifiers?.teams) return null;
  const n = state.players.length;
  if (state.duel?.winner) return teamOfSeat(seatOf(state, state.duel.winner), n);
  const totals = teamTotals(state);
  return totals.indexOf(Math.max(...totals));
}

function duelGuess(state: GameState, playerId: PlayerId, guess: unknown): ActionResult {
  if (state.phase !== 'duel' || !state.duel) return fail('WRONG_PHASE', 'there is no dice duel');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  if (typeof guess !== 'number' || !Number.isInteger(guess) || guess < 1 || guess > DUEL_DIE) {
    return fail('INVALID_GUESS', `guess a whole number from 1 to ${DUEL_DIE}`);
  }
  if (Object.values(state.duel.guesses).includes(guess)) return fail('GUESS_TAKEN', `${guess} is already taken`);

  const s = clone(state);
  const duel = s.duel as NonNullable<GameState['duel']>;
  duel.guesses[playerId] = guess;
  const done = Object.keys(duel.guesses).length;
  if (done < duel.order.length) {
    s.turnIndex = seatOf(s, duel.order[done] as PlayerId);
    return { ok: true, state: s };
  }

  // Everyone has guessed: roll. The die uses its own stream, so the deals stay unchanged.
  const result = Math.floor(createRng(roundSeed(roundSeed(s.seed, 0xd1ce), duel.rolls.length + 1))() * DUEL_DIE) + 1;
  const winner = duel.order.find((id) => duel.guesses[id] === result) ?? null;
  duel.rolls.push({ guesses: duel.guesses, result, winner });
  duel.guesses = {};
  if (winner) {
    duel.winner = winner;
    s.phase = 'gameOver';
    return { ok: true, state: s };
  }
  duel.order = [...duel.order.slice(1), duel.order[0] as PlayerId];
  s.turnIndex = seatOf(s, duel.order[0] as PlayerId);
  return { ok: true, state: s };
}

function seatOf(s: GameState, id: PlayerId): number {
  return s.players.findIndex((p) => p.id === id);
}

/** Side bets (EX5): extra points when your bid and your side bet are both exact. */
export const SIDE_BET_BONUS = 20;

/** Side bets (EX5): the side bet scores like a bid on the target's tricks; both exact adds the bonus. */
export function scoreSideBet(bid: number, won: number, betTricks: number, targetWon: number): { points: number; bonus: number } {
  return { points: scoreForRound(betTricks, targetWon), bonus: bid === won && betTricks === targetWon ? SIDE_BET_BONUS : 0 };
}

function fail(code: ErrorCode, message: string): ActionResult {
  return { ok: false, error: { code, message } };
}
