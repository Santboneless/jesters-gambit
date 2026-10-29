// Core types for the rules engine.
// The engine is pure and deterministic: no I/O, no Date.now(), no Math.random().
// Only "erasable" TypeScript syntax is used (no enums / namespaces), so the
// source runs directly under Node's built-in type stripping.

export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;
export type Suit = (typeof SUITS)[number];

export type NumberCard = { id: string; kind: 'number'; suit: Suit; rank: number };
export type WizardCard = { id: string; kind: 'wizard' };
export type JesterCard = { id: string; kind: 'jester' };
export type Card = NumberCard | WizardCard | JesterCard;

export type PlayerId = string;

export type Player = { id: PlayerId; name: string };

export type GameMode = 'original' | 'expanded';

/** Deck composition. Ranks run 1..maxRank in each of the four suits. */
export type DeckSpec = { maxRank: number; wizards: number; jesters: number };

export type GameConfig = {
  mode: GameMode;
  /** Name of the deck preset, e.g. "original", "balanced", "custom". */
  preset: string;
  playerCount: number;
  deck: DeckSpec;
  deckSize: number;
  /** Number of rounds (hands). Round r deals r cards to each player. */
  rounds: number;
  /**
   * Optional house rule ("hook" / "screw the dealer"): the last bidder may not
   * bid so that the sum of all bids equals the number of cards in hand.
   * Off by default; not part of the baseline rules.
   */
  forbidBidSumEqualsHandSize: boolean;
  /** Seat index of the dealer in round 1. */
  firstDealer: number;
};

export type TrumpState =
  /** A card was turned up. `suit` is null when there is no trump. */
  | { card: Card | null; suit: Suit | null; chosenByDealer: boolean };

export type PlayedCard = { playerId: PlayerId; card: Card };

export type CompletedTrick = { cards: PlayedCard[]; winner: PlayerId };

export type RoundResult = {
  round: number;
  dealer: PlayerId;
  trumpSuit: Suit | null;
  bids: Record<PlayerId, number>;
  tricksWon: Record<PlayerId, number>;
  scoreDelta: Record<PlayerId, number>;
  totals: Record<PlayerId, number>;
};

export type Phase = 'chooseTrump' | 'bidding' | 'playing' | 'roundOver' | 'gameOver';

export type GameState = {
  config: GameConfig;
  players: Player[];
  /** Secret: never send to clients. Used to derive each round's shuffle. */
  seed: number;
  phase: Phase;
  round: number;
  dealerIndex: number;
  /** Seat index of the player who must act next (bid / play / choose trump). */
  turnIndex: number;
  /** Secret: each player's hand. Clients only get their own. */
  hands: Record<PlayerId, Card[]>;
  /** Secret: undealt cards in order. Clients never see this. */
  stock: Card[];
  trump: TrumpState;
  bids: Record<PlayerId, number | null>;
  tricksWon: Record<PlayerId, number>;
  currentTrick: PlayedCard[];
  /** Seat index of the player who led the current trick. */
  leaderIndex: number;
  completedTricks: CompletedTrick[];
  scores: Record<PlayerId, number>;
  history: RoundResult[];
};

export type Action =
  | { type: 'chooseTrump'; playerId: PlayerId; suit: Suit }
  | { type: 'bid'; playerId: PlayerId; bid: number }
  | { type: 'play'; playerId: PlayerId; cardId: string }
  | { type: 'startNextRound' };

export type ErrorCode =
  | 'WRONG_PHASE'
  | 'UNKNOWN_PLAYER'
  | 'NOT_YOUR_TURN'
  | 'INVALID_SUIT'
  | 'INVALID_BID'
  | 'BID_SUM_FORBIDDEN'
  | 'CARD_NOT_IN_HAND'
  | 'MUST_FOLLOW_SUIT'
  | 'INVALID_ACTION';

export type EngineError = { code: ErrorCode; message: string };

export type ActionResult = { ok: true; state: GameState } | { ok: false; error: EngineError };
