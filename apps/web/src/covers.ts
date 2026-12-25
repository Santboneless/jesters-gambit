// The card backs and tablecloths that a player earns (D-133): which there are and what for. Nothing is written down when one
// is earned: it is yours as long as the achievement (achieved.ts) or the beaten boss (story.ts) is there. So older saves
// have at once what they earned before. Only your choice is kept, on this device; the server never hears of it.
// The drawings: tools/pixel-art/covers.mjs. Loaded when somebody opens the theme page, or at the start if one was chosen.
import { BOSSES } from '@wizard/game-engine';
import type { AchievementId, BossId } from '@wizard/game-engine';
import { yourAchievements } from './achieved.ts';
import { COVER_KEYS, setCovers } from './art/cover.ts';
import type { BackArt, ClothArt } from './art/cover.ts';
import { BACK_ART, CLOTH_EMBLEMS } from './art/covers.ts';
import { storage } from './platform.ts';
import { isBeaten, loadProgress } from './story.ts';

export type Kind = 'back' | 'cloth';
export type Reason = { achievement: AchievementId } | { boss: BossId };
type Cover<A> = { id: string; name: string; by: Reason; art: A };

export const BACKS: readonly Cover<BackArt>[] = [
  { id: 'crown', name: 'The crown', by: { achievement: 'win' }, art: BACK_ART.crown },
  { id: 'days', name: 'Day and night', by: { achievement: 'daily' }, art: BACK_ART.days },
  { id: 'target', name: "Bull's eye", by: { achievement: 'row' }, art: BACK_ART.target },
  { id: 'asleep', name: 'Not looking', by: { achievement: 'zero' }, art: BACK_ART.asleep },
  { id: 'moth', name: 'Night moth', by: { boss: 'witch' }, art: BACK_ART.moth },
  { id: 'scales', name: 'Wide awake', by: { boss: 'dragon' }, art: BACK_ART.scales },
];
/** No step of a cloth is brighter than the same step of the old green one, so cards and plates stand out at least as well (covers.test.ts). */
export const CLOTHS: readonly Cover<ClothArt>[] = [
  { id: 'leather', name: 'Red leather', by: { achievement: 'hard' }, art: { cloth: ['#26101a', '#381722', '#4a1f2c', '#5d2937', '#703544', '#874858'], weave: 'quilt', thread: '#b98a4a', emblem: CLOTH_EMBLEMS.leather } },
  { id: 'night', name: 'Starry night', by: { achievement: 'week' }, art: { cloth: ['#10142b', '#181f3e', '#212b53', '#2c3868', '#39487e', '#4a5b94'], weave: 'stars', thread: '#a9a77c', emblem: CLOTH_EMBLEMS.night } },
  { id: 'water', name: 'Deep water', by: { boss: 'hydra' }, art: { cloth: ['#0c202c', '#12303f', '#194052', '#225064', '#2d6177', '#3c778b'], weave: 'waves', thread: '#7fa39a', emblem: CLOTH_EMBLEMS.water } },
  { id: 'royal', name: "King's purple", by: { achievement: 'nine' }, art: { cloth: ['#21142e', '#2f1e40', '#3f2a54', '#4e3667', '#5f447a', '#735890'], weave: 'damask', thread: '#c09a45', emblem: CLOTH_EMBLEMS.royal } },
];
const listOf = (kind: Kind): readonly Cover<BackArt | ClothArt>[] => (kind === 'back' ? BACKS : CLOTHS);

/** The ids of what this player has earned so far. */
export function earned(): ReadonlySet<string> {
  const have = new Set<AchievementId>(yourAchievements());
  const story = loadProgress();
  const yours = (by: Reason) => ('boss' in by ? isBeaten(story, BOSSES.find((b) => b.id === by.boss)!) : have.has(by.achievement));
  return new Set([...BACKS, ...CLOTHS].filter((c) => yours(c.by)).map((c) => c.id));
}

const isYours = (kind: Kind, id: string, mine: ReadonlySet<string>) => mine.has(id) && listOf(kind).some((c) => c.id === id);
/** What is chosen now; null: the theme's own. That is also what an unknown name gives, or one that isn't yours (any more). */
export function chosenCover(kind: Kind, mine = earned()): string | null {
  const id = storage.get(COVER_KEYS[kind]);
  return id && isYours(kind, id, mine) ? id : null;
}
function wear(kind: Kind, id: string | null): void {
  const art = listOf(kind).find((c) => c.id === id)?.art ?? null;
  setCovers({ [kind]: art });
}
/** Returns what is chosen then: something that you haven't earned can't be. */
export function chooseCover(kind: Kind, id: string | null): string | null {
  const mine = earned();
  if (id !== null && !isYours(kind, id, mine)) return chosenCover(kind, mine);
  if (id === null) storage.remove(COVER_KEYS[kind]);
  else storage.set(COVER_KEYS[kind], id);
  const now = chosenCover(kind, mine);
  wear(kind, now);
  return now;
}
/** At the start: last time's choice. */
export function wearSaved(): void {
  const mine = earned();
  for (const kind of ['back', 'cloth'] as const) wear(kind, chosenCover(kind, mine));
}
