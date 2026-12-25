// The additional modes as the menus show them (D-158): a name, a line, and what "play it" switches on. What each does exactly
// is said where it is switched on (settings.tsx) and in "How to play" (rules.tsx).
import type { ModeId, ShowId } from '@wizard/game-engine';
import type { GameSettings } from '@wizard/shared-types';

export type Twist = { id: Exclude<ModeId, 'extreme'>; name: string; /** On a small button. */ short: string; line: string; /** For a game with this mode. */ set: Partial<GameSettings>; /** Players at the table, you included. */ seats?: number };
export const TWISTS: readonly Twist[] = [
  { id: 'wheel', name: "The Jester's wheel", short: "Jester's wheel", line: 'Every round has another special rule. Start here to meet them all in one game.', set: { wild: true } },
  { id: 'halfblind', name: 'Half-blind bidding', short: 'Half-blind', line: "Bid without seeing half of your cards. The others see them, and you see theirs.", set: { halfBlind: true } },
  { id: 'sidebets', name: 'Side bets', short: 'Side bets', line: "Bet 10 points on somebody else's tricks, in secret.", set: { sideBets: true } },
  { id: 'sword', name: 'Double-edged sword', short: 'Sword', line: "Change somebody's bid after they have made it. Yours moves twice as far.", set: { doubleEdge: true } },
  { id: 'chaos', name: 'Absolute chaos', short: 'Chaos', line: 'You bid, and then every hand moves on: somebody else has to play your cards.', set: { chaos: true } },
  { id: 'teams', name: 'Teams', short: 'Teams', line: 'Two against two. Your partner sits opposite you, and your points are added up.', set: { teams: true } },
  { id: 'big', name: 'Big table', short: 'Big table', line: 'Seven to twelve players, more colours, and cards above the Dragon.', set: { extraColours: 1 }, seats: 8 },
];
export const twist = (id: ShowId): Twist | undefined => TWISTS.find((t) => t.id === id);
