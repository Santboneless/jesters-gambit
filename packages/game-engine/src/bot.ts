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
// All levels also play the experimental rules: side bets, the double-edged sword, chaos, teams (sim.ts imagines whole
// rounds with the round's real scoring). A persona bends what a bot wants: that is how the bosses play (boss.ts).
// Pure and stateless: the caller passes randomness (default Math.random) and the played cards.

import { cardsPerTrick } from './config.ts';
import { deckSuits } from './deck.ts';
import { legalPlays, ledSuit, trickWinnerIndex } from './rules.ts';
import type { Card, CoinSide, GameState, PlayedCard, PlayerId, SideBet, Suit } from './types.ts';
import { COIN_SIDES } from './types.ts';
import { ownShift, scoreSideBet, viewAdjustError as adjustRefused } from './game.ts';
import { Imagined } from './sim.ts';
import type { Utility } from './sim.ts';
import type { PlayerView } from './view.ts';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** A bot's move, in the same shape a client sends (the caller adds the playerId). */
export type BotMove =
  | { type: 'chooseTrump'; suit: Suit }
  | { type: 'bid'; bid: number; sideBet?: SideBet }
  | { type: 'play'; cardId: string }
  | { type: 'callCoin'; side: CoinSide }
  | { type: 'adjustBid'; target: PlayerId; delta: number }
  | { type: 'skipAdjust' };

/**
 * A character for a bot (boss battles): how it differs from a plain bot of its level. None of this shows it any
 * cards: a persona only changes what the bot wants and how long it thinks.
 */
export type Persona = {
  /** Tricks added to its estimate before it bids: above 0 greedy, below 0 timid. */
  nerve?: number;
  /** Tries out several bids in its head instead of using a rule of thumb. The number of imagined deals per bid. */
  sharp?: number;
  /** Always bids 0, unless the rules forbid it: then 1. */
  zero?: boolean;
  /** What the points of other players are worth to it: 1 = as much as its own, −0.5 = glad to see them lose. */
  cares?: Readonly<Record<PlayerId, number>>;
  /** Imagined deals per move instead of the level's default. */
  budget?: number;
  /** What its own bid and tricks are worth to it on top of the points (tools/balance/road.ts: what its keepsakes make of them). */
  extra?: (bid: number, won: number) => number;
};

export type BotOptions = {
  rng?: () => number;
  /** Cards played in earlier tricks of this round (see `cardsPlayedThisRound`). Used by the hard bot. */
  seen?: readonly Card[];
  persona?: Persona;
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
      return { type: 'chooseTrump', suit: bestSuit(view.hand, deckSuits(view.config.deck), level === 'easy' ? rng : null) };
    case 'bidding': {
      const persona = opts.persona ?? {};
      const bid = persona.sharp ? sharpBid(view, persona, ctx, rng) : chooseBid(view, level, ctx, rng, persona);
      const sideBet = view.config.modifiers?.sideBets ? chooseSideBet(view, level, bid, ctx, rng, persona) : null;
      return { type: 'bid', bid, ...(sideBet ? { sideBet } : {}) };
    }
    case 'playing': {
      const id =
        level !== 'easy' && view.legalCardIds.length > 1
          ? // medium looks ahead a little and forgets earlier tricks; hard looks further and remembers
            lookahead(view, level === 'hard' ? (opts.seen ?? []) : [], rng, opts.persona?.budget ?? (level === 'hard' ? 360 : 60), opts.persona ?? {})
          : choosePlay(view, level, ctx, rng);
      return id ? { type: 'play', cardId: id } : null;
    }
    case 'adjustBids':
      return chooseAdjust(view, level, ctx, rng, opts.persona ?? {});
    case 'duel':
      return { type: 'callCoin', side: COIN_SIDES[rng() < 0.5 ? 0 : 1]! }; // pure luck
    default:
      return null;
  }
}

// ---- what the bot knows about the cards it cannot see -------------------------------------

class Knowledge {
  /** Number cards this bot has seen, as "suit:rank", and how many of each. */
  private known = new Map<string, number>();
  /** So many of every card there are: more than one with stacked decks. */
  private readonly decks: number;
  readonly maxRank: number;
  /** How many cards are still hidden (other hands and the undealt stock). */
  readonly unseen: number;
  readonly hiddenWizards: number;
  constructor(view: PlayerView, seen: readonly Card[]) {
    // Half-blind: the others' hidden cards are visible to this bot, so they count as known.
    const all: Card[] = [...view.hand, ...seen, ...view.currentTrick.map((p) => p.card), ...Object.values(view.othersHidden ?? {}).flat()];
    if (view.trump.card) all.push(view.trump.card);
    for (const c of all) if (c.kind === 'number') {
      const key = `${c.suit}:${c.rank}`;
      this.known.set(key, (this.known.get(key) ?? 0) + 1);
    }
    this.decks = view.config.deck.decks ?? 1;
    this.maxRank = view.config.deck.maxRank;
    this.unseen = Math.max(1, view.config.deckSize - all.length);
    this.hiddenWizards = Math.max(0, view.config.deck.wizards * this.decks - all.filter((c) => c.kind === 'wizard').length);
  }
  /** Unseen cards of `suit` ranked above `rank`. */
  higher(suit: Suit, rank: number): number {
    let n = 0;
    for (let r = rank + 1; r <= this.maxRank; r++) n += Math.max(0, this.decks - (this.known.get(`${suit}:${r}`) ?? 0));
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
  // Everybody's cards that are still to come. With stacked decks one of them may be your own: it can't take the trick from you.
  const mine = after.filter((p) => p.playerId === me).length;
  const toPlay = (playerCount(view) - 1) * cardsPerTrick(view.config) - (after.length - mine);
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

// ---- trump choice (standard rule, Sorcerer turned up) -----------------------------------------

function bestSuit(hand: readonly Card[], suits: readonly Suit[], rng: (() => number) | null): Suit {
  if (rng) return suits[Math.floor(rng() * suits.length)]!;
  let best: Suit = suits[0]!;
  let bestScore = -1;
  for (const s of suits) {
    const score = hand.reduce((a, c) => a + (c.kind === 'number' && c.suit === s ? 4 + c.rank : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** Bid calibration: tricks ≈ a·estimate + b·(tricks of the round ÷ players) + c. It holds for stacked decks as well (BALANCE.md). */
const CAL = { a: 1.4, b: 0.6, c: -0.7 };


// ---- bidding --------------------------------------------------------------------------------

/** The bot's raw estimate of the tricks its hand will take (before calibration). */
export function rawTrickEstimate(view: PlayerView): number {
  return estimateTricks(view, new Knowledge(view, []));
}

function estimateTricks(view: PlayerView, k: Knowledge): number {
  // Each card is judged as if it were led into an empty trick with everyone else still to play.
  // Half-blind: a card you can't see counts as an average card (a fair share of a trick).
  const unseen = (view.hiddenCount ?? 0) / playerCount(view);
  return view.hand.reduce((sum, c) => sum + winChance(c, [], view, k, view.handSize), 0) + unseen;
}

function chooseBid(view: PlayerView, level: BotLevel, k: Knowledge, rng: () => number, persona: Persona = {}): number {
  const { tricks } = view;
  // Calibrated against simulated bot games: the raw per-card estimate is
  // cautious, and a fair share of the round's tricks tends to come your way anyway.
  const share = tricks / playerCount(view);
  let est = Math.max(0, CAL.a * estimateTricks(view, k) + CAL.b * share + CAL.c);
  if (level === 'hard') {
    // Read the table: if the others already claim more tricks than exist, tricks will be scarce.
    const others = view.players.filter((p) => p.bid !== null && p.id !== view.you);
    const claimed = others.reduce((a, p) => a + (p.bid ?? 0), 0);
    const expectedOthers = (tricks * others.length) / playerCount(view);
    if (others.length > 0) est += Math.max(-0.5, Math.min(0.5, (expectedOthers - claimed) * 0.25));
  }
  est += persona.nerve ?? 0;
  let bid = persona.zero ? 0 : Math.round(Math.max(0, est));
  if (level === 'easy' && !persona.zero) {
    const r = rng();
    if (r < 0.3) bid -= 1;
    else if (r > 0.75) bid += 1;
  }
  return allowedBid(view, Math.max(0, Math.min(tricks, bid)), est);
}

/** The nearest bid the "bids can't add up" rule allows. */
function allowedBid(view: PlayerView, bid: number, est: number): number {
  if (bid !== forbiddenBid(view)) return bid;
  const down = bid - 1;
  const up = bid + 1;
  if (down < 0) return up;
  if (up > view.tricks) return down;
  return est >= bid ? up : down;
}

function forbiddenBid(view: PlayerView): number | null {
  if (!view.config.forbidBidSumEqualsHandSize) return null;
  const placed = view.players.filter((p) => p.bid !== null);
  if (placed.length !== view.players.length - 1) return null;
  return view.tricks - placed.reduce((a, p) => a + (p.bid ?? 0), 0);
}

// ---- playing --------------------------------------------------------------------------------

/** How "expensive" a card is to spend: Sorcerers and high trumps are worth keeping. */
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
  const need = (me?.playBid ?? me?.bid ?? 0) - (me?.tricksWon ?? 0);
  const tricksLeft = Math.ceil(view.hand.length / cardsPerTrick(view.config));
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

// ---- looking ahead ----------------------------------------------------------------------------
// The bot imagines many possible deals of the cards it cannot see (consistent with everything it has seen), plays
// the round out with a simple policy for everyone, and picks what turns out best on average (see sim.ts). It counts
// in the real scoring of the round, so side bets, teams and chaos are played for what they are worth.

/** What a round is worth to this bot: its own points, its partner's, and whatever its persona cares about. */
function utility(view: PlayerView, persona: Persona, relative = 0): Utility {
  const n = view.players.length;
  const me = view.players.findIndex((p) => p.id === view.you);
  const mine = view.players[me]!;
  const weight = view.players.map((p, s) => {
    if (s === me) return 1;
    if (mine.team !== null && p.team === mine.team) return 1;
    return persona.cares?.[p.id] ?? -relative / Math.max(1, n - 1);
  });
  const { extra } = persona;
  return (points, won, bids) => {
    let u = extra ? extra(bids[me]!, won[me]!) : 0;
    for (let s = 0; s < n; s++) u += weight[s]! * points[s]!;
    return u;
  };
}

function lookahead(view: PlayerView, seen: readonly Card[], rng: () => number, budget: number, persona: Persona): string {
  const world = new Imagined(view, seen, rng);
  const legal = view.hand.filter((c) => view.legalCardIds.includes(c.id));
  const samples = Math.max(4, Math.floor(budget / legal.length));
  const totals = legal.map(() => 0);
  const cards = legal.map((c) => world.indexOf(c));
  const goal = view.players.map((p) => p.playBid ?? p.bid ?? 0);
  const bids = view.players.map((p) => p.bid ?? 0);
  const worth = utility(view, persona);
  const won: number[] = [];
  const points: number[] = [];
  for (let s = 0; s < samples; s++) {
    world.deal();
    for (let i = 0; i < cards.length; i++) {
      world.play(goal, cards[i]!, won);
      totals[i]! += worth(world.points(bids, won, view.mySideBet, points), won, bids);
    }
  }
  const trump = view.trump.suit;
  let best = 0;
  for (let i = 1; i < legal.length; i++) {
    const d = totals[i]! - totals[best]!;
    if (d > 0 || (d === 0 && value(legal[i]!, trump) < value(legal[best]!, trump))) best = i;
  }
  return legal[best]!.id;
}

/** How many tricks each deck card is worth in a fresh hand this round, to guess the bids of players still to bid. */
class BidGuess {
  private readonly worth: number[];
  private readonly base: number;
  private readonly tricks: number;
  constructor(world: Imagined, view: PlayerView, k: Knowledge) {
    this.tricks = view.tricks;
    this.worth = world.deck.map((c) => CAL.a * winChance(c, [], view, k, view.handSize));
    this.base = (CAL.b * view.tricks) / playerCount(view) + CAL.c;
  }
  of(hand: readonly number[]): number {
    let est = this.base;
    for (const c of hand) est += this.worth[c]!;
    return Math.max(0, Math.min(this.tricks, Math.round(est)));
  }
}

/** The bids of this imagined deal: those on the table, and a guess for whoever still has to bid. */
function fillBids(view: PlayerView, world: Imagined, guess: BidGuess, mine: number | null): number[] {
  return view.players.map((p, s) => (s === world.me && mine !== null ? mine : (p.bid ?? guess.of(world.hands[s]!))));
}

/** Tries the bids around its estimate on the same imagined deals and takes the best. */
function sharpBid(view: PlayerView, persona: Persona, k: Knowledge, rng: () => number): number {
  const world = new Imagined(view, [], rng);
  const guess = new BidGuess(world, view, k);
  const est = Math.max(0, CAL.a * estimateTricks(view, k) + (CAL.b * view.tricks) / playerCount(view) + CAL.c) + (persona.nerve ?? 0);
  const mid = Math.max(0, Math.min(view.tricks, Math.round(est)));
  const forbidden = forbiddenBid(view);
  const options = [mid - 2, mid - 1, mid, mid + 1, mid + 2].filter((b) => b >= 0 && b <= view.tricks && b !== forbidden);
  const totals = options.map(() => 0);
  const worth = utility(view, persona);
  const won: number[] = [];
  const points: number[] = [];
  for (let s = 0; s < persona.sharp!; s++) {
    world.deal();
    const bids = fillBids(view, world, guess, 0);
    options.forEach((b, i) => {
      bids[world.me] = b;
      world.play(world.playedBy(bids), null, won);
      totals[i]! += worth(world.points(bids, won, null, points), won, bids);
    });
  }
  let best = 0;
  for (let i = 1; i < options.length; i++) if (totals[i]! > totals[best]!) best = i;
  return options[best]!;
}

/** Side bets (EX5): the bet that pays best on average over the imagined deals, if it pays at all. */
function chooseSideBet(view: PlayerView, level: BotLevel, bid: number, k: Knowledge, rng: () => number, persona: Persona): SideBet | null {
  if (level === 'easy') {
    // Now and then, on somebody who has already bid, taking their word for it.
    const done = view.players.filter((p) => p.id !== view.you && p.bid !== null);
    const p = done[Math.floor(rng() * done.length)];
    return p && rng() < 0.35 ? { target: p.id, tricks: p.bid! } : null;
  }
  const world = new Imagined(view, [], rng);
  const guess = new BidGuess(world, view, k);
  const samples = level === 'hard' ? 160 : 50;
  const n = playerCount(view);
  // all[seat][tricks]: how often that seat won that many.
  const all = view.players.map(() => new Array<number>(view.tricks + 1).fill(0));
  const won: number[] = [];
  for (let i = 0; i < samples; i++) {
    world.deal();
    const bids = fillBids(view, world, guess, bid);
    world.play(world.playedBy(bids), null, won);
    for (let s = 0; s < n; s++) {
      all[s]![won[s]!]!++;
    }
  }
  let best: SideBet | null = null;
  // A bet has to be clearly good; a guess about cards you can't see is worth less than it looks.
  let bestValue = 3 * samples;
  view.players.forEach((p, s) => {
    if (s === world.me || (persona.cares?.[p.id] ?? 0) > 0) return;
    for (let t = 0; t <= view.tricks; t++) {
      let v = 0;
      for (let w = 0; w <= view.tricks; w++) {
        v += all[s]![w]! * scoreSideBet(t, w);
      }
      if (v > bestValue) {
        bestValue = v;
        best = { target: p.id, tricks: t };
      }
    }
  });
  return best;
}

/** Double-edged sword (EX7): change a bid only when that helps this bot more than it helps the others. */
function chooseAdjust(view: PlayerView, level: BotLevel, k: Knowledge, rng: () => number, persona: Persona): BotMove {
  if (level === 'easy') return { type: 'skipAdjust' };
  const world = new Imagined(view, [], rng);
  void k;
  const options: { target: PlayerId; seat: number; delta: number }[] = [];
  view.players.forEach((p, seat) => {
    for (const delta of [-2, -1, 1, 2]) if (!adjustRefused(view, p.id, delta)) options.push({ target: p.id, seat, delta });
  });
  if (options.length === 0) return { type: 'skipAdjust' };
  const samples = level === 'hard' ? 120 : 40;
  const totals = options.map(() => 0);
  let stay = 0;
  const worth = utility(view, persona, 1);
  const won: number[] = [];
  const points: number[] = [];
  const bids = view.players.map((p) => p.bid ?? 0);
  const tryOut = () => {
    world.play(world.playedBy(bids), null, won);
    return worth(world.points(bids, won, view.mySideBet, points), won, bids);
  };
  const own = ownShift(view.config);
  for (let s = 0; s < samples; s++) {
    world.deal();
    stay += tryOut();
    options.forEach((o, i) => {
      bids[o.seat]! += o.delta;
      bids[world.me]! += own * o.delta;
      totals[i]! += tryOut();
      bids[o.seat]! -= o.delta;
      bids[world.me]! -= own * o.delta;
    });
  }
  let best = -1;
  let bestValue = stay + 3 * samples; // clearly better than leaving things as they are
  totals.forEach((t, i) => {
    if (t > bestValue) {
      bestValue = t;
      best = i;
    }
  });
  const o = options[best];
  return o ? { type: 'adjustBid', target: o.target, delta: o.delta } : { type: 'skipAdjust' };
}
