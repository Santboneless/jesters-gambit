// The card backs and tablecloths there are, and what earns them (D-133). Without the drawings (covers.ts), so that the end of
// a game can say what is new without loading them.
import { BOSSES } from '@wizard/game-engine';
import type { AchievementId, BossId } from '@wizard/game-engine';
import { isBeaten } from './story.ts';
import type { Progress } from './story.ts';

export type Kind = 'back' | 'cloth';
export type Reason = { achievement: AchievementId } | { boss: BossId };

export const COVERS = [
  { kind: 'back', id: 'crown', name: 'The crown', by: { achievement: 'win' } },
  { kind: 'back', id: 'days', name: 'Day and night', by: { achievement: 'daily' } },
  { kind: 'back', id: 'target', name: "Bull's eye", by: { achievement: 'row' } },
  { kind: 'back', id: 'asleep', name: 'Not looking', by: { achievement: 'zero' } },
  { kind: 'back', id: 'moth', name: 'Night moth', by: { boss: 'witch' } },
  { kind: 'back', id: 'scales', name: 'Wide awake', by: { boss: 'dragon' } },
  { kind: 'cloth', id: 'leather', name: 'Red leather', by: { achievement: 'hard' } },
  { kind: 'cloth', id: 'night', name: 'Starry night', by: { achievement: 'week' } },
  { kind: 'cloth', id: 'water', name: 'Deep water', by: { boss: 'hydra' } },
  { kind: 'cloth', id: 'royal', name: "King's purple", by: { achievement: 'nine' } },
] as const satisfies readonly { kind: Kind; id: string; name: string; by: Reason }[];
export type Cover = (typeof COVERS)[number];

/** Those that these achievements and beaten bosses earn. */
export const coversFor = (achievements: ReadonlySet<AchievementId>, bosses: ReadonlySet<BossId>): Cover[] =>
  COVERS.filter(({ by }) => ('boss' in by ? bosses.has(by.boss) : achievements.has(by.achievement)));
export const beatenBosses = (story: Progress): Set<BossId> => new Set(BOSSES.filter((b) => isBeaten(story, b)).map((b) => b.id));
