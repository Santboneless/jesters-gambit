// After a round in a fight (D-176, D-181) the blow is made before your eyes: first what your bid did, then what every keepsake
// adds, then one × after the other, and only then it lands: on the boss, and on its life. Never longer than a few seconds,
// however much there is to count, and at once with less motion or as soon as you go on.
import type { Deed } from '@wizard/game-engine';
import type { BossDid } from './road.ts';

/** One line of the sum: a keepsake, or what the boss itself had to do with it. */
export type Part = Omit<Deed, 'id'> & { id?: string };

/** The number stands alone for so long; what is added comes this fast; every × has its moment. Together never longer than the second one. */
const FIRST_MS = 640;
const ADDS = [150, 900] as const;
const TIMES = [430, 2300] as const;
/** The × flies to the number for so long before it counts. */
export const FLY_MS = 190;
/** The whole blow hangs in the air for a moment, and flies to the boss. */
const HANG_MS = 280;
export const STRIKE_MS = 210;

/** When each part counts, when the number sets off, and when it lands (ms after the results came). `total` 0: there is nothing to throw. */
export function timing(parts: readonly Part[], total: number): { counts: number[]; goes: number; lands: number } {
  const many = parts.filter((p) => p.times).length;
  const pause = { times: Math.min(TIMES[0], TIMES[1] / Math.max(1, many)), adds: Math.min(ADDS[0], ADDS[1] / Math.max(1, parts.length - many)) };
  let at = FIRST_MS;
  const counts = parts.map((p, i) => {
    // (The first one waits only for the number.)
    if (i || p.times) at += p.times ? pause.times : pause.adds;
    return at;
  });
  const goes = at + (total ? HANG_MS : 0);
  return { counts, goes, lands: goes + (total ? STRIKE_MS : 0) };
}

/** What the blow stands at after each of them, and at the end what the boss really lost. */
export function sums(base: number, parts: readonly Part[], total: number): number[] {
  let sum = base;
  const all = [base, ...parts.map(({ hit = 0, times = 1 }) => (sum = Math.max(0, Math.round((sum + hit) * times))))];
  all[all.length - 1] = total;
  return all;
}

/** What the boss had to do with it, in the order it counts: its own missed bid, its armour, its fury. */
export const bossParts = (own: readonly BossDid[]): Part[] => own.map(({ hit, times }) => ({ ...(hit ? { hit } : {}), ...(times ? { times } : {}) }));
