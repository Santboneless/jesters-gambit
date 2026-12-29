// The additional modes as every page shows them (D-158, D-172): one name each, written out in full wherever it stands, and
// what it is in one or two sentences, always the same ones. `on`: what it means in this game, in a few words, for the box
// where it is switched on (settings.tsx).
import type { ModeId, ShowId } from '@wizard/game-engine';
import type { GameSettings } from '@wizard/shared-types';

export type Twist = {
  id: Exclude<ModeId, 'extreme'>;
  name: string;
  line: string;
  on: (players: number) => string;
  /** For a game with this mode. */
  set: Partial<GameSettings>;
  /** Players at the table, you included. */
  seats?: number;
};
export const TWISTS: readonly Twist[] = [
  { id: 'wheel', name: "The Jester's wheel", line: 'Every round has another special rule. Start here to meet them all in one game.', on: () => 'a rule from round 2 on', set: { wild: true } },
  { id: 'halfblind', name: 'Half-blind bidding', line: 'Bid without seeing half of your cards. The others see them, and you see theirs.', on: () => 'at most 3 cards hidden', set: { halfBlind: true } },
  { id: 'sidebets', name: 'Side bets', line: "Bet on somebody else's tricks, in secret, together with your own bid.", on: () => 'right +10, wrong −10', set: { sideBets: true } },
  { id: 'chaos', name: 'Absolute chaos', line: 'You bid, and then every hand moves on: somebody else has to play your cards.', on: () => 'everybody scores twice', set: { chaos: true } },
  { id: 'sword', name: 'Double-edged sword', line: "Change somebody's bid after they have made it. Yours moves twice as far.", on: () => 'from round 3 on', set: { doubleEdge: true } },
  { id: 'teams', name: 'Teams', line: 'Two against two. Your partner sits opposite you, and your points are added up.', on: (n) => (n % 2 ? 'needs an even number' : `${n / 2} teams of two`), set: { teams: true } },
  { id: 'stacked', name: 'Stacked decks', line: 'Two decks in one. Everybody plays two cards to a trick; of equals the first counts.', on: () => 'two cards for a trick', set: { stacked: true } },
  { id: 'big', name: 'Big table', line: 'Seven to twelve players, a bigger deck, and cards above the Dragon.', on: (n) => `${n} players`, set: {}, seats: 8 },
];
export const twist = (id: ShowId): Twist | undefined => TWISTS.find((t) => t.id === id);
export const SEALED = { id: 'extreme', name: 'Sealed Fate', line: 'A game of its own: seals instead of bids, and the fewest points win.' } as const;
export const modeName = (id: ModeId): string => (id === SEALED.id ? SEALED.name : twist(id)!.name);
