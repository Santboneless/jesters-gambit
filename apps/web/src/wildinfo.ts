import type { WildRule } from '@wizard/game-engine';

/** What the Jester's wheel (EX9) can land on. */
export const WILD_INFO: Record<WildRule, { name: string; short: string }> = {
  halfBlind: { name: 'Half-blind', short: 'some of your cards are face down' },
  sideBets: { name: 'Side bets', short: "bet 10 on someone else's tricks" },
  doubleEdge: { name: 'Sword', short: "change a bid, but yours moves twice as far" },
  chaos: { name: 'Chaos', short: 'bid, then every hand moves on' },
  doublePoints: { name: 'Double points', short: 'everything counts twice' },
};
