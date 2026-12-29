// Game state machine. `applyAction` is the single entry point for every change:
//   chooseTrump → bidding → playing → roundOver → (next round) … → [duel on a tie] → gameOver
// It never mutates its input and never throws for player mistakes; it returns
// { ok: false, error } so the server can reject the action and keep the room intact.

import { clone } from './clone.ts';
import { cardsInRound, cardsPerTrick, tricksInRound } from './config.ts';
import { createDeck, deckSuits } from './deck.ts';
import { createRng, roundSeed, shuffle } from './rng.ts';
import { countTrickWins } from './metrics.ts';
import { legalPlays, scoreForRound, trickWinnerIndex } from './rules.ts';
import { COIN_SIDES, WILD_RULES } from './types.ts';
import type { PlayerView } from './view.ts';
import type {
  Action,
  Card,
  ActionResult,
  CoinSide,
  EngineError,
  ErrorCode,
  GameConfig,
  GameState,
  Modifiers,
  Player,
  PlayerId,
  RoundResult,
  SideBet,
  Suit,
  TrumpState,
  WildRule,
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
  for (let c = 0; c < cardsInRound(s.config, s.round); c++) {
    for (let k = 1; k <= n; k++) {
      const player = s.players[(s.dealerIndex + k) % n] as Player;
      (s.hands[player.id] as typeof deck).push(deck[next++] as (typeof deck)[number]);
    }
  }
  s.stock = deck.slice(next);

  s.bids = Object.fromEntries(s.players.map((p) => [p.id, null]));
  s.sideBets = {};
  s.originalBids = {};
  s.adjust = null;
  s.handFrom = {};
  s.tricksWon = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  s.currentTrick = [];
  s.completedTricks = [];
  s.leaderIndex = (s.dealerIndex + 1) % n;

  s.wild = spinWheel(s, prev.wild ?? null);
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
 * The Jester's wheel (EX9): this round's special rule, from its own random stream (the deals stay the same). Round 1 is
 * a plain one, and the same rule never comes twice in a row. Rules that are always on are left out.
 */
function spinWheel(s: GameState, last: WildRule | null): WildRule | null {
  const m = s.config.modifiers;
  if (!m?.wild || s.round < 2) return null;
  const pool = WILD_RULES.filter((r) => r !== last && (r === 'doublePoints' || !m[r]) && (r !== 'doubleEdge' || tricksInRound(s.config, s.round) >= DOUBLE_EDGE_FROM_ROUND));
  return pool[Math.floor(createRng(roundSeed(roundSeed(s.seed, 0x3117d), s.round))() * pool.length)] ?? null;
}

/** The modifiers that count this round: those of the game, plus the one from the wheel. */
export function modifiersNow(s: GameState): Modifiers {
  const m = s.config.modifiers ?? { halfBlind: false, teams: false, sideBets: false, doubleEdge: false, doubleEdgeOnce: false, chaos: false };
  return s.wild && s.wild !== 'doublePoints' ? { ...m, [s.wild]: true } : m;
}

/**
 * Half-blind (EX4): with n cards each player gets ⌊n / 2⌋ of them hidden from themselves, at most HALF_BLIND_MAX.
 * Uses its own random stream, so the deal of a seed is the same with or without the modifier.
 */
export function hideCards(s: GameState): Record<PlayerId, string[]> {
  const count = Math.min(HALF_BLIND_MAX, Math.floor(cardsInRound(s.config, s.round) / 2));
  if (!modifiersNow(s).halfBlind || count === 0) return {};
  const rng = createRng(roundSeed(roundSeed(s.seed, 0xb11d), s.round));
  return Object.fromEntries(
    s.players.map((p) => [p.id, shuffle((s.hands[p.id] ?? []).map((c) => c.id), rng).slice(0, count)]),
  );
}

/**
 * Final round: no card is turned up (original: every card is dealt; expanded: house rule
 * even if a few cards remain). Otherwise turn up the top stock card.
 * A number card sets trump. Otherwise (Sorcerer, Jester, or no card):
 *   "leadEachTrick" → no fixed trump; each trick is decided by the colour its leader opens with
 *                     (handled by the normal led-suit logic in trickWinnerIndex);
 *   "standard"      → Sorcerer: dealer chooses (phase chooseTrump); Jester / none: no trump.
 */
export function determineTrump(s: GameState): TrumpState {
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
    case 'callCoin':
      return callCoin(state, action.playerId, action.side);
    case 'adjustBid':
      return adjustBid(state, action.playerId, action.target, action.delta);
    case 'skipAdjust':
      return skipAdjust(state, action.playerId);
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
  if (!(deckSuits(state.config.deck) as unknown[]).includes(suit)) return fail('INVALID_SUIT', 'that colour is not in this deck');

  const s = clone(state);
  s.trump = { card: s.trump.card, suit: suit as Suit, decidedBy: 'dealer', eachTrickLead: false };
  s.phase = 'bidding';
  s.turnIndex = (s.dealerIndex + 1) % s.players.length;
  return { ok: true, state: s };
}

function placeBid(state: GameState, playerId: PlayerId, bid: unknown, sideBet: SideBet | null): ActionResult {
  if (state.phase !== 'bidding') return fail('WRONG_PHASE', 'not in bidding phase');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  const most = tricksInRound(state.config, state.round);
  if (typeof bid !== 'number' || !Number.isInteger(bid) || bid < 0 || bid > most) {
    return fail('INVALID_BID', `bid must be an integer from 0 to ${most}`);
  }
  if (sideBet) {
    if (!modifiersNow(state).sideBets) return fail('INVALID_SIDE_BET', 'side bets are not on in this game');
    const { target, tricks } = sideBet;
    if (target === playerId || !state.players.some((p) => p.id === target)) {
      return fail('INVALID_SIDE_BET', 'a side bet is on another player at the table');
    }
    if (typeof tricks !== 'number' || !Number.isInteger(tricks) || tricks < 0 || tricks > most) {
      return fail('INVALID_SIDE_BET', `a side bet is a number of tricks from 0 to ${most}`);
    }
  }

  const placed = Object.values(state.bids).filter((b): b is number => b !== null);
  const isLastBidder = placed.length === state.players.length - 1;
  if (state.config.forbidBidSumEqualsHandSize && isLastBidder) {
    const sum = placed.reduce((a, b) => a + b, 0);
    if (sum + bid === most) {
      return fail('BID_SUM_FORBIDDEN', `total bids may not equal ${most}`);
    }
  }

  const s = clone(state);
  s.bids[playerId] = bid;
  if (sideBet) s.sideBets = { ...s.sideBets, [playerId]: { target: sideBet.target, tricks: sideBet.tricks } };
  if (isLastBidder) {
    afterBids(s);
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
      ? 'you must follow the led suit, play a trump, or play a Sorcerer/Jester'
      : 'you must follow the led suit (or play a Sorcerer/Jester)';
    return fail('MUST_FOLLOW_SUIT', msg);
  }

  const s = clone(state);
  const n = s.players.length;
  s.hands[playerId] = (s.hands[playerId] as typeof hand).filter((c) => c.id !== card.id);
  s.currentTrick.push({ playerId, card });

  // Once round the table; with stacked decks once more.
  if (s.currentTrick.length < n * cardsPerTrick(s.config)) {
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

  if (s.completedTricks.length === tricksInRound(s.config, s.round)) finishRound(s);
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
    trickWins: countTrickWins(s.completedTricks, s.trump.suit),
  };
  // Chaos (EX8): each player scores as bidder (their bid, played by the left neighbour) and as holder.
  const chaos = modifiersNow(s).chaos && Object.keys(s.handFrom ?? {}).length ? s.handFrom! : null;
  if (chaos) {
    result.handFrom = { ...chaos };
    result.chaos = Object.fromEntries(s.players.map((p) => [p.id, { asBidder: 0, asHolder: 0 }]));
    for (const [holder, bidder] of Object.entries(chaos)) {
      const { bidder: b, holder: h } = chaosScores(s.bids[bidder] as number, s.tricksWon[holder] ?? 0);
      result.chaos[bidder]!.asBidder = b;
      result.chaos[holder]!.asHolder = h;
    }
  }
  if (s.wild) result.wild = s.wild;
  if (s.lastBidChanges?.length) {
    result.originalBids = { ...s.originalBids };
    result.bidChanges = s.lastBidChanges;
  }
  s.lastBidChanges = [];
  for (const { id } of s.players) {
    const bid = s.bids[id] as number;
    let delta = chaos ? result.chaos![id]!.asBidder + result.chaos![id]!.asHolder : scoreForRound(bid, s.tricksWon[id] ?? 0);
    // Side bet (EX5): a flat stake on the target's tricks.
    const bet = s.sideBets?.[id];
    if (bet) {
      const points = scoreSideBet(bet.tricks, s.tricksWon[bet.target] ?? 0);
      (result.sideBets ??= {})[id] = { ...bet, points };
      delta += points;
    }
    if (s.wild === 'doublePoints') delta *= 2;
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
  // Teams: the best team total wins; tied teams send all their players to the coin.
  const totals = s.config.modifiers?.teams ? teamTotals(s) : null;
  const scoreOf = (seat: number) => (totals ? totals[teamOfSeat(seat, s.players.length)]! : (s.scores[s.players[seat]!.id] ?? 0));
  const best = Math.max(...s.players.map((_, seat) => scoreOf(seat)));
  const leaders = s.players.filter((_, seat) => scoreOf(seat) === best);
  const tied = [...leaders.filter((p) => !p.bot), ...leaders.filter((p) => p.bot)].map((p) => p.id);
  const tiedSides = totals ? totals.filter((t) => t === best).length : tied.length;
  if (tiedSides < 2) {
    s.phase = 'gameOver';
    return;
  }
  Object.assign(s, withDuel(s, tied));
}

/** This table, where these players toss the coin for it. */
export function withDuel(s: GameState, players: PlayerId[]): GameState {
  const halves = halvesOf(s, players, 0);
  return { ...s, phase: 'duel', duel: { players, ...halves, tosses: [], winner: null }, turnIndex: seatOf(s, halves.callers[0]!) };
}

/**
 * Who stands with whom at the next toss. Two just face each other. More are split by lot into two halves (of an odd number one is
 * smaller), and the half of the first in the list calls. The players of a team always stand together.
 */
function halvesOf(s: GameState, left: readonly PlayerId[], tosses: number): { callers: PlayerId[]; others: PlayerId[] } {
  const team = (id: PlayerId) => teamOfSeat(seatOf(s, id), s.players.length);
  const sides: PlayerId[][] = s.config.modifiers?.teams && left.length > 2 ? [...new Set(left.map(team))].map((t) => left.filter((id) => team(id) === t)) : left.map((id) => [id]);
  const lots = sides.length > 2 ? shuffle(sides, createRng(roundSeed(roundSeed(s.seed, 0x1075), tosses + 1))) : sides;
  const half = new Set(lots.slice(0, Math.floor(lots.length / 2)).flat());
  const [a, b] = [left.filter((id) => half.has(id)), left.filter((id) => !half.has(id))];
  return half.has(left[0]!) ? { callers: a, others: b } : { callers: b, others: a };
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

function callCoin(state: GameState, playerId: PlayerId, call: unknown): ActionResult {
  if (state.phase !== 'duel' || !state.duel) return fail('WRONG_PHASE', 'there is no coin to call');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  if (!COIN_SIDES.includes(call as CoinSide)) return fail('INVALID_CALL', 'call crown or cap');

  const s = clone(state);
  const duel = s.duel as NonNullable<GameState['duel']>;
  const { callers, others } = duel;
  // The coin has a stream of its own, so the deals stay as they are.
  const result = COIN_SIDES[createRng(roundSeed(roundSeed(s.seed, 0xc014), duel.tosses.length + 1))() < 0.5 ? 0 : 1]!;
  duel.tosses.push({ callers, others, call: call as CoinSide, result });
  const left = call === result ? callers : others;
  // One player, or one team, is left.
  if (left.length === 1 || (s.config.modifiers?.teams && new Set(left.map((id) => teamOfSeat(seatOf(s, id), s.players.length))).size === 1)) {
    Object.assign(duel, { callers: [], others: [], winner: left[0]! });
    s.phase = 'gameOver';
    return { ok: true, state: s };
  }
  Object.assign(duel, halvesOf(s, left, duel.tosses.length));
  s.turnIndex = seatOf(s, duel.callers[0]!);
  return { ok: true, state: s };
}

function seatOf(s: GameState, id: PlayerId): number {
  return s.players.findIndex((p) => p.id === id);
}

// ---- after the bids: double edge (EX7) → reveal (EX4) → hands pass left (EX8) → play ----------

/** Half-blind (EX4): never more hidden cards than this. With more, bids in long rounds are pure guesses (D-068). */
export const HALF_BLIND_MAX = 3;

/** Double-edged sword (EX7) is used from this round on. */
export const DOUBLE_EDGE_FROM_ROUND = 3;

/** All bids are in. Mutates `s` (a fresh copy). */
function afterBids(s: GameState): void {
  s.originalBids = { ...(s.bids as Record<PlayerId, number>) };
  if (modifiersNow(s).doubleEdge && tricksInRound(s.config, s.round) >= DOUBLE_EDGE_FROM_ROUND) {
    // The other way round than the bids: whoever bid last knew the most, so they swing first (D-068).
    const n = s.players.length;
    const order = Array.from({ length: n }, (_, k) => (s.players[(s.dealerIndex + n - k) % n] as Player).id);
    s.adjust = { order, index: 0, changes: [] };
    s.phase = 'adjustBids';
    s.turnIndex = seatOf(s, order[0] as PlayerId);
    return;
  }
  startPlay(s);
}

/** Reveal half-blind cards, pass the hands left under chaos, and start the first trick. */
function startPlay(s: GameState): void {
  s.hidden = {}; // half-blind: everyone sees their whole hand again
  s.adjust = null;
  if (modifiersNow(s).chaos) {
    // Seat i's hand (and with it seat i's bid) goes to seat i + 1, the player on the left.
    const n = s.players.length;
    const hands: Record<PlayerId, Card[]> = {};
    const handFrom: Record<PlayerId, PlayerId> = {};
    s.players.forEach((p, seat) => {
      const holder = (s.players[(seat + 1) % n] as Player).id;
      hands[holder] = s.hands[p.id] ?? [];
      handFrom[holder] = p.id;
    });
    s.hands = hands;
    s.handFrom = handFrom;
  }
  s.phase = 'playing';
  s.turnIndex = s.leaderIndex;
}

/** Double-edged sword (EX7): how much your own bid moves per step of the other player's. */
export function ownShift(config: GameConfig): number {
  return config.modifiers?.swordOwn ?? 2;
}

type AdjustTable = { players: readonly { id: PlayerId }[]; bid: (id: PlayerId) => number; tricks: number; config: GameConfig; changes: readonly { target: PlayerId }[] };

function adjustProblem(t: AdjustTable, by: PlayerId, target: unknown, delta: unknown): string | null {
  if (!t.players.some((p) => p.id === target) || target === by) return 'pick another player at the table';
  if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0) return 'the change must be a whole number other than 0';
  const theirs = t.bid(target as PlayerId) + delta;
  const mine = t.bid(by) + ownShift(t.config) * delta;
  if (theirs < 0 || theirs > t.tricks) return `their bid would become ${theirs}; bids stay between 0 and ${t.tricks}`;
  if (mine < 0 || mine > t.tricks) return `your bid would become ${mine}; bids stay between 0 and ${t.tricks}`;
  if (t.config.modifiers?.doubleEdgeOnce && t.changes.some((c) => c.target === target)) {
    return 'that player has already been targeted this round';
  }
  return null;
}

/** Double-edged sword (EX7): would this change keep both bids within 0 … hand size, and respect the targeting rule? */
export function adjustError(state: GameState, by: PlayerId, target: unknown, delta: unknown): string | null {
  return adjustProblem({ players: state.players, bid: (id) => state.bids[id] ?? 0, tricks: tricksInRound(state.config, state.round), config: state.config, changes: state.adjust?.changes ?? [] }, by, target, delta);
}

/** The same check from what a player sees (bids are public): for the panel and the bots. */
export function viewAdjustError(view: PlayerView, target: unknown, delta: unknown): string | null {
  return adjustProblem({ players: view.players, bid: (id) => view.players.find((p) => p.id === id)?.bid ?? 0, tricks: view.tricks, config: view.config, changes: view.adjust?.changes ?? [] }, view.you ?? '', target, delta);
}

function adjustBid(state: GameState, playerId: PlayerId, target: unknown, delta: unknown): ActionResult {
  if (state.phase !== 'adjustBids' || !state.adjust) return fail('WRONG_PHASE', 'bids cannot be changed now');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  const why = adjustError(state, playerId, target, delta);
  if (why) return fail('INVALID_ADJUST', why);
  const s = clone(state);
  const d = delta as number;
  s.bids[target as PlayerId] = (s.bids[target as PlayerId] ?? 0) + d;
  s.bids[playerId] = (s.bids[playerId] ?? 0) + ownShift(s.config) * d;
  s.adjust!.changes.push({ by: playerId, target: target as PlayerId, delta: d });
  nextAdjuster(s);
  return { ok: true, state: s };
}

function skipAdjust(state: GameState, playerId: PlayerId): ActionResult {
  if (state.phase !== 'adjustBids' || !state.adjust) return fail('WRONG_PHASE', 'bids cannot be changed now');
  const err = checkTurn(state, playerId);
  if (err) return { ok: false, error: err };
  const s = clone(state);
  nextAdjuster(s);
  return { ok: true, state: s };
}

function nextAdjuster(s: GameState): void {
  const a = s.adjust!;
  a.index += 1;
  if (a.index < a.order.length) s.turnIndex = seatOf(s, a.order[a.index] as PlayerId);
  else {
    s.lastBidChanges = a.changes;
    startPlay(s);
  }
}

/**
 * Chaos (EX8): the holder played the bidder's cards against the bidder's bid.
 * Exact: both get 20 + 10 per trick. Fewer tricks than bid: the bidder gets −10 per missing trick.
 * More tricks than bid: the holder gets −10 per extra trick. The other one gets 0.
 */
export function chaosScores(bid: number, holderWon: number): { bidder: number; holder: number } {
  if (holderWon === bid) return { bidder: scoreForRound(bid, bid), holder: scoreForRound(bid, bid) };
  if (holderWon < bid) return { bidder: scoreForRound(bid, holderWon), holder: 0 };
  return { bidder: 0, holder: scoreForRound(bid, holderWon) };
}

/** Side bets (EX5): what a side bet wins or loses (D-068). */
export const SIDE_BET_STAKE = 10;

/** Side bets (EX5): a flat stake, whatever the number of tricks, so that your own bid stays what matters. */
export function scoreSideBet(betTricks: number, targetWon: number): number {
  return betTricks === targetWon ? SIDE_BET_STAKE : -SIDE_BET_STAKE;
}

function fail(code: ErrorCode, message: string): ActionResult {
  return { ok: false, error: { code, message } };
}
