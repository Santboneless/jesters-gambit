import { ALL_SUITS, SUITS } from './types.ts';
import type { Card, DeckSpec, Suit } from './types.ts';

const SUIT_LETTER: Record<Suit, string> = { hearts: 'H', diamonds: 'D', clubs: 'C', spades: 'S', white: 'W', black: 'B' };

/** The colours of a deck: the four, plus its extra colours (EX2). */
export function deckSuits(spec: DeckSpec): Suit[] {
  return [...SUITS, ...(spec.extraSuits ?? [])];
}

/**
 * Card ids are stable and human readable: "H13", "S1", "W5" (white 5), "Z2" (Sorcerer), "N4" (Jester).
 * Z and N are the group's letters for Sorcerer (Zauberer) and Jester (Narr); D-041.
 * In stacked decks (EX10) the same card of the second and third deck is "H13b" and "H13c".
 */
export function createDeck(spec: DeckSpec): Card[] {
  const one = singleDeck(spec);
  const more = Array.from({ length: (spec.decks ?? 1) - 1 }, (_, i) => one.map((c) => ({ ...c, id: c.id + 'bc'[i]! })));
  return [...one, ...more.flat()];
}

function singleDeck(spec: DeckSpec): Card[] {
  const cards: Card[] = [];
  for (const suit of deckSuits(spec)) {
    for (let rank = 1; rank <= spec.maxRank; rank++) {
      cards.push({ id: `${SUIT_LETTER[suit]}${rank}`, kind: 'number', suit, rank });
    }
  }
  for (let i = 1; i <= spec.wizards; i++) cards.push({ id: `Z${i}`, kind: 'wizard' });
  for (let i = 1; i <= spec.jesters; i++) cards.push({ id: `N${i}`, kind: 'jester' });
  return cards;
}

/**
 * The Crown of the Road (road.ts, D-157): a card of the trump colour with a number above all others, so that every rule
 * about trumps holds for it. It is in no deck. (Here and not there, because every card that is drawn asks for it.)
 */
export const CROWN = 'crown';
export const isCrown = (card: Card): boolean => card.id === CROWN;

export function cardLabel(card: Card): string {
  if (isCrown(card)) return 'Crown';
  if (card.kind === 'wizard') return 'Sorcerer';
  if (card.kind === 'jester') return 'Jester';
  const symbol: Record<Suit, string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠', white: '○', black: '●' };
  return `${card.rank}${symbol[card.suit]}`;
}

/** Sort for display: by suit, then rank; Sorcerers first, Jesters last. */
export function sortHand(cards: readonly Card[]): Card[] {
  const order = (c: Card): number => {
    if (c.kind === 'wizard') return -1;
    if (c.kind === 'jester') return 1e6;
    return ALL_SUITS.indexOf(c.suit) * 1000 + c.rank;
  };
  return cards.slice().sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));
}
