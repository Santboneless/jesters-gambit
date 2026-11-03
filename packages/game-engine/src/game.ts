// Game state machine. `applyAction` is the single entry point for every change:
//   chooseTrump → bidding → playing → roundOver → (next round) … → [tieBreak →] gameOver
// It never mutates its input and never throws for player mistakes; it returns
// { ok: false, error } so the server can reject the action and keep the room intact.

import { clone } from './clone.ts';
import { createDeck } from './deck.ts';
import { createRng, roundSeed, shuffle } from './rng.ts';
import { legalPlays, scoreForRound, trickWinnerIndex } from './rules.ts';
import { DIE_SIDES, SUITS } from './types.ts';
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
    tieBreak: null,
    winner: null,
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
  s.tricksWon = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  s.currentTrick = [];
  s.completedTricks = [];
  s.leaderIndex = (s.dealerIndex + 1) % n;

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
  if (state.phase === 'tieBreak') {
    const tb = state.tieBreak;
    return tb?.order.find((id) => tb.guesses[id] === undefined) ?? null;
  }
  return state.players[state.turnIndex]?.id ?? null;
}

export function applyAction(state: GameState, action: Action): ActionResult {
  switch (action.type) {
    case 'chooseTrump':
      return chooseTrump(state, action.playerId, action.suit);
    case 'bid':
      return placeBid(state, action.playerId, action.bid);
    case 'play':
      return playCard(state, action.playerId, action.cardId);
    case 'guess':
      return guess(state, action.playerId, action.number);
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

function placeBid(state: GameState, playerId: PlayerId, bid: unknown): ActionResult {
  if (state.phase !== 'bidding') return fail('WRONG_PHASE', 'not in bidding phase');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  if (typeof bid !== 'number' || !Number.isInteger(bid) || bid < 0 || bid > state.round) {
    return fail('INVALID_BID', `bid must be an integer from 0 to ${state.round}`);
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
  if (isLastBidder) {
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
    const delta = scoreForRound(bid, s.tricksWon[id] ?? 0);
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
  const best = Math.max(...s.players.map((p) => s.scores[p.id] ?? 0));
  const leaders = s.players.filter((p) => s.scores[p.id] === best).map((p) => p.id);
  if (leaders.length === 1) {
    s.phase = 'gameOver';
    s.winner = leaders[0]!;
    return;
  }
  // Tie for first place: dice duel (RULES.md §8).
  s.phase = 'tieBreak';
  s.tieBreak = { players: leaders, order: leaders.slice(), guesses: {}, rolls: [] };
}

/**
 * Dice duel: the tied players guess, one after another, a number from 1 to DIE_SIDES that nobody
 * has taken in this throw. After the last guess the die is rolled (seeded, like the deals): the
 * closest guess wins. Players equally close go again, and the first guesser changes every throw.
 */
function guess(state: GameState, playerId: PlayerId, n: unknown): ActionResult {
  if (state.phase !== 'tieBreak' || !state.tieBreak) return fail('WRONG_PHASE', 'there is no dice duel');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > DIE_SIDES) {
    return fail('INVALID_GUESS', `guess a whole number from 1 to ${DIE_SIDES}`);
  }
  if (Object.values(state.tieBreak.guesses).includes(n)) return fail('NUMBER_TAKEN', `${n} is already taken`);

  const s = clone(state);
  const tb = s.tieBreak!;
  tb.guesses[playerId] = n;
  if (tb.order.some((id) => tb.guesses[id] === undefined)) return { ok: true, state: s };

  const roll = 1 + Math.floor(createRng(roundSeed(s.seed, 10_000 + tb.rolls.length))() * DIE_SIDES);
  const dist = (id: PlayerId) => Math.abs((tb.guesses[id] as number) - roll);
  const min = Math.min(...tb.players.map(dist));
  const closest = tb.players.filter((id) => dist(id) === min);
  tb.rolls.push({ guesses: { ...tb.guesses }, roll, closest });
  tb.guesses = {};
  if (closest.length === 1) {
    s.phase = 'gameOver';
    s.winner = closest[0]!;
    return { ok: true, state: s };
  }
  tb.players = closest;
  const k = tb.rolls.length % closest.length;
  tb.order = [...closest.slice(k), ...closest.slice(0, k)];
  return { ok: true, state: s };
}

function fail(code: ErrorCode, message: string): ActionResult {
  return { ok: false, error: { code, message } };
}
