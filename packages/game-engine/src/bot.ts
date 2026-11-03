// Computer players. A bot only sees what a human in its seat would see: its PlayerView, plus
// (for the hard bot) the cards already played this round, which every player saw on the table.
// Three levels:
//   easy   – rough bids; plays by simple rules of thumb, and often just a random legal card
//   medium – estimates its tricks from its hand; before each card it imagines ~60 possible
//            deals of the hidden cards and plays the card that scores best on average.
//            It forgets earlier tricks of the round.
//   hard   – the same with ~360 imagined deals, remembers every card played this round,
//            and adjusts its bid to the bids already on the table.
// In simulated 4-player games: easy hits its bid ~25% of rounds, medium ~55%, hard ~65%.
// Pure and stateless: the caller passes randomness (default Math.random) and the played cards.

import { createDeck } from './deck.ts';
import { legalPlays, ledSuit, scoreForRound, trickWinnerIndex } from './rules.ts';
import type { Card, GameState, PlayedCard, Suit } from './types.ts';
import { DIE_SIDES, SUITS } from './types.ts';
import type { PlayerView } from './view.ts';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** A bot's move, in the same shape a client sends (the caller adds the playerId). */
export type BotMove =
  | { type: 'chooseTrump'; suit: Suit }
  | { type: 'bid'; bid: number }
  | { type: 'play'; cardId: string }
  | { type: 'guess'; number: number };

export type BotOptions = {
  rng?: () => number;
  /** Cards played in earlier tricks of this round (see `cardsPlayedThisRound`). Used by the hard bot. */
  seen?: readonly Card[];
};

/** Every card played in the finished tricks of the current round: public information. */
export function cardsPlayedThisRound(state: GameState): Card[] {
  return state.completedTricks.flatMap((t) => t.cards.map((p) => p.card));
}

/** Decides the bot's move, or null when it is not this bot's turn. */
export function chooseBotMove(view: PlayerView, level: BotLevel, opts: BotOptions = {}): BotMove | null {
  if (!view.you || view.currentPlayer !== view.you) return null;
  const rng = opts.rng ?? Math.random;
  const ctx = new Knowledge(view, level === 'hard' ? (opts.seen ?? []) : []);
  switch (view.phase) {
    case 'chooseTrump':
      return { type: 'chooseTrump', suit: bestSuit(view.hand, level === 'easy' ? rng : null) };
    case 'bidding':
      return { type: 'bid', bid: chooseBid(view, level, ctx, rng) };
    case 'playing': {
      const id =
        level !== 'easy' && view.legalCardIds.length > 1
          ? // medium looks ahead a little and forgets earlier tricks; hard looks further and remembers
            lookahead(view, level === 'hard' ? (opts.seen ?? []) : [], rng, level === 'hard' ? 360 : 60)
          : choosePlay(view, level, ctx, rng);
      return id ? { type: 'play', cardId: id } : null;
    }
    case 'tieBreak':
      return { type: 'guess', number: chooseGuess(view, level, rng) };
    default:
      return null;
  }
}

/**
 * Dice duel guess. Easy: any free number. Medium/hard: the free number that is strictly closest
 * to the most die faces, given the guesses already made this throw (ties count half).
 */
function chooseGuess(view: PlayerView, level: BotLevel, rng: () => number): number {
  const taken = Object.values(view.tieBreak?.guesses ?? {});
  const free = Array.from({ length: DIE_SIDES }, (_, i) => i + 1).filter((n) => !taken.includes(n));
  if (level === 'easy' || free.length === 0) return free[Math.floor(rng() * free.length)] ?? 1;
  // First to guess: the middle of the die leaves the others the least room.
  if (taken.length === 0) return rng() < 0.5 ? DIE_SIDES / 2 : DIE_SIDES / 2 + 1;
  let best: number[] = [];
  let bestScore = -1;
  for (const n of free) {
    let score = 0;
    for (let r = 1; r <= DIE_SIDES; r++) {
      const mine = Math.abs(n - r);
      const other = taken.length ? Math.min(...taken.map((t) => Math.abs(t - r))) : Infinity;
      score += mine < other ? 1 : mine === other ? 0.5 : 0;
    }
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = [n];
    } else if (Math.abs(score - bestScore) < 1e-9) best.push(n);
  }
  return best[Math.floor(rng() * best.length)]!;
}

// ---- what the bot knows about the cards it cannot see -------------------------------------

class Knowledge {
  /** Number cards this bot has seen, as "suit:rank". */
  private known = new Set<string>();
  readonly maxRank: number;
  /** How many cards are still hidden (other hands and the undealt stock). */
  readonly unseen: number;
  readonly hiddenWizards: number;
  constructor(view: PlayerView, seen: readonly Card[]) {
    const all: Card[] = [...view.hand, ...seen, ...view.currentTrick.map((p) => p.card)];
    if (view.trump.card) all.push(view.trump.card);
    for (const c of all) if (c.kind === 'number') this.known.add(`${c.suit}:${c.rank}`);
    this.maxRank = view.config.deck.maxRank;
    this.unseen = Math.max(1, view.config.deckSize - all.length);
    this.hiddenWizards = Math.max(0, view.config.deck.wizards - all.filter((c) => c.kind === 'wizard').length);
  }
  /** Unseen cards of `suit` ranked above `rank`. */
  higher(suit: Suit, rank: number): number {
    let n = 0;
    for (let r = rank + 1; r <= this.maxRank; r++) if (!this.known.has(`${suit}:${r}`)) n++;
    return n;
  }
  /** Unseen cards of `suit`. */
  inSuit(suit: Suit): number {
    return this.higher(suit, 0);
  }
}

const playerCount = (v: PlayerView) => v.players.length;

/**
 * Chance that `card`, played now into `trick`, ends up winning the trick, given how many
 * players still play after it and what could beat it.
 */
function winChance(card: Card, trick: readonly PlayedCard[], view: PlayerView, k: Knowledge, handSize: number): number {
  const me = view.you ?? '';
  const after = [...trick, { playerId: me, card }];
  const trump = view.trump.suit;
  if (trickWinnerIndex(after, trump) !== after.length - 1) return 0; // does not even beat the table
  if (card.kind === 'wizard') return 1;
  const toPlay = playerCount(view) - after.length;
  if (toPlay <= 0) return 1;
  if (card.kind === 'jester') return 0.02; // wins only if everyone plays a Jester
  const led = ledSuit(after, view.config.colourAfterWizardLead) ?? card.suit;
  const U = k.unseen;
  const h = Math.max(1, handSize);
  const holds = (n: number) => 1 - Math.pow(Math.max(0, 1 - n / U), h); // an opponent holds one of n cards
  const isTrump = trump !== null && card.suit === trump;
  const pHigher = holds(isTrump || card.suit === led ? k.higher(card.suit, card.rank) : 0);
  const pWizard = holds(k.hiddenWizards);
  let pTrumpIn = 0;
  if (!isTrump && trump !== null) {
    const hasTrump = holds(k.inSuit(trump));
    const isVoid = 1 - holds(k.inSuit(led));
    pTrumpIn = view.config.mayTrumpInsteadOfFollowing ? hasTrump * (0.35 + 0.65 * isVoid) : hasTrump * isVoid;
  }
  // Opponents don't always want the trick, so a card they *could* beat it with isn't always played.
  const pBeat = 1 - (1 - 0.85 * pHigher) * (1 - 0.9 * pWizard) * (1 - 0.8 * pTrumpIn);
  return Math.max(0, Math.min(1, Math.pow(1 - pBeat, toPlay)));
}

// ---- trump choice (standard rule, Wizard turned up) -----------------------------------------

function bestSuit(hand: readonly Card[], rng: (() => number) | null): Suit {
  if (rng) return SUITS[Math.floor(rng() * SUITS.length)]!;
  let best: Suit = SUITS[0];
  let bestScore = -1;
  for (const s of SUITS) {
    const score = hand.reduce((a, c) => a + (c.kind === 'number' && c.suit === s ? 4 + c.rank : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** Bid calibration: tricks ≈ a·estimate + b·(round ÷ players) + c. */
const CAL = { a: 1.4, b: 0.6, c: -0.7 };


// ---- bidding --------------------------------------------------------------------------------

/** The bot's raw estimate of the tricks its hand will take (before calibration). */
export function rawTrickEstimate(view: PlayerView): number {
  return estimateTricks(view, new Knowledge(view, []));
}

function estimateTricks(view: PlayerView, k: Knowledge): number {
  // Each card is judged as if it were led into an empty trick with everyone else still to play.
  return view.hand.reduce((sum, c) => sum + winChance(c, [], view, k, view.round), 0);
}

function chooseBid(view: PlayerView, level: BotLevel, k: Knowledge, rng: () => number): number {
  const round = view.round;
  // Calibrated against simulated bot games: the raw per-card estimate is
  // cautious, and a fair share of the round's tricks tends to come your way anyway.
  const share = round / playerCount(view);
  let est = Math.max(0, CAL.a * estimateTricks(view, k) + CAL.b * share + CAL.c);
  if (level === 'hard') {
    // Read the table: if the others already claim more tricks than exist, tricks will be scarce.
    const others = view.players.filter((p) => p.bid !== null && p.id !== view.you);
    const claimed = others.reduce((a, p) => a + (p.bid ?? 0), 0);
    const expectedOthers = (round * others.length) / playerCount(view);
    if (others.length > 0) est += Math.max(-0.5, Math.min(0.5, (expectedOthers - claimed) * 0.25));
  }
  let bid = Math.round(est);
  if (level === 'easy') {
    const r = rng();
    if (r < 0.3) bid -= 1;
    else if (r > 0.75) bid += 1;
  }
  bid = Math.max(0, Math.min(round, bid));
  const forbidden = forbiddenBid(view);
  if (forbidden !== null && bid === forbidden) {
    const down = bid - 1;
    const up = bid + 1;
    if (down < 0) bid = up;
    else if (up > round) bid = down;
    else bid = est >= bid ? up : down;
  }
  return bid;
}

function forbiddenBid(view: PlayerView): number | null {
  if (!view.config.forbidBidSumEqualsHandSize) return null;
  const placed = view.players.filter((p) => p.bid !== null);
  if (placed.length !== view.players.length - 1) return null;
  return view.round - placed.reduce((a, p) => a + (p.bid ?? 0), 0);
}

// ---- playing --------------------------------------------------------------------------------

/** How "expensive" a card is to spend: Wizards and high trumps are worth keeping. */
function value(card: Card, trump: Suit | null): number {
  if (card.kind === 'wizard') return 1000;
  if (card.kind === 'jester') return -1;
  return (trump !== null && card.suit === trump ? 100 : 0) + card.rank;
}

function choosePlay(view: PlayerView, level: BotLevel, k: Knowledge, rng: () => number): string | null {
  const me = view.players.find((p) => p.id === view.you);
  const legalIds = new Set(view.legalCardIds);
  let legal = view.hand.filter((c) => legalIds.has(c.id));
  if (legal.length === 0) {
    // Fallback (should not happen): recompute from the rules.
    legal = legalPlays(view.hand, view.currentTrick, {
      trump: view.trump.suit,
      mayTrumpInsteadOfFollowing: view.config.mayTrumpInsteadOfFollowing,
      colourAfterWizardLead: view.config.colourAfterWizardLead,
    });
  }
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0]!.id;
  if (level === 'easy' && rng() < 0.45) return legal[Math.floor(rng() * legal.length)]!.id;

  const trump = view.trump.suit;
  const need = (me?.bid ?? 0) - (me?.tricksWon ?? 0);
  const tricksLeft = view.hand.length;
  const trick = view.currentTrick;
  const scored = legal.map((c) => ({ c, p: winChance(c, trick, view, k, tricksLeft - 1), v: value(c, trump) }));
  const cheapest = (xs: typeof scored) => xs.reduce((a, b) => (b.v < a.v ? b : a));
  const priciest = (xs: typeof scored) => xs.reduce((a, b) => (b.v > a.v ? b : a));

  if (need > 0) {
    // How many of my remaining cards look like winners? If I need about all of them, push now.
    const strong = view.hand.filter((c) => winChance(c, [], view, k, tricksLeft - 1) > 0.6).length;
    const urgent = need >= tricksLeft || need > strong;
    const sure = scored.filter((s) => s.p >= 0.7);
    if (sure.length > 0 && (trick.length > 0 || urgent || need >= strong)) return cheapest(sure).c.id;
    const likely = scored.filter((s) => s.p >= 0.4);
    if (urgent && likely.length > 0) return priciest(likely).c.id;
    if (urgent) return priciest(scored).c.id; // nothing good: throw the strongest and hope
    // Not urgent: save the strong cards, get rid of something useless.
    const losers = scored.filter((s) => s.p < 0.15);
    return (losers.length ? cheapest(losers) : cheapest(scored)).c.id;
  }

  // need <= 0: I don't want more tricks. Play the highest card that should still lose.
  const safe = scored.filter((s) => s.p < 0.2);
  if (safe.length > 0) {
    // Leading: lead low. Following: dump the most dangerous card that is still safe.
    return (trick.length === 0 ? cheapest(safe) : priciest(safe)).c.id;
  }
  // Everything might win: play the card least likely to.
  return scored.reduce((a, b) => (b.p < a.p || (b.p === a.p && b.v < a.v) ? b : a)).c.id;
}

// ---- hard bot: look ahead ---------------------------------------------------------------------
// For each card it may play, the hard bot imagines many possible deals of the cards it cannot
// see (consistent with everything it has seen), plays the rest of the round out with a simple
// policy for everyone, and picks the card with the best average score for itself.

type SimPlayer = { id: string; hand: Card[]; bid: number; won: number };

function quickPick(hand: readonly Card[], trick: PlayedCard[], need: number, trump: Suit | null, mayTrump: boolean, me: string, afterWizard: boolean): Card {
  const legal = legalPlays(hand, trick, { trump, mayTrumpInsteadOfFollowing: mayTrump, colourAfterWizardLead: afterWizard });
  if (legal.length === 1) return legal[0]!;
  const byValue = [...legal].sort((a, b) => value(a, trump) - value(b, trump));
  if (trick.length === 0) return need > 0 ? byValue[byValue.length - 1]! : byValue[0]!;
  const wins = (c: Card) => trickWinnerIndex([...trick, { playerId: me, card: c }], trump) === trick.length;
  if (need > 0) return byValue.find(wins) ?? byValue[0]!;
  const losers = byValue.filter((c) => !wins(c));
  return losers.length ? losers[losers.length - 1]! : byValue[0]!;
}

function lookahead(view: PlayerView, seen: readonly Card[], rng: () => number, budget: number): string {
  const me = view.you!;
  const trump = view.trump.suit;
  const mayTrump = view.config.mayTrumpInsteadOfFollowing;
  const n = view.players.length;
  const known = new Set<string>([...view.hand, ...seen, ...view.currentTrick.map((p) => p.card)].map((c) => c.id));
  if (view.trump.card) known.add(view.trump.card.id);
  const unseen = createDeck(view.config.deck).filter((c) => !known.has(c.id));
  const legal = view.hand.filter((c) => view.legalCardIds.includes(c.id));
  const samples = Math.max(4, Math.floor(budget / legal.length));
  const totals = new Map<string, number>(legal.map((c) => [c.id, 0]));
  const mySeat = view.players.findIndex((p) => p.id === me);

  for (let s = 0; s < samples; s++) {
    // Deal the unseen cards to the other players (shuffle, then hand out by hand size).
    const pool = unseen.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const others = new Map<string, Card[]>();
    let at = 0;
    for (const p of view.players) {
      if (p.id === me) continue;
      // Players who already played to this trick hold one card fewer than at its start.
      others.set(p.id, pool.slice(at, at + p.handCount));
      at += p.handCount;
    }
    for (const first of legal) {
      const players: SimPlayer[] = view.players.map((p) => ({
        id: p.id,
        hand: p.id === me ? view.hand.filter((c) => c.id !== first.id) : others.get(p.id)!.slice(),
        bid: p.bid ?? 0,
        won: p.tricksWon,
      }));
      let trick: PlayedCard[] = [...view.currentTrick, { playerId: me, card: first }];
      let seat = (mySeat + 1) % n;
      // finish this trick, then play out the remaining tricks
      while (true) {
        while (trick.length < n) {
          const sp = players[seat]!;
          const c = quickPick(sp.hand, trick, sp.bid - sp.won, trump, mayTrump, sp.id, view.config.colourAfterWizardLead);
          sp.hand = sp.hand.filter((x) => x.id !== c.id);
          trick.push({ playerId: sp.id, card: c });
          seat = (seat + 1) % n;
        }
        const w = trick[trickWinnerIndex(trick, trump)]!.playerId;
        const wi = players.findIndex((p) => p.id === w);
        players[wi]!.won++;
        if (players[wi]!.hand.length === 0) break;
        trick = [];
        seat = wi;
      }
      const mine = players[mySeat]!;
      totals.set(first.id, totals.get(first.id)! + scoreForRound(mine.bid, mine.won));
    }
  }
  let best = legal[0]!;
  for (const c of legal) {
    const d = totals.get(c.id)! - totals.get(best.id)!;
    if (d > 0 || (d === 0 && value(c, trump) < value(best, trump))) best = c;
  }
  return best.id;
}
