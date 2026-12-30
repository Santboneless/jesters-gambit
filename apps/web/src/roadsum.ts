// After a round in a fight (D-176, D-181, D-183) the blow is made before the results come: first what your bid did, then what every
// keepsake adds, then one × after the other; then both blows land in the same moment, yours on the boss and his on you. Never
// longer than a few seconds, however much there is to count; a click ends it, and with less motion there is nothing to wait for.
import { MATE_ID } from '@wizard/game-engine';
import type { Battle, Boss, Deed, RoundResult } from '@wizard/game-engine';
import { bossDid, isFierce, yourPoints } from './fightsum.ts';
import type { BossDid } from './fightsum.ts';
import type { HitSound } from './fx/synth.ts';

/** One line of the sum: a keepsake, or what the boss itself had to do with it. `name`: said below the number in its turn. */
export type Part = Omit<Deed, 'id'> & { id?: string; name?: string; what?: BossDid['what']; /** Whose plate it comes from (your partner's); without one a keepsake comes out of your bag, and the rest from the boss. */ seat?: string };
/** Everything about one round: what your bid was worth, what came to it, and what both lose in the end. */
export type RoundBlow = { base: number; parts: readonly Part[]; total: number; hurt: number; /** What the first number is, where it isn't simply your damage. */ word?: string };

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

/** The n-th step up in D major without its half tones, as the music has it: a factor for the pitch. Two octaves are enough. */
export const stepUp = (n: number): number => 2 ** (Math.min(24, 12 * Math.floor(n / 5) + [0, 2, 4, 7, 9][n % 5]!) / 12);
/** What is heard at every part that counts (D-203): the additions climb step by step, a × is a hammer, a whole tone higher every time. */
export function heard(parts: readonly Part[]): { name: HitSound; volume: number; pitch: number }[] {
  let [adds, times] = [0, 0];
  return parts.filter(counts).map((p) => {
    if (p.what === 'fury') return { name: 'fury', volume: 0.9, pitch: 1 };
    if (p.times) { times++; return { name: 'times', volume: Math.min(1, 0.7 + 0.08 * times), pitch: 2 ** (Math.min(12, 2 * (times - 1)) / 12) }; }
    if (p.what === 'slip' || p.id === 'worm' || (p.hit ?? 0) < 0) return { name: p.what === 'slip' ? 'slip' : p.id === 'worm' ? 'bite' : 'bounce', volume: 0.8, pitch: 1 };
    return { name: 'add', volume: Math.min(1, 0.65 + 0.05 * adds), pitch: stepUp(adds++) };
  });
}
/** The number has passed 100, 1,000, 10,000 …: which of them, or 0. */
export function passed(from: number, to: number): number {
  const mark = 10 ** Math.floor(Math.log10(Math.max(1, to)));
  return mark >= 100 && from < mark ? mark : 0;
}

/** What the boss had to do with it, in the order it counts: its own missed bid, its armour, the others at its table, its fury. */
export const OWN: Record<BossDid['what'], string> = { slip: 'its own missed bid', armour: 'bounced off', shame: 'bids the others missed', fury: 'fury' };
/** Two against two: his helper may have missed it as well. */
export const ownWords = (what: BossDid['what'], boss?: Boss): string => (what === 'slip' && boss?.mate ? 'their missed bid' : OWN[what]);
/** What counts before the keepsakes, and is multiplied with them: its own missed bid (D-202). Everything else comes after them. */
export const slipsOf = (own: readonly BossDid[]): BossDid[] => own.filter((x) => x.what === 'slip');
export const restOf = (own: readonly BossDid[]): BossDid[] => own.filter((x) => x.what !== 'slip');
export const bossParts = (own: readonly BossDid[], boss?: Boss): Part[] => own.map(({ what, hit, times }) => ({ what, name: ownWords(what, boss)[0]!.toUpperCase() + ownWords(what, boss).slice(1), ...(hit ? { hit } : {}), ...(times ? { times } : {}) }));

/** A round of the story: your points, half of your partner's, and what the boss's own rules did (D-197). */
export function roundBlow(boss: Boss, battle: Pick<Battle, 'blows'>, r: RoundResult): RoundBlow & { own: readonly BossDid[]; mate: number } {
  const now = battle.blows.at(-1)!;
  const { you, mate, share } = yourPoints(boss, r);
  const own = bossDid(now, isFierce(boss, battle.blows.slice(0, -1), now.round));
  const theirs = Math.max(0, mate) * share;
  return {
    base: Math.max(0, you) * share, ...(share < 1 ? { word: 'Half of your points' } : {}), total: now.toBoss, hurt: now.toYou, own, mate: theirs,
    parts: [...(theirs ? [{ name: `Half of ${boss.mate}'s`, hit: theirs, seat: MATE_ID }] : []), ...bossParts(own, boss)],
  };
}
/** The results come so much later than without a blow (ms): the Jester waits as long, too. */
export const blowMs = (b: RoundBlow | null): number => (b && b.total + b.hurt > 0 ? timing(b).ends : 0);
