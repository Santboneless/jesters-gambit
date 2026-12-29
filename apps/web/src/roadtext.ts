// The text for the group chat after a run on the Road (D-178): how far, how many points, and with what. Pure (test/road.test.ts).
import { howMany, keepsake, roadStars } from '@wizard/game-engine';
import type { Kit, RoadLevel } from '@wizard/game-engine';
import { LEVEL_NAME } from './levelname.ts';
import { scoreText } from './road.ts';
import type { Score } from './road.ts';

/** So many keepsakes are named, the ones you have most of first. */
const NAMED = 5;
export function roadText(score: Score, level: RoadLevel, kit: Kit = [], link: string | null = null): string {
  const kinds = [...new Set(kit)].map((id) => ({ id, n: howMany(kit, id) })).sort((a, b) => b.n - a.n);
  const named = kinds.slice(0, NAMED).map(({ id, n }) => `${keepsake(id).name}${n > 1 ? ` ×${n}` : ''}`);
  const stars = roadStars(level, score.points);
  const more = kinds.length - named.length;
  return [`Jester's Gambit, the Road (${LEVEL_NAME[level]})`, `${scoreText(score, level)}${stars ? ` ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : ''}`, named.length && `With ${named.join(', ')}${more ? ` and ${more} more` : ''}`, link].filter(Boolean).join('\n');
}
