// Fast play-outs: "deal the cards I can't see at random, play the round to its end, what happens?"
// Bots ask this hundreds of times per move, so cards are small integers here and nothing is copied.
// Everything comes from a PlayerView: a bot never knows more than a player in its seat.

import { cardsPerTrick } from './config.ts';
import { createDeck, deckSuits } from './deck.ts';
import { chaosScores, scoreSideBet } from './game.ts';
import { scoreForRound } from './rules.ts';
import type { Card, SideBet } from './types.ts';
import type { PlayerView } from './view.ts';

const WIZARD = -1;
const JESTER = -2;

/** What the simulated round is worth to the bot, given everyone's points for the round (by seat). */
export type Utility = (points: readonly number[], won: readonly number[], bids: readonly number[]) => number;

/** One round as seen from a seat, ready to be played out many times. */
export class Imagined {
  readonly n: number;
  readonly me: number;
  /** So many cards make a trick: one from everybody, or two with stacked decks. */
  private readonly full: number;
  /** Every card of the deck: suit index (or WIZARD / JESTER), rank, and how costly it is to spend. */
  private readonly suit: Int8Array;
  private readonly rank: Uint8Array;
  private readonly cost: Int16Array;
  private readonly index = new Map<string, number>();
  private readonly trump: number;
  private readonly mayTrump: boolean;
  private readonly afterWizard: boolean;
  /** Cards nobody has shown this bot. */
  private readonly unseen: number[];
  /** Per seat: cards known to be there, and how many more it holds. */
  private readonly known: number[][];
  private readonly missing: number[];
  private readonly chaos: boolean;
  readonly deck: readonly Card[];
  readonly view: PlayerView;
  private readonly rng: () => number;
  /** The hands of the current sample, by the seat that was dealt them. */
  readonly hands: number[][];

  constructor(view: PlayerView, seen: readonly Card[], rng: () => number) {
    this.view = view;
    this.rng = rng;
    this.n = view.players.length;
    this.full = this.n * cardsPerTrick(view.config);
    this.me = view.players.findIndex((p) => p.id === view.you);
    const deck = createDeck(view.config.deck);
    // A card that isn't in the deck (the Crown of the Road, D-157) joins it once this bot has seen it.
    const met = [...view.hand, ...seen, ...view.currentTrick.map((p) => p.card), ...Object.values(view.othersHidden ?? {}).flat()];
    for (const c of met) if (!deck.some((d) => d.id === c.id)) deck.push(c);
    this.deck = deck;
    const suits = deckSuits(view.config.deck);
    this.trump = view.trump.suit ? suits.indexOf(view.trump.suit) : -9;
    this.mayTrump = view.config.mayTrumpInsteadOfFollowing;
    this.afterWizard = view.config.colourAfterWizardLead;
    this.suit = new Int8Array(deck.length);
    this.rank = new Uint8Array(deck.length);
    this.cost = new Int16Array(deck.length);
    deck.forEach((c, i) => {
      this.index.set(c.id, i);
      this.suit[i] = c.kind === 'number' ? suits.indexOf(c.suit) : c.kind === 'wizard' ? WIZARD : JESTER;
      this.rank[i] = c.kind === 'number' ? c.rank : 0;
      this.cost[i] = c.kind === 'wizard' ? 1000 : c.kind === 'jester' ? -1 : c.rank + (this.suit[i] === this.trump ? 100 : 0);
    });
    const ix = (cs: readonly Card[]) => cs.map((c) => this.index.get(c.id)!);
    this.known = view.players.map((p, i) => (i === this.me ? ix(view.hand) : ix(view.othersHidden?.[p.id] ?? [])));
    this.missing = view.players.map((p, i) => Math.max(0, p.handCount - this.known[i]!.length));
    const out = new Set<number>([...this.known.flat(), ...ix(seen), ...ix(view.currentTrick.map((p) => p.card))]);
    if (view.trump.card) out.add(this.index.get(view.trump.card.id)!);
    this.unseen = deck.map((_, i) => i).filter((i) => !out.has(i));
    this.chaos = !!view.config.modifiers?.chaos;
    this.hands = view.players.map(() => []);
  }

  indexOf(card: Card): number {
    return this.index.get(card.id)!;
  }

  /** Deals the unseen cards at random: a new possible world. */
  deal(): void {
    const { unseen, rng } = this;
    let need = 0;
    for (const m of this.missing) need += m;
    // Only as much shuffling as there are cards to hand out.
    for (let i = 0; i < need && i < unseen.length; i++) {
      const j = i + Math.floor(rng() * (unseen.length - i));
      const t = unseen[i]!;
      unseen[i] = unseen[j]!;
      unseen[j] = t;
    }
    let at = 0;
    for (let s = 0; s < this.n; s++) {
      const h = this.hands[s]!;
      const k = this.known[s]!;
      h.length = 0;
      for (let i = 0; i < k.length; i++) h.push(k[i]!);
      for (let i = 0; i < this.missing[s]!; i++) h.push(unseen[at++]!);
    }
  }

  /**
   * Plays the current sample to the end of the round. Everyone follows the same simple policy: win tricks
   * cheaply while short of their bid, then get rid of dangerous cards.
   * `first`: the card this bot plays now (during play); otherwise the round starts with the leader.
   * `bids`: by the seat that plays for them. Returns the tricks won, by seat.
   */
  play(bids: readonly number[], first: number | null, won: number[]): number[] {
    const { n, suit, rank, trump, view } = this;
    const hands = this.scratch;
    // During the bids under chaos, seat i will play the cards dealt to seat i − 1.
    const pass = this.chaos && view.phase !== 'playing' ? n - 1 : 0;
    let left = 0;
    for (let s = 0; s < n; s++) {
      const from = this.hands[(s + pass) % n]!;
      const h = hands[s]!;
      h.length = 0;
      for (let i = 0; i < from.length; i++) h.push(from[i]!);
      won[s] = view.players[s]!.tricksWon;
      left += h.length;
    }
    // The trick on the table.
    let count = 0;
    let best = -1; // card winning so far
    let bestSeat = -1;
    let led = -1; // suit of the first number card
    let free = false; // official rules: after a Sorcerer lead nobody has to follow
    let seat: number;
    const put = (s: number, c: number) => {
      const cs = suit[c]!;
      if (best < 0) {
        best = c;
        bestSeat = s;
      } else if (this.beats(c, best)) {
        best = c;
        bestSeat = s;
      }
      if (led < 0) {
        if (cs >= 0) led = cs;
        else if (cs === WIZARD && !this.afterWizard) free = true;
      }
      count++;
    };
    for (const p of view.currentTrick) put(view.players.findIndex((q) => q.id === p.playerId), this.index.get(p.card.id)!);
    if (first !== null) {
      seat = this.me;
      const h = hands[seat]!;
      h.splice(h.indexOf(first), 1);
      left--;
      put(seat, first);
      seat = (seat + 1) % n;
    } else if (view.phase === 'playing') seat = view.players.findIndex((p) => p.id === view.currentPlayer);
    else seat = (view.players.findIndex((p) => p.isDealer) + 1) % n;

    for (;;) {
      if (count === this.full) {
        won[bestSeat]!++;
        seat = bestSeat;
        count = 0;
        best = -1;
        bestSeat = -1;
        led = -1;
        free = false;
        if (left === 0) return won;
      }
      const h = hands[seat]!;
      const want = bids[seat]! > won[seat]!;
      // Must follow if possible.
      let follow = -1;
      if (led >= 0 && !free) for (let i = 0; i < h.length; i++) if (suit[h[i]!] === led) { follow = led; break; }
      let pick = -1;
      let pickCost = 0;
      let low = -1;
      let lowCost = 9999;
      for (let i = 0; i < h.length; i++) {
        const c = h[i]!;
        const cs = suit[c]!;
        if (follow >= 0 && cs >= 0 && cs !== follow && !(this.mayTrump && cs === trump)) continue;
        const v = this.cost[c]!;
        if (v < lowCost) {
          lowCost = v;
          low = i;
        }
        if (count === 0) {
          // Leading: the best card if tricks are wanted, else the lowest.
          if (want && (pick < 0 || v >= pickCost)) { pick = i; pickCost = v; }
        } else {
          const wins = this.beats(c, best);
          if (want ? wins && (pick < 0 || v < pickCost) : !wins && (pick < 0 || v >= pickCost)) { pick = i; pickCost = v; }
        }
      }
      if (pick < 0) pick = low;
      const c = h[pick]!;
      h[pick] = h[h.length - 1]!;
      h.length--;
      left--;
      put(seat, c);
      seat = seat + 1 === n ? 0 : seat + 1;
      void rank;
    }
  }
  private readonly scratchHands: number[][] = [];
  private get scratch(): number[][] {
    while (this.scratchHands.length < this.n) this.scratchHands.push([]);
    return this.scratchHands;
  }

  /** Does card c, played later, beat the card that is winning the trick? */
  private beats(c: number, best: number): boolean {
    const a = this.suit[c]!;
    const b = this.suit[best]!;
    if (b === WIZARD || a === JESTER) return false;
    if (a === WIZARD || b === JESTER) return true;
    if (a === b) return this.rank[c]! > this.rank[best]!;
    return a === this.trump;
  }

  /**
   * Everyone's points for a round, by seat. `bids` by the seat that made them, `won` by the seat that played.
   * `bet`: this bot's own side bet (the others' are secret).
   */
  points(bids: readonly number[], won: readonly number[], bet: SideBet | null, out: number[]): number[] {
    const { n } = this;
    if (this.chaos) {
      for (let s = 0; s < n; s++) out[s] = 0;
      for (let bidder = 0; bidder < n; bidder++) {
        const holder = (bidder + 1) % n;
        const r = chaosScores(bids[bidder]!, won[holder]!);
        out[bidder]! += r.bidder;
        out[holder]! += r.holder;
      }
    } else for (let s = 0; s < n; s++) out[s] = scoreForRound(bids[s]!, won[s]!);
    if (bet) {
      const target = this.view.players.findIndex((p) => p.id === bet.target);
      out[this.me]! += scoreSideBet(bet.tricks, won[target]!);
    }
    return out;
  }

  /** Bids by the seat that plays for them, from bids by the seat that made them. */
  playedBy(bids: readonly number[]): number[] {
    return this.chaos ? bids.map((_, s) => bids[(s + this.n - 1) % this.n]!) : bids.slice();
  }
}
