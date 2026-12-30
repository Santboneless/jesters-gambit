// The words of an achievement as a player reads them (D-196): with the names of the chosen theme, and without a word about a
// boss of the story they have not come to yet.
import { BOSSES } from '@wizard/game-engine';
import type { Achievement, BossId } from '@wizard/game-engine';
import { inCostume, say } from './art/theme.ts';
import { isOpen } from './story.ts';
import type { Progress } from './story.ts';

/** In the middle of a sentence: "Beat the Hydra". */
export const nameInside = (id: BossId): string => inCostume(BOSSES.find((b) => b.id === id)!).name.replace(/^The /, 'the ');
/** What it takes. */
export const howOf = (x: Achievement): string => (x.boss ? say(x.how).replace('{boss}', nameInside(x.boss)) : say(x.how));
/** It is about a boss that you have not come to: so much is said, and no more. */
export function notMet(x: Achievement, p: Progress): string | null {
  const boss = x.boss && BOSSES.find((b) => b.id === x.boss)!;
  return boss && !isOpen(p, boss) ? `It has to do with boss ${BOSSES.indexOf(boss) + 1} of story mode.` : null;
}
