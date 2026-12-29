// Playtest metrics (X03, design notes §9): what to measure to compare decks and player counts.
// Pure functions over a finished (or running) game. No names: players are identified by seat.

import { tricksInRound } from './config.ts';
import { trickWinnerIndex } from './rules.ts';
import type { CompletedTrick, GameState, RoundResult, Suit } from './types.ts';

/** How a trick was won: by a Sorcerer, by a trump, by the led colour, or (all Jesters) by the first Jester. */
export type TrickWinKind = 'wizard' | 'trump' | 'lead' | 'jester';
export type TrickWins = Record<TrickWinKind, number>;

export function classifyTrick(trick: CompletedTrick, trump: Suit | null): TrickWinKind {
  const { card } = trick.cards[trickWinnerIndex(trick.cards, trump)]!;
  if (card.kind === 'wizard') return 'wizard';
  if (card.kind === 'jester') return 'jester';
  return trump !== null && card.suit === trump ? 'trump' : 'lead';
}

export function countTrickWins(tricks: readonly CompletedTrick[], trump: Suit | null): TrickWins {
  const wins: TrickWins = { wizard: 0, trump: 0, lead: 0, jester: 0 };
  for (const t of tricks) wins[classifyTrick(t, trump)] += 1;
  return wins;
}

export type BidBuckets = { zero: number; one: number; twoPlus: number };

export type GameMetrics = {
  players: number;
  mode: string;
  preset: string;
  deckSize: number;
  rounds: number;
  modifiers: string[];
  /** Bid distribution overall and by the round's tricks (index = tricks). */
  bids: BidBuckets;
  bidsByHand: (BidBuckets | null)[];
  /** Exact-bid hit rate, overall and for zero bids. Under chaos a bid is judged on its holder's tricks. */
  exact: number;
  bidCount: number;
  zeroExact: number;
  zeroBids: number;
  trickWins: TrickWins;
  /** Final scores by seat, their spread and standard deviation, and how often the lead changed hands. */
  finalScores: number[];
  scoreSpread: number;
  scoreStdDev: number;
  leaderChanges: number;
  winnerSeat: number | null;
};

/** The tricks this bid was played for: the bidder's own, or under chaos those of the player holding the cards. */
function tricksForBid(r: RoundResult, bidder: string): number {
  const holder = r.handFrom ? Object.keys(r.handFrom).find((h) => r.handFrom![h] === bidder) : undefined;
  return r.tricksWon[holder ?? bidder] ?? 0;
}

export function gameMetrics(state: GameState): GameMetrics {
  const ids = state.players.map((p) => p.id);
  const bids: BidBuckets = { zero: 0, one: 0, twoPlus: 0 };
  const bidsByHand: (BidBuckets | null)[] = [];
  let exact = 0;
  let bidCount = 0;
  let zeroExact = 0;
  let zeroBids = 0;
  const trickWins: TrickWins = { wizard: 0, trump: 0, lead: 0, jester: 0 };
  let leader: string | null = null;
  let leaderChanges = 0;

  for (const r of state.history) {
    const bucket = (bidsByHand[tricksInRound(state.config, r.round)] ??= { zero: 0, one: 0, twoPlus: 0 });
    for (const id of ids) {
      const bid = r.bids[id] ?? 0;
      const key = bid === 0 ? 'zero' : bid === 1 ? 'one' : 'twoPlus';
      bids[key] += 1;
      bucket[key] += 1;
      const hit = tricksForBid(r, id) === bid;
      bidCount += 1;
      if (hit) exact += 1;
      if (bid === 0) {
        zeroBids += 1;
        if (hit) zeroExact += 1;
      }
    }
    for (const k of Object.keys(trickWins) as TrickWinKind[]) trickWins[k] += r.trickWins?.[k] ?? 0;
    // Leader after this round (ties keep the previous leader).
    const best = Math.max(...ids.map((id) => r.totals[id] ?? 0));
    const top = ids.filter((id) => r.totals[id] === best);
    if (leader === null) leader = top[0]!;
    else if (!top.includes(leader)) {
      leader = top[0]!;
      leaderChanges += 1;
    }
  }

  const finalScores = ids.map((id) => state.scores[id] ?? 0);
  const mean = finalScores.reduce((a, b) => a + b, 0) / Math.max(1, finalScores.length);
  const variance = finalScores.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, finalScores.length);
  const winner = state.phase === 'gameOver' ? (state.duel?.winner ?? ids[finalScores.indexOf(Math.max(...finalScores))]!) : null;
  const m = state.config.modifiers;
  return {
    players: ids.length,
    mode: state.config.mode,
    preset: state.config.preset,
    deckSize: state.config.deckSize,
    rounds: state.config.rounds,
    modifiers: m ? Object.entries(m).filter(([, on]) => on).map(([k]) => k) : [],
    bids,
    bidsByHand,
    exact,
    bidCount,
    zeroExact,
    zeroBids,
    trickWins,
    finalScores,
    scoreSpread: Math.max(...finalScores) - Math.min(...finalScores),
    scoreStdDev: Math.round(Math.sqrt(variance) * 10) / 10,
    leaderChanges,
    winnerSeat: winner === null ? null : ids.indexOf(winner),
  };
}

/** Averages over several games of one configuration, for the balance comparison. */
export type MetricsSummary = {
  games: number;
  bidShares: BidBuckets;
  exactRate: number;
  zeroExactRate: number;
  trickShares: TrickWins;
  avgSpread: number;
  avgLeaderChanges: number;
};

export function summarizeMetrics(games: readonly GameMetrics[]): MetricsSummary {
  const sum = (f: (g: GameMetrics) => number) => games.reduce((a, g) => a + f(g), 0);
  const bidsTotal = sum((g) => g.bids.zero + g.bids.one + g.bids.twoPlus) || 1;
  const tricksTotal = sum((g) => g.trickWins.wizard + g.trickWins.trump + g.trickWins.lead + g.trickWins.jester) || 1;
  const share = (n: number, of: number) => Math.round((n / of) * 1000) / 1000;
  const n = Math.max(1, games.length);
  return {
    games: games.length,
    bidShares: { zero: share(sum((g) => g.bids.zero), bidsTotal), one: share(sum((g) => g.bids.one), bidsTotal), twoPlus: share(sum((g) => g.bids.twoPlus), bidsTotal) },
    exactRate: share(sum((g) => g.exact), sum((g) => g.bidCount) || 1),
    zeroExactRate: share(sum((g) => g.zeroExact), sum((g) => g.zeroBids) || 1),
    trickShares: {
      wizard: share(sum((g) => g.trickWins.wizard), tricksTotal),
      trump: share(sum((g) => g.trickWins.trump), tricksTotal),
      lead: share(sum((g) => g.trickWins.lead), tricksTotal),
      jester: share(sum((g) => g.trickWins.jester), tricksTotal),
    },
    avgSpread: Math.round(sum((g) => g.scoreSpread) / n),
    avgLeaderChanges: Math.round((sum((g) => g.leaderChanges) / n) * 10) / 10,
  };
}
