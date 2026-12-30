// Core types for the rules engine.
// The engine is pure and deterministic: no I/O, no Date.now(), no Math.random().
// Only "erasable" TypeScript syntax is used (no enums / namespaces), so the
// source runs directly under Node's built-in type stripping.

/** The four standard colours. */
export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;
/** Extra colours (EX2): white and black, added by the host. They play exactly like the four. */
export const EXTRA_SUITS = ['white', 'black'] as const;
export type ExtraSuit = (typeof EXTRA_SUITS)[number];
export type Suit = (typeof SUITS)[number] | ExtraSuit;
/** Every colour in display order; a game uses the subset in its deck (see `deckSuits`). */
export const ALL_SUITS: readonly Suit[] = [...SUITS, ...EXTRA_SUITS];

export type NumberCard = { id: string; kind: 'number'; suit: Suit; rank: number };
export type WizardCard = { id: string; kind: 'wizard' };
export type JesterCard = { id: string; kind: 'jester' };
export type Card = NumberCard | WizardCard | JesterCard;

export type PlayerId = string;

/** `bot`: nobody sits there. The rules ask only for one thing: in a tie, people call the coin before bots do (D-161). */
export type Player = { id: PlayerId; name: string; bot?: true };

export type GameMode = 'original' | 'expanded';

/**
 * Experimental modifiers (ROADMAP "Experimental features"): optional rules the host switches on.
 * - halfBlind (EX4): while bidding, ⌊round / 2⌋ (at most 3) of your cards are face down for you, but the
 *   others can see them (and you see theirs). They are revealed once the last bid is in.
 * - teams (EX6): even player counts only; seat i plays with seat i + n/2. Everyone scores alone,
 *   the team total decides the winner.
 * - sideBets (EX5): with your bid you may bet how many tricks one other player wins. Secret until
 *   the round ends; right: +10, wrong: −10.
 * - doubleEdge (EX7): from round 3, after the bids each player, last bidder first, may change one other
 *   player's bid by k, which changes their own bid by 2k (same direction), or decline.
 *   doubleEdgeOnce: each player can be targeted at most once per round (else any number of times).
 * - chaos (EX8): after the bids every hand (with its bid) passes to the left; see `chaosScores`.
 *
 * Round order with modifiers: deal → hide (half-blind) → bids + side bets → double edge →
 * reveal (half-blind) → hands pass left (chaos) → play → score.
 */
export type Modifiers = {
  halfBlind: boolean;
  teams: boolean;
  sideBets: boolean;
  doubleEdge: boolean;
  doubleEdgeOnce: boolean;
  chaos: boolean;
  /** The Jester's wheel (EX9): from round 2 every round draws one of `WILD_RULES`, on top of the modifiers above. */
  wild?: boolean;
  /**
   * Stacked decks (EX10): several decks shuffled into one (`DeckSpec.decks`), and everybody plays two cards to every trick:
   * once round the table, and once more. Then it is decided. Of two equal cards the one played first counts.
   */
  stacked?: boolean;
  /** EX7 (experiment): how much your own bid moves per step of the other's; 2 when absent. */
  swordOwn?: number;
};

/**
 * What the Jester's wheel (EX9) can land on: one of the modifiers for this round only, or double points.
 * The sword needs three cards to be of use, so it only turns up from round 3.
 */
export const WILD_RULES = ['halfBlind', 'sideBets', 'doubleEdge', 'chaos', 'doublePoints'] as const;
export type WildRule = (typeof WILD_RULES)[number];


/** Double-edged sword (EX7): one change, "by changed target's bid by delta (and their own by 2 × delta)". */
export type BidChange = { by: PlayerId; target: PlayerId; delta: number };
export type AdjustState = { order: PlayerId[]; index: number; changes: BidChange[] };

/** Side bets (EX5): "`target` wins exactly `tricks` tricks this round". */
export type SideBet = { target: PlayerId; tricks: number };
/** Side bets (EX5): how a side bet scored, in the round result. */
export type SideBetResult = SideBet & { points: number };

/** Deck composition. Ranks run 1..maxRank in each colour: the four, plus any extra colours (EX2). */
export type DeckSpec = {
  maxRank: number; wizards: number; jesters: number; extraSuits?: ExtraSuit[];
  /** Stacked decks (EX10): every coloured card is there this many times. Sorcerers and Jesters are not multiplied. Absent: 1. */
  decks?: number;
};

export type GameConfig = {
  mode: GameMode;
  /** Name of the deck preset, e.g. "original", "balanced", "custom". */
  preset: string;
  playerCount: number;
  deck: DeckSpec;
  deckSize: number;
  /**
   * Number of rounds. Round r has r tricks, unless `hands` says otherwise, and deals a card for each of them (stacked decks:
   * two). Ask tricksInRound and cardsInRound (config.ts).
   */
  rounds: number;
  /** Another number of cards for every round, e.g. [5, 3, 6, 8] (the daily deal, D-122). */
  hands?: readonly number[];
  /**
   * Optional house rule ("hook" / "screw the dealer"): the last bidder may not
   * bid so that the sum of all bids equals the number of tricks.
   * Off by default; not part of the baseline rules.
   */
  forbidBidSumEqualsHandSize: boolean;
  trumpRule: TrumpRule;
  /**
   * House rule (default true): a player holding trump may play it instead of following the
   * led suit. false = official rules (trump only when you cannot follow).
   */
  mayTrumpInsteadOfFollowing: boolean;
  /**
   * House rule (default true): when a trick opens with Sorcerers and/or Jesters, the first
   * coloured card played sets the colour everyone after it must follow. false = official
   * rules (after a Sorcerer lead anything may be played; after Jesters the first colour counts).
   */
  colourAfterWizardLead: boolean;
  /** Seat index of the dealer in round 1. */
  firstDealer: number;
  /** Optional for games saved before modifiers existed (read as all off). */
  modifiers?: Modifiers;
};

/**
 * What happens when the turned-up card gives no trump suit
 * (a Sorcerer or Jester is turned up, or no card is turned up in the final round):
 * - "leadEachTrick" (default, house rule): nobody picks a trump suit. In every trick the
 *   colour the leader opens with is the main colour for that trick only; the trick's winner
 *   leads (and so decides) the next one. Since only the led colour can win, this plays
 *   exactly like "no trump" — but nobody chooses, not even the dealer on a Sorcerer.
 * - "standard": Sorcerer → the dealer picks a suit before bidding; Jester / no card → no trump.
 */
export type TrumpRule = 'leadEachTrick' | 'standard';

export type TrumpState = {
  /** The turned-up card, or null when none was turned up (final round). */
  card: Card | null;
  /** The trump suit, or null when there is none (or it is still open). */
  suit: Suit | null;
  /** How the suit was decided; null when there is no fixed trump. */
  decidedBy: 'turnedUp' | 'dealer' | /** On the Road, with a Weathercock. */ 'you' | null;
  /** "leadEachTrick" rule: no fixed trump this round; each trick's lead colour is its main colour. */
  eachTrickLead: boolean;
};

export type PlayedCard = { playerId: PlayerId; card: Card };

export type CompletedTrick = { cards: PlayedCard[]; winner: PlayerId };

export type RoundResult = {
  /** The Jester's wheel (EX9): the special rule of this round. */
  wild?: WildRule;
  round: number;
  dealer: PlayerId;
  trumpSuit: Suit | null;
  bids: Record<PlayerId, number>;
  tricksWon: Record<PlayerId, number>;
  scoreDelta: Record<PlayerId, number>;
  totals: Record<PlayerId, number>;
  /** Side bets (EX5): each player's side bet and its points (included in scoreDelta). Made public here. */
  sideBets?: Record<PlayerId, SideBetResult>;
  /** Double-edged sword (EX7): the bids before any change, and the changes, when there were any. */
  originalBids?: Record<PlayerId, number>;
  bidChanges?: BidChange[];
  /** Chaos (EX8): whose hand each player held, and each player's points as bidder and as holder. */
  handFrom?: Record<PlayerId, PlayerId>;
  chaos?: Record<PlayerId, { asBidder: number; asHolder: number }>;
  /** Metrics (X03): how this round's tricks were won. */
  trickWins?: { wizard: number; trump: number; lead: number; jester: number };
};

/** The two sides of the coin: a crown, and a fool's cap. */
export const COIN_SIDES = ['crown', 'cap'] as const;
export type CoinSide = (typeof COIN_SIDES)[number];

/** One toss: who stood together, what the first of `callers` called for all of them, and how the coin fell. */
export type Toss = { callers: PlayerId[]; others: PlayerId[]; call: CoinSide; result: CoinSide };

/**
 * Tie-break for first place (RULES.md §8, D-161): the tied players stand in two halves, one of them calls a side of the
 * coin for theirs, and the half that is wrong is out, until one is left. Two players: one toss.
 */
export type DuelState = {
  /** The tied leaders: people before bots, and else in seat order. */
  players: PlayerId[];
  /** Whom the next toss is about. The first of the callers calls. Both are empty once it is decided. */
  callers: PlayerId[];
  others: PlayerId[];
  tosses: Toss[];
  winner: PlayerId | null;
};

export type Phase = 'chooseTrump' | 'bidding' | 'adjustBids' | 'playing' | 'roundOver' | 'duel' | 'gameOver';

export type GameState = {
  /** The Jester's wheel (EX9): this round's special rule, if any. */
  wild?: WildRule | null;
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
  /** Set when the game ends with a tie for first place. */
  duel: DuelState | null;
  /**
   * Half-blind (EX4): card ids each player can't see in their own hand, until the last bid.
   * Secret from their owner; visible to everyone else. Empty when the modifier is off.
   */
  hidden?: Record<PlayerId, string[]>;
  /** Side bets (EX5): secret until the round ends; each player sees only their own. */
  sideBets?: Record<PlayerId, SideBet>;
  /** Double-edged sword (EX7): the bids as placed, and whose turn it is to change one. */
  originalBids?: Record<PlayerId, number>;
  adjust?: AdjustState | null;
  /** Double-edged sword (EX7): the changes of this round, kept for the round result. */
  lastBidChanges?: BidChange[];
  /** Chaos (EX8): holder → bidder, once the hands have passed left (empty before that). */
  handFrom?: Record<PlayerId, PlayerId>;
};

export type Action =
  | { type: 'chooseTrump'; playerId: PlayerId; suit: Suit }
  | { type: 'bid'; playerId: PlayerId; bid: number; sideBet?: SideBet | null }
  | { type: 'play'; playerId: PlayerId; cardId: string }
  | { type: 'callCoin'; playerId: PlayerId; side: CoinSide }
  | { type: 'adjustBid'; playerId: PlayerId; target: PlayerId; delta: number }
  | { type: 'skipAdjust'; playerId: PlayerId }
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
  | 'INVALID_CALL'
  | 'INVALID_SIDE_BET'
  | 'INVALID_ADJUST'
  | 'INVALID_PREDICTION'
  | 'INVALID_SEAL'
  | 'INVALID_ACTION';

export type EngineError = { code: ErrorCode; message: string };

export type ActionResult = { ok: true; state: GameState } | { ok: false; error: EngineError };
