// The trick that decided a game (D-136). A pure function that goes by what everybody at the table saw: the cards that were
// played, the bids and the points.
//
// It asks of every trick: what if its winning card hadn't been there, and the next best had won? The rest of the game stays
// as it was. A trick stands out only if somebody else would have won the game then, and if a bid came true or broke in this
// very trick, so that there is something to see. If there is none, the game had no such trick, and nothing is said.

import { scoreSideBet } from './game.ts';
import { bidState, scoreForRound, trickWinnerIndex } from './rules.ts';
import type { Card, CompletedTrick, PlayerId, RoundResult, Suit } from './types.ts';
import type { PlayerView } from './view.ts';

/** The tricks of one round, as far as they were seen. One that wasn't leaves a hole. */
export type SeenRound = { round: number; trump: Suit | null; tricks: readonly (CompletedTrick | undefined)[] };

export type TurningPoint = {
  round: number;
  /** Which trick of the round, from 0. */
  trick: number;
  /** Whose bid came true ("saves") or broke in it. */
  bidder: PlayerId;
  how: 'saves' | 'breaks';
  /** The card that did it, and who played it. Null: the bidder had to win a trick too many, and no single card is to blame. */
  by: PlayerId | null;
  card: Card | null;
  /** Who would have won the game otherwise (in teams: one of the team). */
  instead: PlayerId;
};

/** What a round would have brought this player if the tricks had been won like this. */
export function pointsWith(r: RoundResult, won: Record<PlayerId, number>, id: PlayerId): number {
  const bet = r.sideBets?.[id];
  const points = scoreForRound(r.bids[id] ?? 0, won[id] ?? 0) + (bet ? scoreSideBet(bet.tricks, won[bet.target] ?? 0) : 0);
  return r.wild === 'doublePoints' ? points * 2 : points;
}

/** All tricks of the round, or null if there is a hole in it or if its result says something else: then it can't be told. */
function allTricks(seen: SeenRound, r: RoundResult): CompletedTrick[] | null {
  const won: Record<PlayerId, number> = {};
  const tricks: CompletedTrick[] = [];
  for (let i = 0; i < seen.tricks.length; i++) { // not forEach: that would pass over the holes
    const t = seen.tricks[i];
    if (!t) return null;
    tricks.push(t);
    won[t.winner] = (won[t.winner] ?? 0) + 1;
  }
  return Object.entries(r.tricksWon).every(([id, n]) => n === (won[id] ?? 0)) ? tricks : null;
}

type Effect = Omit<TurningPoint, 'round' | 'trick' | 'instead'>;

/** The bids that came true or broke in this trick (won by card number `at`; without it, number `after` would have won), by the winning card or because nobody beat it. */
function effects(t: CompletedTrick, at: number, after: number, before: Record<PlayerId, number>, left: number, r: RoundResult): Effect[] {
  const card = t.cards[at]!.card;
  const next = t.cards[after]!.playerId;
  const out: Effect[] = [];
  const bid = (id: PlayerId) => r.bids[id] ?? 0;
  const had = (id: PlayerId) => before[id] ?? 0;
  const { winner } = t;
  // Its winner needed this one and every trick after it, and got them.
  if (bidState(bid(winner), had(winner), left) === 'short' && r.tricksWon[winner] === bid(winner)) out.push({ bidder: winner, how: 'saves', by: winner, card });
  // One more than was bid, and it stayed at this one. A Jester that left the trick to them is the culprit.
  if (had(winner) === bid(winner) && r.tricksWon[winner] === bid(winner) + 1) {
    const jester = card.kind === 'number' ? t.cards.findLast((c, i) => c.card.kind === 'jester' && (i > at || t.cards.slice(0, at).every((x) => x.card.kind === 'jester'))) : undefined;
    out.push({ bidder: winner, how: 'breaks', by: jester?.playerId ?? null, card: jester?.card ?? null });
  }
  // The other one needed this trick and every one after it, and got all but this.
  if (bidState(bid(next), had(next), left) === 'short' && bidState(bid(next), had(next), left + 1) !== 'short' && r.tricksWon[next] === bid(next) - 1) out.push({ bidder: next, how: 'breaks', by: winner, card });
  // The other one had all they wanted and was about to get the round's last trick too, until it was taken from them.
  if (left === 0 && had(next) === bid(next) && r.tricksWon[next] === bid(next) && at > after) out.push({ bidder: next, how: 'saves', by: winner, card });
  return out;
}

/**
 * The trick without which somebody else would have won, and by the widest margin; the later in the game, the more it counts,
 * because less could still happen after it. Null if there is none, or if it wasn't seen.
 */
export function turningPoint(view: Pick<PlayerView, 'phase' | 'players' | 'winner' | 'history'>, seen: readonly SeenRound[]): TurningPoint | null {
  const { players, history } = view;
  const top = players.find((p) => p.id === view.winner);
  if (view.phase !== 'gameOver' || !top) return null;
  // Teams win together.
  const sideOf = (p: (typeof players)[number]) => (p.team === null ? p.id : String(p.team));
  const winners = sideOf(top);
  let best: { point: TurningPoint; weight: number } | null = null;

  for (const s of seen) {
    const r = history.find((h) => h.round === s.round);
    // Chaos: a bid and the cards for it belong to two people there, and "Ben's bid" would be neither's.
    const tricks = r && !r.chaos && allTricks(s, r);
    if (!tricks) continue;
    const before: Record<PlayerId, number> = {};
    tricks.forEach((t, i) => {
      const at = trickWinnerIndex(t.cards, s.trump);
      const rest = t.cards.map((_, k) => k).filter((k) => k !== at);
      const after = rest[trickWinnerIndex(rest.map((k) => t.cards[k]!), s.trump)]!;
      const next = t.cards[after]!.playerId;
      // Stacked decks: the winner's other card would have won it as well. Then this trick decided nothing.
      if (next === t.winner) {
        before[next] = (before[next] ?? 0) + 1;
        return;
      }
      const won = { ...r.tricksWon, [t.winner]: r.tricksWon[t.winner]! - 1, [next]: (r.tricksWon[next] ?? 0) + 1 };
      const gain = (id: PlayerId) => pointsWith(r, won, id) - (r.scoreDelta[id] ?? 0);
      const sides = new Map<string, number>();
      for (const p of players) sides.set(sideOf(p), (sides.get(sideOf(p)) ?? 0) + p.score + gain(p.id));
      const [rival, most] = [...sides].filter(([id]) => id !== winners).reduce((a, b) => (b[1] > a[1] ? b : a));
      const ahead = most - sides.get(winners)!; // how far somebody else would be
      const weight = ahead * (history.length + s.round);
      if (ahead > 0 && (!best || weight >= best.weight)) {
        /** What the trick was worth to this bidder's side in the race between the winner and that other one. */
        const told = (id: PlayerId) => {
          const side = sideOf(players.find((p) => p.id === id)!);
          return side === winners ? -gain(id) : side === rival ? gain(id) : 0;
        };
        const effect = effects(t, at, after, before, tricks.length - i - 1, r).sort((a, b) => told(b.bidder) - told(a.bidder))[0];
        if (effect && told(effect.bidder) > 0) best = { weight, point: { round: s.round, trick: i, ...effect, instead: players.find((p) => sideOf(p) === rival)!.id } };
      }
      before[t.winner] = (before[t.winner] ?? 0) + 1;
    });
  }
  return best && (best as { point: TurningPoint }).point;
}
