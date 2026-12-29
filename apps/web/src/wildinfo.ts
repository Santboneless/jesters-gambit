import type { WildRule } from '@wizard/game-engine';
import { modeName } from './modes.ts';

/** What the Jester's wheel (EX9) can land on. */
export const WILD_INFO: Record<WildRule, { name: string; short: string }> = {
  halfBlind: { name: modeName('halfblind'), short: 'some of your cards are face down' },
  sideBets: { name: modeName('sidebets'), short: "bet 10 on someone else's tricks" },
  doubleEdge: { name: modeName('sword'), short: "change a bid, but yours moves twice as far" },
  chaos: { name: modeName('chaos'), short: 'bid, then every hand moves on' },
  doublePoints: { name: 'Double points', short: 'everything counts twice' },
};
