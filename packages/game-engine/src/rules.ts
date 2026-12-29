// Pure rule helpers: led suit, legal plays, trick winner, scoring.
// See docs/RULES.md for the reference cases each function implements.

import type { Card, PlayedCard, Suit } from './types.ts';

/**
 * The suit players must follow in the current trick, or null if anything may be played.
 * - Jesters never set a suit; the first number card after leading Jesters does.
 * - A Sorcerer before any number card: by default (official rules) the trick is "free" for
 *   everyone. With `colourAfterWizardLead` (house rule, D-025) Sorcerers are skipped like
 *   Jesters, so the first coloured card played sets the colour to follow.
 */
export function ledSuit(trick: readonly PlayedCard[], colourAfterWizardLead = false): Suit | null {
  for (const { card } of trick) {
    if (card.kind === 'jester') continue;
    if (card.kind === 'wizard') {
      if (colourAfterWizardLead) continue;
      return null;
    }
    return card.suit;
  }
  return null;
}

export type PlayOptions = {
  /** The round's trump suit (null when there is none). */
  trump?: Suit | null;
  /**
   * House rule: a player who holds trump may play it instead of following the led suit.
   * Official rules (false): trump only when you have no card of the led suit.
   */
  mayTrumpInsteadOfFollowing?: boolean;
  /** House rule: after a Sorcerer lead, the first coloured card still sets the colour to follow. */
  colourAfterWizardLead?: boolean;
};

/**
 * Cards from `hand` that may legally be played on `trick`.
 * - Sorcerers and Jesters may always be played.
 * - Holding the led suit: play that suit (or, with `mayTrumpInsteadOfFollowing`, a trump).
 * - Not holding the led suit: anything.
 */
export function legalPlays(hand: readonly Card[], trick: readonly PlayedCard[], opts: PlayOptions = {}): Card[] {
  const suit = ledSuit(trick, opts.colourAfterWizardLead ?? false);
  if (suit === null) return hand.slice();
  const canFollow = hand.some((c) => c.kind === 'number' && c.suit === suit);
  if (!canFollow) return hand.slice();
  const trump = opts.mayTrumpInsteadOfFollowing ? (opts.trump ?? null) : null;
  return hand.filter((c) => c.kind !== 'number' || c.suit === suit || c.suit === trump);
}

export function isLegalPlay(card: Card, hand: readonly Card[], trick: readonly PlayedCard[], opts: PlayOptions = {}): boolean {
  return legalPlays(hand, trick, opts).some((c) => c.id === card.id);
}

/**
 * Index (into `trick`) of the winning card.
 * 1. The first Sorcerer wins.
 * 2. If every card is a Jester, the first Jester wins.
 * 3. Otherwise the highest trump wins; if no trump was played, the highest card of the led suit.
 * 4. Of two equal cards (stacked decks, EX10) the one played first counts.
 */
export function trickWinnerIndex(trick: readonly PlayedCard[], trump: Suit | null): number {
  if (trick.length === 0) throw new Error('empty trick');
  const firstWizard = trick.findIndex((p) => p.card.kind === 'wizard');
  if (firstWizard !== -1) return firstWizard;
  if (trick.every((p) => p.card.kind === 'jester')) return 0;

  const suit = ledSuit(trick);
  let best = -1;
  let bestScore = -1;
  trick.forEach(({ card }, i) => {
    if (card.kind !== 'number') return;
    let score = -1;
    if (trump !== null && card.suit === trump) score = 1000 + card.rank;
    else if (card.suit === suit) score = card.rank;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/**
 * How a bid stands while cards are played, with `left` tricks still to come: it needs more, it is exactly reached (one more
 * would break it), it was one too many, or there are not enough tricks left.
 */
export type BidState = 'open' | 'exact' | 'over' | 'short';
export function bidState(bid: number, won: number, left: number): BidState {
  if (won > bid) return 'over';
  if (bid - won > left) return 'short';
  return won === bid ? 'exact' : 'open';
}

/** Exact bid: 20 + 10 per trick. Otherwise: −10 per trick of difference. */
export function scoreForRound(bid: number, tricks: number): number {
  return bid === tricks ? 20 + 10 * tricks : -10 * Math.abs(bid - tricks);
}
