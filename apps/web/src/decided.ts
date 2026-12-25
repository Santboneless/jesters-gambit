// What the page remembers of a game for the trick that decided it (D-136), and the table as it stood then. On the screen: replay.tsx.
import type { CompletedTrick, PlayerView, TurningPoint } from '@wizard/game-engine';

/** A round as this player saw it: the table at one of its moments, and its tricks. */
export type Kept = { round: number; trump: PlayerView['trump']['suit']; view: PlayerView; tricks: (CompletedTrick | undefined)[] };

/**
 * A view has only the last finished trick, so the page remembers them as they come. Nothing else is kept, and it isn't saved: after
 * a reload the rounds before it can't be told. The same view twice changes nothing.
 */
export function remember(kept: Map<number, Kept>, view: PlayerView): void {
  const done = view.players.reduce((n, p) => n + p.tricksWon, 0);
  // A round that begins, perhaps of a new game at the same table.
  if (done === 0) for (const round of [...kept.keys()]) if (round >= view.round) kept.delete(round);
  let now = kept.get(view.round);
  if (view.phase === 'playing') {
    now = { round: view.round, trump: view.trump.suit, tricks: now?.tricks ?? [], view };
    kept.set(view.round, now);
  }
  if (now && done > 0 && view.lastTrick) now.tricks[done - 1] = view.lastTrick;
}

export type Decided = { point: TurningPoint; kept: Kept };

/** The table when `count` cards of this trick lay on it; with all of them it is finished. */
export function viewAt({ point, kept: { view, tricks } }: Decided, count: number): PlayerView {
  const trick = tricks[point.trick]!;
  const over = count >= trick.cards.length;
  const before = tricks.slice(0, point.trick + (over ? 1 : 0));
  return {
    ...view, phase: 'playing', hand: [], hiddenCount: 0, othersHidden: {}, legalCardIds: [], mySideBet: null, history: [],
    players: view.players.map((p) => ({ ...p, tricksWon: before.filter((t) => t?.winner === p.id).length })),
    currentTrick: over ? [] : trick.cards.slice(0, count),
    lastTrick: over ? trick : null,
    currentPlayer: over ? null : trick.cards[count]!.playerId,
  };
}
