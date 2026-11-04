import type { Card, PlayedCard, Suit } from '../src/index.ts';

const L: Record<Suit, string> = { hearts: 'H', diamonds: 'D', clubs: 'C', spades: 'S', white: 'W', black: 'B' };
let uid = 0;

export const num = (suit: Suit, rank: number): Card => ({ id: `${L[suit]}${rank}`, kind: 'number', suit, rank });
export const wiz = (): Card => ({ id: `Z${++uid}`, kind: 'wizard' });
export const jes = (): Card => ({ id: `N${++uid}`, kind: 'jester' });

/** Build a trick where players are p0, p1, … in play order. */
export const trick = (...cards: Card[]): PlayedCard[] => cards.map((card, i) => ({ playerId: `p${i}`, card }));

export const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
