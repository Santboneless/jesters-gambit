// The keyframe kit a character's move is written with (moves.ts, clockwork.ts).

export type Track = (t: number) => number;
export type Span = readonly [number, number];
export type Tracks = {
  /** Turn around the joint, shift, grow (added to 1), and bend toward the tip. */
  r?: Track; x?: Track; y?: Track; s?: Track; sx?: Track; sy?: Track; b?: Track;
  /** When an extra part (an open mouth, the drawn fan) shows, and when a normal part is hidden. */
  on?: readonly Span[]; off?: readonly Span[];
};
export type Move = {
  ms: number;
  /** Size outside the card (1 = as in the card). */
  pop: number;
  /** When the blow lands: sparks, shaking and the smear go by it. */
  hit: number;
  /** Parts that leave a smear just before the hit. */
  smear?: readonly string[];
  parts: Record<string, Tracks>;
};

export function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}
export const back = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;

/**
 * Keyframes "time value, time value, …", starting and ending at 0. Between keys it eases; `!` after a value
 * rushes into it (a blow), `^` shoots past it and settles (a snap).
 */
export function k(keys: string): Track {
  const list = keys.split(',').map((q) => {
    const [t, v] = q.trim().split(' ') as [string, string];
    return { t: Number(t), v: parseFloat(v), how: v.at(-1)! };
  });
  if (list[0]!.t > 0) list.unshift({ t: 0, v: 0, how: '' });
  if (list.at(-1)!.t < 1) list.push({ t: 1, v: 0, how: '' });
  return (t) => {
    const i = list.findIndex((q) => q.t >= t);
    if (i <= 0) return i ? 0 : list[0]!.v;
    const a = list[i - 1]!;
    const b = list[i]!;
    const x = (t - a.t) / (b.t - a.t || 1);
    return a.v + (b.v - a.v) * (b.how === '!' ? x * x * x : b.how === '^' ? back(x) : ease(x));
  };
}
/** Back and forth `n` times by up to `a`, fading in and out. */
export const osc = (n: number, a: number, phase = 0): Track => (t) => a * Math.sin(t * n * 2 * Math.PI + phase) * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) ** 0.5;
/** Quick shivers between two times: a roar, a laugh. */
export const shake = (a: number, from = 0.35, to = 0.8): Track => (t) => (t > from && t < to ? a * Math.sin(t * 150) * Math.sin(((t - from) / (to - from)) * Math.PI) : 0);
/** Thrown up `h` units and falling back between two times. */
export const toss = (from: number, to: number, h: number): Track => (t) => (t > from && t < to ? -4 * h * ((t - from) / (to - from)) * (1 - (t - from) / (to - from)) : 0);
/** Turns over `n` times, seen from the side (a scale). */
export const flips = (from: number, to: number, n: number): Track => (t) => (t > from && t < to ? Math.cos(((t - from) / (to - from)) * n * 2 * Math.PI) - 1 : 0);
export const add = (...fs: Track[]): Track => (t) => fs.reduce((sum, f) => sum + f(t), 0);
export const neg = (f: Track): Track => (t) => -f(t);

/** A left part and its mirror image on the right. */
export function pair(l: string, r: string, q: Tracks): Record<string, Tracks> {
  return { [l]: q, [r]: { ...q, ...(q.r ? { r: neg(q.r) } : {}), ...(q.x ? { x: neg(q.x) } : {}), ...(q.b ? { b: neg(q.b) } : {}) } };
}
