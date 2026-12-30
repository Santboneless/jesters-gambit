// A judge for the bots' moves that does not think like them (TEST-30). It knows what an attentive person in that seat knows:
// the own hand, every card played this round, who could not follow which colour, under chaos the hand they gave away, and
// the bids (a hand that fits its owner's bid is imagined more often). It deals the hidden cards anew many times and plays the
// rest of the round out for every possible move, once with the bots' simple policy (sim.ts) and once with one of its own.
import { Imagined, cardsInRound, createDeck, deckSuits, ledSuit, rawTrickEstimate } from '@wizard/game-engine';
import type { BotMove, Card, GameState, PlayerId, PlayerView, SideBet, Suit } from '@wizard/game-engine';

const LAMBDA = 0.7;

export type Verdict = {
  /** Points a round lost on average against the best move, measured on other deals than those the best was chosen on. */
  cost: number;
  /** Its uncertainty (one standard error). */
  se: number;
  /** The same under each way to play the round out: they should agree. */
  each: [number, number];
  best: number;
  /** Mean points of every option. */
  mean: number[];
};

/** Who has shown that they have none of a colour, by seat. */
export function shownVoids(s: GameState): Set<Suit>[] {
  const out = s.players.map(() => new Set<Suit>());
  const seat = new Map(s.players.map((p, i) => [p.id, i]));
  const trump = s.trump.suit;
  for (const trick of [...s.completedTricks.map((t) => t.cards), s.currentTrick]) {
    trick.forEach((p, i) => {
      const led = ledSuit(trick.slice(0, i), s.config.colourAfterWizardLead);
      if (!led || p.card.kind !== 'number' || p.card.suit === led) return;
      if (s.config.mayTrumpInsteadOfFollowing && p.card.suit === trump) return; // allowed anyway: says nothing
      out[seat.get(p.playerId)!]!.add(led);
    });
  }
  return out;
}

export class Judge {
  readonly view: PlayerView;
  readonly sim: Imagined;
  readonly n: number;
  readonly me: number;
  readonly deck: readonly Card[];
  private readonly suit: number[];
  private readonly rank: number[];
  private readonly cost: number[];
  private readonly trump: number;
  private readonly known: number[][];
  private readonly missing: number[];
  private readonly unseen: number[];
  private readonly voids: Set<number>[];
  private readonly worth: number[];
  private readonly base: number;
  /** By the seat that holds the cards: the bid that was made on them, and what they were worth that are already played. */
  private readonly bidOn: (number | null)[];
  private readonly spent: number[];
  private readonly pass: number;
  private readonly rng: () => number;
  private readonly high: number;

  constructor(s: GameState, view: PlayerView, rng: () => number) {
    this.view = view;
    this.rng = rng;
    this.n = view.players.length;
    this.me = view.players.findIndex((p) => p.id === view.you);
    const seen = s.completedTricks.flatMap((t) => t.cards.map((p) => p.card));
    this.sim = new Imagined(view, seen, rng);
    this.deck = this.sim.deck;
    const suits = deckSuits(view.config.deck);
    this.trump = view.trump.suit ? suits.indexOf(view.trump.suit) : -9;
    this.suit = this.deck.map((c) => (c.kind === 'number' ? suits.indexOf(c.suit) : c.kind === 'wizard' ? -1 : -2));
    this.rank = this.deck.map((c) => (c.kind === 'number' ? c.rank : 0));
    this.cost = this.deck.map((c, i) => (c.kind === 'wizard' ? 1000 : c.kind === 'jester' ? -1 : c.rank + (this.suit[i] === this.trump ? 100 : 0)));
    this.high = Math.ceil(view.config.deck.maxRank * 0.8);
    const ix = (cs: readonly Card[]) => cs.map((c) => this.sim.indexOf(c));
    this.known = view.players.map((p, i) => (i === this.me ? ix(view.hand) : ix(view.othersHidden?.[p.id] ?? [])));
    const next = (this.me + 1) % this.n;
    // Chaos: the hand you gave away is no secret to you.
    if (s.phase === 'playing' && s.handFrom?.[view.players[next]!.id] === view.you) this.known[next] = ix(s.hands[view.players[next]!.id]!);
    this.missing = view.players.map((p, i) => p.handCount - this.known[i]!.length);
    const out = new Set([...this.known.flat(), ...ix(seen), ...ix(view.currentTrick.map((p) => p.card))]);
    if (view.trump.card) out.add(this.sim.indexOf(view.trump.card));
    this.unseen = this.deck.map((_, i) => i).filter((i) => !out.has(i));
    this.voids = shownVoids(s).map((v) => new Set([...v].map((x) => suits.indexOf(x))));
    const blank = { ...view, hiddenCount: 0, othersHidden: {}, currentTrick: [] };
    this.worth = this.deck.map((c) => 1.4 * rawTrickEstimate({ ...blank, hand: [c] }));
    this.base = (0.6 * view.handSize) / this.n - 0.7;
    this.pass = view.config.modifiers?.chaos && view.phase !== 'playing' ? this.n - 1 : 0;
    this.bidOn = view.players.map((p, i) => {
      if (i === this.me) return null;
      const from = p.holdsHandOf ?? p.id;
      return view.originalBids[from] ?? view.players.find((q) => q.id === from)!.bid;
    });
    this.spent = view.players.map((p) => [...s.completedTricks.flatMap((t) => t.cards), ...s.currentTrick].filter((c) => c.playerId === p.id).reduce((a, c) => a + this.worth[this.sim.indexOf(c.card)]!, 0));
  }

  private ok(seat: number, card: number): boolean {
    return !this.voids[seat]!.has(this.suit[card]!);
  }

  /** One possible world, into `hands`. False if it does not fit what the players have shown. */
  private dealInto(hands: number[][]): boolean {
    const { unseen, rng } = this;
    for (let i = unseen.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = unseen[i]!; unseen[i] = unseen[j]!; unseen[j] = t;
    }
    const owner: number[] = [];
    this.missing.forEach((m, s) => { for (let i = 0; i < m; i++) owner.push(s); });
    for (let i = 0; i < owner.length; i++) {
      if (this.ok(owner[i]!, unseen[i]!)) continue;
      let done = false;
      for (let tries = 0; tries < 60 && !done; tries++) {
        const j = Math.floor(rng() * unseen.length);
        if (!this.ok(owner[i]!, unseen[j]!) || (j < owner.length && !this.ok(owner[j]!, unseen[i]!))) continue;
        const t = unseen[i]!; unseen[i] = unseen[j]!; unseen[j] = t;
        done = true;
      }
      if (!done) return false;
    }
    let at = 0;
    for (let s = 0; s < this.n; s++) {
      const h = hands[s]!;
      h.length = 0;
      for (const c of this.known[s]!) h.push(c);
      for (let i = 0; i < this.missing[s]!; i++) h.push(unseen[at++]!);
    }
    return true;
  }

  guess(hand: readonly number[]): number {
    let e = this.base;
    for (const c of hand) e += this.worth[c]!;
    return e;
  }

  private readonly tries = Array.from({ length: 4 }, () => [] as number[][]);
  /** A world that fits the bids, too: one of four, drawn by how well it fits. */
  world(): number[][] {
    const weight: number[] = [];
    for (let k = 0; k < 4; k++) {
      const hands = (this.tries[k] ??= []);
      while (hands.length < this.n) hands.push([]);
      for (let a = 0; a < 20 && !this.dealInto(hands); a++);
      let off = 0;
      for (let s = 0; s < this.n; s++) {
        const bid = this.bidOn[s];
        if (bid === null || bid === undefined) continue;
        off += Math.max(0, Math.abs(this.guess(hands[s]!) + this.spent[s]! - bid) - 0.5);
      }
      weight.push(Math.exp(-LAMBDA * off));
    }
    let r = this.rng() * weight.reduce((a, b) => a + b, 0);
    let k = 0;
    while (k < 3 && (r -= weight[k]!) > 0) k++;
    const hands = this.tries[k]!;
    for (let s = 0; s < this.n; s++) { const h = this.sim.hands[s]!; h.length = 0; for (const c of hands[s]!) h.push(c); }
    return this.sim.hands;
  }

  /** The hidden cards of this world as real cards, by seat. */
  asCards(): Card[][] {
    return this.sim.hands.map((h) => h.map((c) => this.deck[c]!));
  }

  private beats(c: number, best: number): boolean {
    const a = this.suit[c]!; const b = this.suit[best]!;
    if (b === -1 || a === -2) return false;
    if (a === -1 || b === -2) return true;
    return a === b ? this.rank[c]! > this.rank[best]! : a === this.trump;
  }

  /** Plays the world to its end the way a careful person would: Sorcerers are kept for the tricks that are needed. */
  playMine(goal: readonly number[], first: number | null, won: number[]): number[] {
    const { n, suit, rank, view, trump, high } = this;
    const hands = view.players.map((_, s) => this.sim.hands[(s + this.pass) % n]!.slice());
    view.players.forEach((p, s) => (won[s] = p.tricksWon));
    const afterWizard = view.config.colourAfterWizardLead;
    const mayTrump = view.config.mayTrumpInsteadOfFollowing;
    let count = 0; let best = -1; let bestSeat = -1; let led = -1; let free = false;
    const put = (s: number, c: number) => {
      if (best < 0 || this.beats(c, best)) { best = c; bestSeat = s; }
      if (led < 0) { if (suit[c]! >= 0) led = suit[c]!; else if (suit[c] === -1 && !afterWizard) free = true; }
      count++;
    };
    for (const p of view.currentTrick) put(view.players.findIndex((q) => q.id === p.playerId), this.sim.indexOf(p.card));
    let seat = view.phase === 'playing' ? this.me : (view.players.findIndex((p) => p.isDealer) + 1) % n;
    if (first !== null) { hands[seat]!.splice(hands[seat]!.indexOf(first), 1); put(seat, first); seat = (seat + 1) % n; }
    for (;;) {
      if (count === n) {
        won[bestSeat]!++;
        seat = bestSeat; count = 0; best = -1; bestSeat = -1; led = -1; free = false;
        if (hands.every((h) => h.length === 0)) return won;
      }
      const h = hands[seat]!;
      const need = goal[seat]! - won[seat]!;
      const follow = led >= 0 && !free && h.some((c) => suit[c] === led);
      const legal = follow ? h.filter((c) => suit[c]! < 0 || suit[c] === led || (mayTrump && suit[c] === trump)) : h;
      const by = (xs: number[], sign: number) => xs.reduce((a, b) => (sign * this.cost[b]! > sign * this.cost[a]! ? b : a));
      let c: number;
      if (legal.length === 1) c = legal[0]!;
      else {
        const wizards = h.filter((x) => suit[x] === -1).length;
        const all = need >= h.length;
        const numbers = legal.filter((x) => suit[x]! >= 0);
        const strong = (x: number) => (suit[x] === trump ? rank[x]! >= high - 2 : rank[x]! >= high && (led < 0 || suit[x] === led));
        if (count === 0) {
          if (need <= 0) c = numbers.length ? by(numbers, -1) : by(legal, -1);
          else if (all) c = by(legal, 1);
          else {
            const s = numbers.filter(strong);
            // Enough Sorcerers for what is missing: get rid of the rest first.
            c = wizards >= need ? by(numbers.length ? numbers : legal, -1) : s.length ? by(s, 1) : wizards ? by(legal, 1) : by(numbers.length ? numbers : legal, -1);
          }
        } else {
          const wins = legal.filter((x) => this.beats(x, best));
          const loses = legal.filter((x) => !this.beats(x, best));
          if (need <= 0) c = loses.length ? by(loses, 1) : count === n - 1 ? by(wins, 1) : by(wins, -1);
          else if (count === n - 1) c = wins.length ? by(wins, -1) : by(loses, -1);
          else {
            const s = wins.filter((x) => suit[x]! >= 0 && strong(x));
            const w = wins.filter((x) => suit[x] === -1);
            if (all) c = wins.length ? by(wins, 1) : by(loses, -1);
            else if (s.length) c = by(s, count === n - 2 ? -1 : 1);
            else if (w.length && (wizards > need || h.length - need <= 1)) c = w[0]!;
            else if (loses.length) { const l = loses.filter((x) => suit[x]! >= 0); c = by(l.length ? l : loses, -1); }
            else c = by(wins, -1);
          }
        }
      }
      h.splice(h.indexOf(c), 1);
      put(seat, c);
      seat = (seat + 1) % n;
    }
  }

  /** Points of this seat, and of its partner in teams. */
  private mine(points: readonly number[]): number {
    const team = this.view.players[this.me]!.team;
    let u = 0;
    this.view.players.forEach((p, s) => { if (s === this.me || (team !== null && p.team === team)) u += points[s]!; });
    return u;
  }

  private verdict(values: Float64Array[][], chosen: number, worlds: number): Verdict {
    const options = values.length;
    const half = worlds >> 1;
    const both = (o: number, w: number) => (values[o]![0]![w]! + values[o]![1]![w]!) / 2;
    const mean = (o: number, from: number, to: number) => { let a = 0; for (let w = from; w < to; w++) a += both(o, w); return a / (to - from); };
    const top = (from: number, to: number) => { let b = 0; let v = -1e9; for (let o = 0; o < options; o++) { const m = mean(o, from, to); if (m > v + 1e-9 || (Math.abs(m - v) < 1e-9 && o === chosen)) { v = m; b = o; } } return b; };
    const pick = [top(0, half), top(half, worlds)];
    const diffs: number[] = []; const each: [number, number] = [0, 0];
    for (let w = 0; w < worlds; w++) {
      const b = pick[w < half ? 1 : 0]!; // chosen on the other half
      diffs.push(both(b, w) - both(chosen, w));
      for (const k of [0, 1] as const) each[k] += (values[b]![k]![w]! - values[chosen]![k]![w]!) / worlds;
    }
    const cost = diffs.reduce((a, b) => a + b, 0) / worlds;
    const se = Math.sqrt(diffs.reduce((a, b) => a + (b - cost) ** 2, 0) / worlds / worlds);
    return { cost, se, each, best: top(0, worlds), mean: Array.from({ length: options }, (_, o) => mean(o, 0, worlds)) };
  }

  private table(options: number, worlds: number): Float64Array[][] {
    return Array.from({ length: options }, () => [new Float64Array(worlds), new Float64Array(worlds)]);
  }

  /** Every legal card. */
  cards(ids: readonly string[], chosen: string, worlds: number): Verdict {
    const { view, sim } = this;
    const cards = ids.map((id) => sim.indexOf(view.hand.find((c) => c.id === id)!));
    const goal = view.players.map((p) => p.playBid ?? p.bid ?? 0);
    const bids = view.players.map((p) => p.bid ?? 0);
    const v = this.table(ids.length, worlds);
    const won: number[] = []; const pts: number[] = [];
    for (let w = 0; w < worlds; w++) {
      this.world();
      cards.forEach((c, o) => {
        v[o]![0]![w] = this.mine(sim.points(bids, sim.play(goal, c, won), view.mySideBet, pts));
        v[o]![1]![w] = this.mine(sim.points(bids, this.playMine(goal, c, won), view.mySideBet, pts));
      });
    }
    return this.verdict(v, ids.indexOf(chosen), worlds);
  }

  /** The bids of this world: those on the table and a guess for the rest. */
  private bidsWith(mine: number): number[] {
    return this.view.players.map((p, s) => (s === this.me ? mine : (p.bid ?? this.guessBid(this.sim.hands[s]!))));
  }
  private guessBid(hand: readonly number[]): number {
    return Math.max(0, Math.min(this.view.handSize, Math.round(this.guess(hand))));
  }
  private run(bids: number[], k: number, won: number[]): number[] {
    const goal = this.sim.playedBy(bids);
    return k === 0 ? this.sim.play(goal, null, won) : this.playMine(goal, null, won);
  }

  bids(options: readonly number[], chosen: number, worlds: number): Verdict {
    const v = this.table(options.length, worlds);
    const won: number[] = []; const pts: number[] = [];
    for (let w = 0; w < worlds; w++) {
      this.world();
      options.forEach((b, o) => { for (const k of [0, 1]) { const bids = this.bidsWith(b); v[o]![k]![w] = this.mine(this.sim.points(bids, this.run(bids, k, won), null, pts)); } });
    }
    return this.verdict(v, options.indexOf(chosen), worlds);
  }

  /** How often a side bet comes true. */
  bet(bid: number, bet: SideBet, worlds: number): number {
    const t = this.view.players.findIndex((p) => p.id === bet.target);
    const won: number[] = [];
    let hit = 0;
    for (let w = 0; w < worlds; w++) { this.world(); for (const k of [0, 1]) if (this.run(this.bidsWith(bid), k, won)[t] === bet.tricks) hit += 0.5; }
    return hit / worlds;
  }

  /** The sword: option 0 is to leave the bids alone. Own points minus the average of the others. */
  pushes(options: readonly ({ target: PlayerId; delta: number } | null)[], chosen: number, worlds: number, own: number): { ahead: Verdict; points: Verdict } {
    const a = this.table(options.length, worlds); const p = this.table(options.length, worlds);
    const won: number[] = []; const pts: number[] = [];
    const team = this.view.players[this.me]!.team;
    for (let w = 0; w < worlds; w++) {
      this.world();
      options.forEach((o, i) => { for (const k of [0, 1]) {
        const bids = this.view.players.map((q) => q.bid ?? 0);
        if (o) { bids[this.view.players.findIndex((q) => q.id === o.target)]! += o.delta; bids[this.me]! += own * o.delta; }
        const x = this.sim.points(bids, this.run(bids, k, won), this.view.mySideBet, pts);
        const mine = this.mine(x);
        const others = this.view.players.filter((q, s) => s !== this.me && !(team !== null && q.team === team));
        p[i]![k]![w] = mine;
        a[i]![k]![w] = mine - others.reduce((t, q) => t + x[this.view.players.indexOf(q)]!, 0) / others.length;
      } });
    }
    return { ahead: this.verdict(a, chosen, worlds), points: this.verdict(p, chosen, worlds) };
  }
}

/** Every trump colour, each with the bid the hand is worth under it. */
export function judgeTrump(s: GameState, view: PlayerView, chosen: Suit, worlds: number, rng: () => number): Verdict {
  const suits = deckSuits(view.config.deck);
  const mean = suits.map((suit) => {
    const v = { ...view, phase: 'bidding' as const, trump: { ...view.trump, suit } };
    const j = new Judge({ ...s, trump: v.trump, phase: 'bidding' }, v, rng);
    const options = Array.from({ length: Math.min(view.handSize, 6) + 1 }, (_, i) => i);
    const r = j.bids(options, 0, worlds);
    return Math.max(...r.mean);
  });
  const best = mean.indexOf(Math.max(...mean));
  const cost = mean[best]! - mean[suits.indexOf(chosen)]!;
  return { cost, se: 0, each: [cost, cost], best, mean };
}
export const cardsNow = (s: GameState): number => cardsInRound(s.config, s.round);
export const fullDeck = (s: GameState): Card[] => createDeck(s.config.deck);
export type { BotMove };
