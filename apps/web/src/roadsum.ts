// After a round in a fight (D-176, D-181, D-183) the blow is made before the results come: first what your bid did, then what every
// keepsake adds, then one × after the other; then both blows land in the same moment, yours on the boss and his on you. Never
// longer than a few seconds, however much there is to count; a click ends it, and with less motion there is nothing to wait for.
import type { Blows, Deed } from '@wizard/game-engine';
import type { BossDid } from './road.ts';

/** One line of the sum: a keepsake, or what the boss itself had to do with it. `name`: said below the number in its turn. */
export type Part = Omit<Deed, 'id'> & { id?: string; name?: string };
/** Everything about one round: what your bid was worth, what came to it, and what both lose in the end. */
export type RoundBlow = { base: number; parts: readonly Part[]; total: number; hurt: number };

/** The number stands alone for so long; what is added comes this fast; every × has its moment. Together never longer than the second one. */
const FIRST_MS = 560;
const ADDS = [150, 900] as const;
const TIMES = [430, 2300] as const;
/** A keepsake flies from your bag to the number for so long before it counts. */
export const FLY_MS = 230;
/** The whole blow hangs in the air for a moment, and flies to the boss, while his flies to you. */
const HANG_MS = 220;
export const STRIKE_MS = 240;
/** Then everybody sees what it did, and the results come. */
export const SETTLE_MS = 950;

/** Does it change the number? Everything else (what protects, heals or hurts you) goes to your life in the moment of the blow. */
export const counts = (p: Part): boolean => !!(p.hit || p.times);
/** When each part counts (those that do: `counts`), when both blows set off, when they land, and when the results come (ms). */
export function timing({ parts }: Pick<RoundBlow, 'parts'>): { at: number[]; goes: number; lands: number; ends: number } {
  const real = parts.filter(counts);
  const many = real.filter((p) => p.times).length;
  const pause = { times: Math.min(TIMES[0], TIMES[1] / Math.max(1, many)), adds: Math.min(ADDS[0], ADDS[1] / Math.max(1, real.length - many)) };
  let now = FIRST_MS;
  const at = real.map((p, i) => {
    // (The first one waits only for the number.)
    if (i || p.times) now += p.times ? pause.times : pause.adds;
    return now;
  });
  const goes = now + HANG_MS;
  return { at, goes, lands: goes + STRIKE_MS, ends: goes + STRIKE_MS + SETTLE_MS };
}

/** What the blow stands at after each part that counts, and at the end what the boss really loses. As the rules do it: everything that multiplies becomes one factor first, or ×1.15 and ×3 would end one beside the truth. */
export function sums({ base, parts, total }: Pick<RoundBlow, 'base' | 'parts' | 'total'>): number[] {
  let [sum, by] = [base, 1];
  const all = [base, ...parts.filter(counts).map(({ hit = 0, times = 1 }) => {
    if (hit) [sum, by] = [Math.max(0, Math.round(sum * by) + hit), 1];
    by *= times;
    return Math.round(sum * by);
  })];
  all[all.length - 1] = total;
  return all;
}

/** What the boss had to do with it, in the order it counts: its own missed bid, its armour, its fury. */
export const OWN: Record<BossDid['what'], string> = { slip: 'its own missed bid', armour: 'bounced off', fury: 'fury' };
export const bossParts = (own: readonly BossDid[]): Part[] => own.map(({ what, hit, times }) => ({ name: OWN[what][0]!.toUpperCase() + OWN[what].slice(1), ...(hit ? { hit } : {}), ...(times ? { times } : {}) }));

/** In the story there is nothing to count, only to throw. */
export const plainBlow = ({ toBoss, toYou }: Pick<Blows, 'toBoss' | 'toYou'>): RoundBlow => ({ base: toBoss, parts: [], total: toBoss, hurt: toYou });
/** The results come so much later than without a blow (ms): the Jester waits as long, too. */
export const blowMs = (b: RoundBlow | null): number => (b && b.total + b.hurt > 0 ? timing(b).ends : 0);
