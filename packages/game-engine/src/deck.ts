import { SUITS } from './types.ts';
import type { Card, DeckSpec, Suit } from './types.ts';

const SUIT_LETTER: Record<Suit, string> = { hearts: 'H', diamonds: 'D', clubs: 'C', spades: 'S' };

/** Card ids are stable and human readable: "H13", "S1", "W2", "J4". */
export function createDeck(spec: DeckSpec): Card[] {
  const cards: Card[] = [];
  for (const suit of SUITS) {
    for (let rank = 1; rank <= spec.maxRank; rank++) {
      cards.push({ id: `${SUIT_LETTER[suit]}${rank}`, kind: 'number', suit, rank });
    }
  }
  for (let i = 1; i <= spec.wizards; i++) cards.push({ id: `W${i}`, kind: 'wizard' });
  for (let i = 1; i <= spec.jesters; i++) cards.push({ id: `J${i}`, kind: 'jester' });
  return cards;
}

export function cardLabel(card: Card): string {
  if (card.kind === 'wizard') return 'Wizard';
  if (card.kind === 'jester') return 'Jester';
  const symbol: Record<Suit, string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };
  return `${card.rank}${symbol[card.suit]}`;
}

/** Sort for display: by suit, then rank; Wizards first, Jesters last. */
export function sortHand(cards: readonly Card[]): Card[] {
  const order = (c: Card): number => {
    if (c.kind === 'wizard') return -1;
    if (c.kind === 'jester') return 1e6;
    return SUITS.indexOf(c.suit) * 1000 + c.rank;
  };
  return cards.slice().sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));
}
