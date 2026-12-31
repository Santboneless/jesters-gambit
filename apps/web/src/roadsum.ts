// After a round in a fight (D-176, D-181, D-183) the blow is made before the results come: first what your bid did, then what every
// keepsake adds, then one × after the other; then both blows land in the same moment, yours on the boss and his on you. Never
// longer than a few seconds, however much there is to count; a click ends it, and with less motion there is nothing to wait for.
import { MATE_ID } from '@wizard/game-engine';
import type { Battle, Boss, Deed, RoundResult } from '@wizard/game-engine';
import { bossDid, isFierce, yourPoints } from './fightsum.ts';
import type { BossDid } from './fightsum.ts';
import { HIT_TIERS, breathOf, calmOf, markOf, noteOf, painOf, rollOf, sizeOf, stepOf, stopOf, towards } from './force.ts';
import type { HitSound } from './force.ts';

/** One line of the sum: a keepsake, or what the boss itself had to do with it. `name`: said below the number in its turn. */
export type Part = Omit<Deed, 'id'> & { id?: string; name?: string; what?: BossDid['what']; /** Whose plate it comes from (your partner's); without one a keepsake comes out of your bag, and the rest from the boss. */ seat?: string };
/** Everything about one round: what your bid was worth, what came to it, and what both lose in the end. */
export type RoundBlow = { base: number; parts: readonly Part[]; total: number; hurt: number; /** What the first number is, where it isn't simply your damage. */ word?: string;
  /** Which part of the boss's life it takes, and whether it is the last of it (D-209). */ share?: number; last?: boolean };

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
type Sum = Pick<RoundBlow, 'parts'> & Partial<RoundBlow>;
/**
 * When each part counts (those that do: `counts`) and how long the number runs then, when both blows set off, when they land,
 * how long the world stands still then, and when the results come (ms). The bigger it is the more room it gets, at most about
 * a second (D-209); a small one takes no longer than ever.
 */
export function timing(blow: Sum): { at: number[]; rolls: number[]; draws: number; goes: number; lands: number; stop: number; ends: number } {
  const real = blow.parts.filter(counts);
  const many = real.filter((p) => p.times).length;
  const pause = { times: Math.min(TIMES[0], TIMES[1] / Math.max(1, many)), adds: Math.min(ADDS[0], ADDS[1] / Math.max(1, real.length - many)) };
  let now = FIRST_MS;
  const at = real.map((p, i) => {
    // (The first one waits only for the number.)
    if (i || p.times) now += p.times ? pause.times : pause.adds;
    return now;
  });
  const { base = 0, total = 0, last = false } = blow;
  const all = sums({ base, parts: blow.parts, total });
  const size = sizeOf(total);
  // It stands again before the next one comes, and the last one long enough to be read before it flies.
  const room = (t: number, next = t + HANG_MS + breathOf(size)) => next - t - (next - t > 200 ? 80 : 20);
  const rolls = at.map((t, i) => Math.min(rollOf(all[i]!, all[i + 1]!), Math.max(40, room(t, at[i + 1]))));
  const goes = now + HANG_MS + breathOf(size);
  return { at, rolls, draws: now, goes, lands: goes + STRIKE_MS, stop: total ? stopOf(size) : 0, ends: goes + STRIKE_MS + SETTLE_MS + calmOf(size, last) };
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

/** The highest note there is: where `stepOf` never quite gets. */
const TOP = 22;
/** One sound of the count: `after` so many ms, `tier` (a size, or an octave: fx/synth.ts). */
export type Heard = { name: HitSound; volume: number; pitch: number; tier: number; after: number };
/**
 * What is heard at every part that counts (D-203, D-209). The number has a note, and the bigger it gets the higher that is
 * (`stepOf`): additions climb there step by step; a × is a hammer, and the number runs up to its new note. The big marks have
 * a fanfare each, richer from a thousand to a trillion; the others a few bells.
 */
export function heard(blow: Sum): Heard[][] {
  const { rolls } = timing(blow);
  const all = sums({ base: blow.base ?? 0, parts: blow.parts, total: blow.total ?? 0 });
  let [step, times] = [stepOf(all[0]!), 0];
  return blow.parts.filter(counts).map((p, k) => {
    const [from, to, roll] = [all[k]!, all[k + 1]!, rolls[k]!];
    const now: Heard[] = [];
    const say = (name: HitSound, volume: number, pitch = 1, tier = 0, after = 0) => now.push({ name, volume, pitch, tier, after });
    const note = (name: HitSound, volume: number, at: number, after = 0) => { const { octave, pitch } = noteOf(at); say(name, volume, pitch, octave, after); };
    const was = step;
    // Always a step up, also where little comes to much; but never far above the number's own note.
    if (to > from) step = Math.min(TOP, Math.max(stepOf(to), Math.min(step + 1, stepOf(to) + 4)));
    if (p.times) {
      times++;
      if (p.what === 'fury') say('fury', 0.9);
      else say('times', Math.min(1, 0.7 + 0.08 * times), 2 ** (Math.min(12, 2 * (times - 1)) / 12));
    } else if (p.what === 'slip') say('slip', 0.8);
    else if (p.id === 'worm') say('bite', 0.8);
    else if ((p.hit ?? 0) < 0) say('bounce', 0.8);
    else note('add', 0.8, Math.min(step, was + 1));
    // It runs up to its new note, whatever has made it so much more.
    if (to > from && (p.times || step > was + 1)) {
      const first = Math.max(0, Math.min(was, step - 3));
      const many = Math.min(roll < 100 ? 2 : 9, step - first);
      for (let i = 0; i < many; i++) note('pip', 0.6 + (0.3 * i) / many, first + Math.floor((i * (step - first)) / many), roll * (i / many) ** 0.8);
      note('bell', roll < 100 ? 0.55 : 0.9, step, roll);
    }
    const mark = markOf(from, to);
    if (mark) say('fanfare', 0.9, 1, mark - 1, p.times ? roll : 0);
    else if (passed(from, to)) note('mark', 0.8, step, p.times ? roll : 0);
    return now;
  });
}
/** Everything that is heard until it lands (`after`: since the number stood there). */
export function score(blow: Sum): Heard[] {
  const { base = 0, total = 0 } = blow;
  const { at, draws } = timing(blow);
  const first = blow.parts.filter(counts).flatMap((p, i) => (p.times ? [at[i]!] : []));
  const say = (name: HitSound, volume: number, after: number, pitch = 1): Heard => ({ name, volume, pitch, tier: 0, after });
  return [
    ...(base ? [say('sum', 0.8, 0)] : []),
    ...heard(blow).flatMap((all, i) => all.map((x) => ({ ...x, after: x.after + at[i]! }))),
    // Under three × and more something rises until the number has run its last step.
    ...(first.length > 2 && draws - first[0]! > 500 ? [say('riser', 0.4 + 0.5 * towards(sizeOf(total), 4), first[0]!, RISER_MS / (draws + 100 - first[0]!))] : []),
    ...(total ? [say('wind', 0.5 + 0.5 * towards(sizeOf(total), 4), draws)] : []),
  ];
}
const RISER_MS = 2000;
/** And when it lands. `force`: `forceOf`; `last`: it was the last of his life. */
export const landing = (force: number, last = false): Heard[] => [
  { name: 'blow', volume: 0.6 + 0.4 * towards(force, 2.5), pitch: 1, tier: Math.min(HIT_TIERS.blow, Math.round(force)), after: 0 },
  ...(last ? [{ name: 'fall' as const, volume: 0.8, pitch: 1, tier: Math.min(HIT_TIERS.fall, Math.floor(force / 2.2)), after: stopOf(force) }] : []),
];
/** His on you; `share`: of your life. */
export const landingOnYou = (share: number): Heard => ({ name: 'hurt', volume: Math.min(1, 0.6 + share), pitch: 1, tier: Math.round(painOf(share)), after: 0 });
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
export function roundBlow(boss: Boss, battle: Pick<Battle, 'blows' | 'max'>, r: RoundResult): RoundBlow & { own: readonly BossDid[]; mate: number } {
  const now = battle.blows.at(-1)!;
  const { you, mate, share } = yourPoints(boss, r);
  const own = bossDid(now, isFierce(boss, battle.blows.slice(0, -1), now.round));
  const theirs = Math.max(0, mate) * share;
  return {
    share: now.toBoss / battle.max.boss, last: now.boss === 0 || !!now.rose,
    base: Math.max(0, you) * share, ...(share < 1 ? { word: 'Half of your points' } : {}), total: now.toBoss, hurt: now.toYou, own, mate: theirs,
    parts: [...(theirs ? [{ name: `Half of ${boss.mate}'s`, hit: theirs, seat: MATE_ID }] : []), ...bossParts(own, boss)],
  };
}
/** The results come so much later than without a blow (ms): the Jester waits as long, too. */
export const blowMs = (b: RoundBlow | null): number => (b && b.total + b.hurt > 0 ? timing(b).ends : 0);
