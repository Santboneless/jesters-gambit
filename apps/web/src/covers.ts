// The card backs, tablecloths and the rest that a player earns (D-133, D-200; which there are and what for: coverlist.ts). Nothing is written down when one
// is earned: it is yours as long as the achievement (achieved.ts) or the beaten boss (story.ts) is there. So older saves
// have at once what they earned before. Only your choice is kept, on this device; the server never hears of it.
// The drawings: tools/pixel-art/covers.mjs. Loaded when somebody opens the theme page, or at the start if one was chosen.
import { everAchieved } from './achieved.ts';
import { COVER_KEYS, setCovers } from './art/cover.ts';
import type { BackArt, ClothArt, Covers, FrameArt, Metal } from './art/cover.ts';
import { BACK_ART, CLOTH_EMBLEMS } from './art/covers.ts';
import { COVERS, KINDS, beatenBosses, coversFor } from './coverlist.ts';
import type { Cover, Kind } from './coverlist.ts';
import { storage } from './platform.ts';
import { loadProgress } from './story.ts';

type WithArt<K extends Kind, A> = Extract<Cover, { kind: K }> & { art: A };
const list = <K extends Kind, A>(kind: K, art: Record<Extract<Cover, { kind: K }>['id'], A>) =>
  COVERS.filter((c): c is Extract<Cover, { kind: K }> => c.kind === kind).map((c) => ({ ...c, art: art[c.id as keyof typeof art] })) as readonly WithArt<K, A>[];

export const BACKS = list<'back', BackArt>('back', BACK_ART);
/** No step of a cloth is brighter than the same step of the old green one, so cards and plates stand out at least as well (covers.test.ts). */
export const CLOTHS = list<'cloth', ClothArt>('cloth', {
  leather: { cloth: ['#26101a', '#381722', '#4a1f2c', '#5d2937', '#703544', '#874858'], weave: 'quilt', thread: '#b98a4a', emblem: CLOTH_EMBLEMS.leather },
  night: { cloth: ['#10142b', '#181f3e', '#212b53', '#2c3868', '#39487e', '#4a5b94'], weave: 'stars', thread: '#a9a77c', emblem: CLOTH_EMBLEMS.night },
  water: { cloth: ['#0c202c', '#12303f', '#194052', '#225064', '#2d6177', '#3c778b'], weave: 'waves', thread: '#7fa39a', emblem: CLOTH_EMBLEMS.water },
  moss: { cloth: ['#141a17', '#1d2520', '#28332b', '#344137', '#435245', '#586857'], weave: 'damask', thread: '#a58f52', emblem: CLOTH_EMBLEMS.moss },
  slate: { cloth: ['#16171d', '#21232b', '#2d303a', '#3a3d49', '#4a4e5b', '#5f6472'], weave: 'quilt', thread: '#a9a27c', emblem: CLOTH_EMBLEMS.slate },
  sand: { cloth: ['#241812', '#35241a', '#463123', '#58402e', '#6b503b', '#806650'], weave: 'waves', thread: '#c29a55', emblem: CLOTH_EMBLEMS.sand },
  cap: { cloth: ['#2a1026', '#3d1837', '#512248', '#642e59', '#77406a', '#8a5680'], weave: 'quilt', thread: '#c5a04a', emblem: CLOTH_EMBLEMS.cap },
  royal: { cloth: ['#21142e', '#2f1e40', '#3f2a54', '#4e3667', '#5f447a', '#735890'], weave: 'damask', thread: '#c09a45', emblem: CLOTH_EMBLEMS.royal },
});
export const COINS = list<'coin', Metal>('coin', {
  'coin-silver': ['#39404c', '#6d7888', '#a7b2bf', '#d9e1e8', '#ffffff'],
  'coin-copper': ['#4a1e14', '#8a4128', '#c06a42', '#e59a6c', '#ffd9b8'],
  'coin-moon': ['#23244a', '#45488a', '#7580c4', '#aebcec', '#eef4ff'],
});
/** No gold: a golden ring says whose turn it is. */
export const FRAMES = list<'frame', FrameArt>('frame', {
  'frame-copper': { light: '#efb184', main: '#c07447', dark: '#7a3d20' },
  'frame-silver': { light: '#f3f7fb', main: '#aeb8c4', dark: '#66707e' },
  'frame-jade': { light: '#a9e0c2', main: '#4f9f7c', dark: '#275b45' },
  'frame-amethyst': { light: '#d3b9f3', main: '#8c66c6', dark: '#4b3275' },
});
const TITLES = COVERS.filter((c) => c.kind === 'title').map((c) => ({ ...c, art: c.name }));
export const LISTS = { back: BACKS, cloth: CLOTHS, coin: COINS, frame: FRAMES, title: TITLES } as const;
const listOf = (kind: Kind): readonly { id: string; art: NonNullable<Covers[Kind]> }[] => LISTS[kind];

/** The ids of what this player has earned so far. */
export const earned = (): ReadonlySet<string> => new Set(coversFor(new Set(everAchieved()), beatenBosses(loadProgress())).map((c) => c.id));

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
  for (const kind of KINDS) wear(kind, chosenCover(kind, mine));
}
