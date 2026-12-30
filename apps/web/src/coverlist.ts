// The card backs, tablecloths and the other things to put on that there are, and what earns them (D-133, D-200). Without the drawings (covers.ts), so that the end of
// a game can say what is new without loading them.
import { BOSSES } from '@wizard/game-engine';
import type { AchievementId, BossId } from '@wizard/game-engine';
import { isBeaten } from './story.ts';
import type { Progress } from './story.ts';

/** `coin`: the metal it is made of. `frame`: around your own plate. `title`: below your name in a fight. Only you see them. */
export const KINDS = ['back', 'cloth', 'coin', 'frame', 'title'] as const;
export type Kind = (typeof KINDS)[number];
export type Reason = { achievement: AchievementId } | { boss: BossId };

/** `was`: an achievement that is no longer on the list (D-199). Whoever has it keeps what it had opened. */
type Earnable = { kind: Kind; id: string; name: string; by: Reason; was?: string };
/** Of each kind the easy ones first. No two hang on the same thing, and none of them helps anybody to win. */
export const COVERS = [
  { kind: 'back', id: 'crown', name: 'The crown', by: { achievement: 'win' } },
  { kind: 'back', id: 'path', name: 'Over the hills', by: { achievement: 'run' } },
  { kind: 'back', id: 'target', name: "Bull's eye", by: { achievement: 'row' } },
  { kind: 'back', id: 'asleep', name: 'Not looking', by: { achievement: 'zero' } },
  { kind: 'back', id: 'days', name: 'Day and night', by: { achievement: 'walked' }, was: 'daily' },
  { kind: 'back', id: 'moth', name: 'Night moth', by: { boss: 'witch' } },
  { kind: 'back', id: 'scales', name: 'Wide awake', by: { boss: 'dragon' } },
  { kind: 'back', id: 'arms', name: 'All eight of them', by: { boss: 'kraken' } },
  { kind: 'back', id: 'phoenix', name: 'Still warm', by: { achievement: 'candle' } },
  { kind: 'back', id: 'window', name: 'Sixteen panes', by: { achievement: 'sixteen' } },
  { kind: 'cloth', id: 'moss', name: 'Forest floor', by: { achievement: 'single' } },
  { kind: 'cloth', id: 'leather', name: 'Red leather', by: { achievement: 'hard' } },
  { kind: 'cloth', id: 'slate', name: 'An open hand', by: { achievement: 'promise' } },
  { kind: 'cloth', id: 'water', name: 'Deep water', by: { boss: 'hydra' } },
  { kind: 'cloth', id: 'royal', name: "King's purple", by: { achievement: 'nine' } },
  { kind: 'cloth', id: 'sand', name: 'Desert evening', by: { boss: 'sphinx' } },
  { kind: 'cloth', id: 'cap', name: "Fool's velvet", by: { boss: 'jester' } },
  { kind: 'cloth', id: 'night', name: 'Starry night', by: { achievement: 'gold' }, was: 'week' },
  { kind: 'coin', id: 'coin-silver', name: 'Silver', by: { achievement: 'dice' } },
  { kind: 'coin', id: 'coin-copper', name: 'Copper', by: { boss: 'queen' } },
  { kind: 'coin', id: 'coin-moon', name: 'Moonstone', by: { achievement: 'fifteen' } },
  { kind: 'frame', id: 'frame-copper', name: 'Copper', by: { achievement: 'five' } },
  { kind: 'frame', id: 'frame-silver', name: 'Silver', by: { achievement: 'stars' } },
  { kind: 'frame', id: 'frame-jade', name: 'Jade', by: { achievement: 'road' } },
  { kind: 'frame', id: 'frame-amethyst', name: 'Amethyst', by: { achievement: 'hardway' } },
  { kind: 'title', id: 'title-start', name: 'Hopeful Beginner', by: { achievement: 'start' } },
  { kind: 'title', id: 'title-last', name: 'Has the Last Word', by: { achievement: 'last' } },
  { kind: 'title', id: 'title-cake', name: 'Friend of Cake', by: { achievement: 'all' } },
  { kind: 'title', id: 'title-word', name: 'Keeper of Promises', by: { achievement: 'clean' } },
  { kind: 'title', id: 'title-luck', name: 'Luckier than Wise', by: { achievement: 'coinsave' } },
  { kind: 'title', id: 'title-hand', name: 'Heavy-Handed', by: { achievement: 'hundred' } },
  { kind: 'title', id: 'title-dragon', name: 'Bane of Dragons', by: { achievement: 'fire' } },
  { kind: 'title', id: 'title-guest', name: 'Unpaid Guest', by: { boss: 'king' } },
  { kind: 'title', id: 'title-walk', name: 'Never Sits Down', by: { achievement: 'norest' } },
] as const satisfies readonly Earnable[];
export type Cover = (typeof COVERS)[number];

/** Those that these achievements, on the list or not any more, and beaten bosses earn. */
export const coversFor = (achievements: ReadonlySet<string>, bosses: ReadonlySet<BossId>): Cover[] =>
  COVERS.filter((c: Earnable) => ('boss' in c.by ? bosses.has(c.by.boss) : achievements.has(c.by.achievement)) || (!!c.was && achievements.has(c.was)));
/** "card back", as the end of a game calls it. */
export const KIND_NAME: Record<Kind, string> = { back: 'card back', cloth: 'tablecloth', coin: 'coin', frame: 'plate', title: 'title' };
export const beatenBosses = (story: Progress): Set<BossId> => new Set(BOSSES.filter((b) => isBeaten(story, b)).map((b) => b.id));
