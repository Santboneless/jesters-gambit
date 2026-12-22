// How each character moves when its card is played (D-064). The parts and their joints come from
// tools/pixel-art/characters.py. A move is a set of tracks per part; times are shares of the show (0..1),
// distances are the drawing's units (32 = a card's width), angles are degrees, clockwise.
import type { Card } from '@wizard/game-engine';
import { artKey } from './cardart.ts';

type Track = (t: number) => number;
type Span = readonly [number, number];
type Tracks = {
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
const back = (x: number) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;

/**
 * Keyframes "time value, time value, …", starting and ending at 0. Between keys it eases; `!` after a value
 * rushes into it (a blow), `^` shoots past it and settles (a snap).
 */
function k(keys: string): Track {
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
const osc = (n: number, a: number, phase = 0): Track => (t) => a * Math.sin(t * n * 2 * Math.PI + phase) * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) ** 0.5;
/** Quick shivers between two times: a roar, a laugh. */
const shake = (a: number, from = 0.35, to = 0.8): Track => (t) => (t > from && t < to ? a * Math.sin(t * 150) * Math.sin(((t - from) / (to - from)) * Math.PI) : 0);
/** Thrown up `h` units and falling back between two times. */
const toss = (from: number, to: number, h: number): Track => (t) => (t > from && t < to ? -4 * h * ((t - from) / (to - from)) * (1 - (t - from) / (to - from)) : 0);
/** Turns over `n` times, seen from the side (a scale). */
const flips = (from: number, to: number, n: number): Track => (t) => (t > from && t < to ? Math.cos(((t - from) / (to - from)) * n * 2 * Math.PI) - 1 : 0);
const add = (...fs: Track[]): Track => (t) => fs.reduce((sum, f) => sum + f(t), 0);
const neg = (f: Track): Track => (t) => -f(t);

/** A left part and its mirror image on the right. */
function pair(l: string, r: string, q: Tracks): Record<string, Tracks> {
  return { [l]: q, [r]: { ...q, ...(q.r ? { r: neg(q.r) } : {}), ...(q.x ? { x: neg(q.x) } : {}), ...(q.b ? { b: neg(q.b) } : {}) } };
}
/** One of the Jester's three balls, going round above his head. */
function ball(x: number, y: number, phase: number): Tracks {
  const w = (t: number) => ease((t - 0.1) / 0.12) * (1 - ease((t - 0.78) / 0.12));
  const a = (t: number) => phase + t * 4.6 * Math.PI;
  return { x: (t) => (16 + 22 * Math.cos(a(t)) - x) * w(t), y: (t) => (4 + 19 * Math.sin(a(t)) - y) * w(t), s: (t) => 0.25 * w(t) };
}

export const MOVES: Record<string, Move> = {
  // Gnome: doffs his hat, and there is not much under it
  1: { ms: 1400, pop: 1.36, hit: 0.34, parts: {
    all: { y: add(k('.1 -2, .2 0, .3 -3, .4 0'), osc(3, 0.6)) }, head: { r: k('.18 0, .34 -5, .5 9, .64 2, .8 0') },
    hat: { y: k('.18 0, .34 -12^, .7 -12, .84 0!'), x: k('.18 0, .34 4, .7 4, .84 0'), r: k('.18 0, .34 24^, .5 14, .7 24, .84 0') },
    doff: { on: [[0.15, 0.86]], sy: k('.18 0, .34 .85^, .7 .85, .84 0!'), r: k('.18 0, .34 8, .7 8, .84 0') }, hand: { off: [[0.15, 0.86]] },
    grin: { on: [[0.26, 0.84]] }, lamp: { r: osc(2.5, 20), y: osc(3, 1.2) }, pack: { r: osc(3, 4) } } },
  // Goblin: flips a stolen coin, catches it, sniggers
  2: { ms: 1500, pop: 1.38, hit: 0.62, parts: {
    coin: { y: add(k('.16 2.5, .22 -1, .24 0'), toss(0.22, 0.62, 30), k('.6 0, .64 2, .7 0')), sx: flips(0.22, 0.62, 5), s: k('.22 0, .42 .5, .62 0') },
    toss: { y: k('.14 3, .22 -4!, .34 0, .58 -1, .63 3, .72 0'), r: k('.22 4, .34 0') }, head: { r: k('.24 0, .4 -11, .56 -4, .64 7, .8 5'), y: shake(0.8, 0.62, 0.9) },
    earL: { b: osc(4, 22) }, earR: { b: osc(4, -22) }, laugh: { on: [[0.64, 0.9]] }, sack: { s: k('.62 0, .68 .08, .76 0') } } },
  // Peasant: the village has had enough
  3: { ms: 1400, pop: 1.36, hit: 0.4, smear: ['fork'], parts: {
    fork: { y: k('.24 5, .4 -13!, .5 -9, .62 -13, .72 -9, .88 0'), r: k('.24 5, .4 -7!, .7 -6, .88 0') }, fist: { y: k('.24 3, .42 -9!, .52 -5, .64 -9, .74 -5, .88 0'), s: k('.24 0, .42 .3!, .8 .25') },
    shout: { on: [[0.28, 0.82]] }, head: { r: osc(3, 5), y: k('.24 1.6, .4 -2!, .8 -1') }, hat: { y: k('.24 0, .44 -5^, .56 0, .66 -3, .74 0'), r: k('.44 8, .7 0') }, all: { x: shake(0.7, 0.3, 0.75) } } },
  // Archer: draws, holds his breath, lets fly
  4: { ms: 1500, pop: 1.38, hit: 0.46, parts: {
    draw: { x: k('.2 0, .38 -3.4, .455 -3.4, .47 3!, .55 -2, .72 0') }, arrow: { x: k('.2 0, .38 -3.4, .455 -3.4, .47 0!, .6 90, .86 -9, .97 0'), off: [[0.59, 0.86]] }, drawn: { off: [[0.462, 0.9]], sx: k('.2 0, .38 .34, .455 .34, .47 0') },
    string: { on: [[0.462, 0.9]], x: (t) => (t > 0.46 && t < 0.62 ? Math.sin(t * 260) * (0.62 - t) * 9 : 0) }, bow: { r: k('.38 -2, .455 -2, .5 13^, .72 0') }, aim: { on: [[0.16, 0.47]] }, head: { r: k('.36 -4, .455 -4, .52 5, .7 0') }, quiver: { r: k('.46 0, .52 9, .66 0') }, all: { x: k('.36 -1, .46 -1, .5 -3.6^, .7 0'), r: k('.36 -2, .46 -2, .52 -5, .7 0') } } },
  // Monk: opens the book, and the light answers
  5: { ms: 1500, pop: 1.35, hit: 0.42, parts: {
    book: { off: [[0.28, 0.88]] }, open: { on: [[0.28, 0.88]], sx: k('.28 -.7, .42 .06^, .78 .06, .88 -.7'), y: k('.28 0, .5 -2, .8 -2'), sy: k('.28 0, .42 .06, .8 .06') },
    handR: { x: k('.28 0, .42 4^, .78 4, .88 0') }, cross: { y: k('.24 0, .44 -8, .74 -8, .88 0'), r: k('.44 -7, .74 -7') }, shut: { on: [[0.16, 0.86]] }, head: { r: k('.24 5, .44 -4, .76 -4'), y: k('.24 1, .44 -1') },
    halo: { on: [[0.38, 0.88]], s: add(k('.38 -.9, .5 .12^, .78 .05, .88 -.9'), osc(5, 0.05)) }, all: { y: k('.24 0, .48 -4, .76 -4') } } },
  // Witch: stirs, cackles, and it boils over
  6: { ms: 1500, pop: 1.37, hit: 0.46, parts: {
    ladle: { x: osc(3.5, 3.6), y: osc(3.5, 1.6, 1.6), r: osc(3.5, 6) }, pot: { x: shake(0.7, 0.3, 0.85), s: k('.4 0, .48 .08^, .8 .05') }, brew: { on: [[0.4, 0.9]], s: k('.4 -.9, .5 .25^, .7 .1, .9 -.8'), y: osc(6, 1) },
    head: { r: k('.18 6, .36 -4, .46 -13, .6 -8, .72 -13'), y: shake(0.7, 0.42, 0.85) }, cackle: { on: [[0.42, 0.56], [0.6, 0.72], [0.76, 0.86]] }, tip: { b: osc(2.5, 30) } } },
  // Knight: rears up, then the lance comes down and he charges
  7: { ms: 1600, pop: 1.40, hit: 0.5, smear: ['lance'], parts: {
    all: { r: k('.32 -15, .5 7!, .74 5, .9 0'), x: k('.32 -4, .5 9!, .72 8, .9 0'), y: k('.32 -2, .5 1!') }, lance: { r: k('.32 -10, .46 70!, .74 68, .9 0'), x: k('.44 0, .5 7!, .72 6, .88 0'), y: k('.32 -1, .46 3, .74 3, .9 0') },
    near: { r: k('.2 -30, .28 14, .36 -34, .5 24!, .66 -8, .8 0') }, far: { r: k('.2 16, .28 -26, .36 14, .5 -18!, .66 10, .8 0') }, neck: { r: k('.32 -9, .5 12!, .74 8') }, rider: { r: k('.32 7, .5 9!, .74 6') }, hand: { r: k('.46 26!, .74 26, .9 0') },
    tail: { b: osc(3, 38) }, plume: { b: osc(3, 34) } } },
  // Crusader: the sword goes up and comes across
  8: { ms: 1500, pop: 1.38, hit: 0.5, smear: ['sword'], parts: {
    arm: { r: k('.32 84, .4 88, .5 188!, .7 194, .92 0') }, sword: { r: k('.32 84, .4 78, .5 104!, .7 106, .92 0') }, shield: { x: k('.32 1.6, .5 5!, .7 4'), y: k('.32 -2, .5 3') }, eyes: { on: [[0.26, 0.84]] },
    head: { r: k('.34 -7, .5 9!, .72 6') }, cloak: { b: osc(2, 10), sx: k('.36 .12, .5 .3^, .72 .15') }, all: { x: k('.36 -2.4, .5 4!, .72 3'), r: k('.36 -4, .5 5!, .72 3') } } },
  // Troll: bellows and brings the club down
  9: { ms: 1500, pop: 1.40, hit: 0.5, smear: ['arm', 'club'], parts: {
    arm: { r: k('.34 26, .4 28, .5 -58!, .72 -54, .9 0'), y: k('.34 -6, .5 0!, .72 0'), x: k('.34 1, .5 -3!, .72 -3') }, club: { r: k('.34 12, .5 -22!, .72 -18') }, roar: { on: [[0.14, 0.44], [0.56, 0.78]] }, head: { r: k('.34 9, .5 -8!, .72 -5'), x: shake(0.8, 0.14, 0.44) },
    armL: { r: k('.34 -14, .5 10!'), y: k('.34 -3, .5 2!') }, all: { sy: k('.34 .05, .5 -.1!, .58 .03, .66 0'), sx: k('.5 .08!, .58 -.02, .66 0') } } },
  // Necromancer: the skull rises, and screams
  10: { ms: 1600, pop: 1.37, hit: 0.5, parts: {
    ...pair('armL', 'armR', { r: k('.4 88, .78 84, .94 0'), y: k('.4 -2, .78 -2') }), ...pair('claw', 'clawR', { r: add(k('.4 24, .78 24'), osc(7, 9)) }), skull: { y: k('.2 0, .44 -11, .5 -11, .56 -8, .78 -9, .94 0'), s: k('.44 .3, .52 1.15^, .76 1, .94 0'), r: osc(5, 7) }, scream: { on: [[0.47, 0.84]], y: k('.47 -2, .54 1.4^, .8 1') },
    glare: { on: [[0.26, 0.9]] }, head: { y: k('.44 -4, .8 -4'), r: osc(2, 5) }, cape: { sx: k('.44 .3, .8 .3'), b: osc(3, 8) }, all: { y: k('.44 -4, .8 -4') } } },
  // Queen: snaps her fan open, and looks up
  11: { ms: 1600, pop: 1.35, hit: 0.32, parts: {
    fan: { off: [[0.27, 0.9]] }, open: { on: [[0.27, 0.9]], s: k('.27 -.8, .36 .1^, .8 .08, .9 -.8'), r: k('.27 60, .36 0^') }, arm: { r: k('.18 -16, .28 -16, .36 9^, .46 -5, .54 8, .62 -5, .7 8, .78 -3, .9 0'), y: k('.18 1.4, .36 -3, .8 -3') },
    look: { on: [[0.42, 0.94]] }, head: { r: k('.2 7, .42 -8, .8 -7'), y: k('.42 -1.2, .8 -1') }, veil: { b: osc(2, 9), sx: k('.36 .15^, .8 .1') }, crown: { y: k('.32 0, .4 -1.6, .5 0') } } },
  // King: rises from the throne and points: you!
  12: { ms: 1500, pop: 1.37, hit: 0.46, smear: ['point'], parts: {
    body: { y: k('.2 2, .4 -7^, .76 -6, .92 0') }, armR: { off: [[0.28, 0.88]] }, point: { on: [[0.28, 0.88]], s: k('.28 -.7, .36 -.45, .46 .7!, .54 .5, .76 .5, .88 -.7'), x: k('.28 5, .46 -3!, .76 -3, .88 5'), y: k('.28 6, .46 -2!, .76 -2, .88 6') }, shout: { on: [[0.36, 0.8]] },
    head: { r: k('.3 6, .46 -8!, .76 -6'), y: shake(0.5, 0.46, 0.76) }, beard: { b: add(k('.46 -10, .6 6'), osc(3, 7)) }, crown: { y: k('.44 0, .52 -4^, .6 0') }, armL: { r: k('.4 12, .76 12') }, cape: { sx: k('.4 .35^, .76 .3'), b: osc(2, 8) } } },
  // Dragon: coils back, opens its jaws, and the fire comes
  13: { ms: 1800, pop: 1.40, hit: 0.42, parts: {
    neck: { b: k('.3 -30, .36 -30, .44 14!, .6 9, .74 14, .92 0'), r: k('.3 -4, .44 5!, .76 4') }, head: { r: k('.3 -15, .36 -15, .44 -6!, .6 -12, .74 -5, .92 0') }, jaw: { r: k('.28 7, .36 7, .43 42!, .78 40, .88 0') }, burn: { on: [[0.24, 0.86]] },
    wingF: { r: add(k('.3 16, .44 -18!, .6 8, .76 -10'), osc(2, 4)), sx: k('.44 .15!, .8 .05') }, wingB: { r: add(k('.3 -14, .44 16!, .6 -8, .76 9'), osc(2, 3)) }, tail: { b: osc(2.5, 34) }, claw: { y: k('.3 -3, .44 1!, .6 0'), r: k('.3 -9, .44 5!') }, all: { x: add(k('.32 -3, .44 1.6!, .76 1'), shake(0.9, 0.43, 0.8)), y: k('.32 -2, .44 0') } } },
  // Griffin: wings crack open, talons first
  14: { ms: 1500, pop: 1.42, hit: 0.48, parts: {
    ...pair('wingL', 'wingR', { r: k('.16 22, .3 -26!, .4 20, .5 -30!, .64 14, .78 -14, .92 0'), sx: k('.3 .12, .5 .2') }), all: { y: k('.18 2, .4 -9, .5 -2!, .7 -5, .9 0'), s: k('.4 0, .5 .24!, .72 .12') },
    legL: { y: k('.4 -5, .5 -8!, .72 -6'), s: k('.4 .1, .5 .75!, .72 .5'), r: k('.5 10, .72 6') }, legR: { y: k('.4 -5, .5 -8!, .72 -6'), s: k('.4 .1, .5 .75!, .72 .5'), r: k('.5 -10, .72 -6') }, jaw: { y: k('.4 0, .48 4!, .74 3.4, .82 0') }, beak: { y: k('.48 -.8, .74 -.8') }, head: { r: osc(2.5, 6), y: k('.4 -2, .5 2!') }, tail: { b: osc(3, 40) } } },
  // Golem: both fists up, both fists down
  15: { ms: 1500, pop: 1.40, hit: 0.5, smear: ['armL', 'armR', 'fistL', 'fistR'], parts: {
    ...pair('armL', 'armR', { r: k('.34 138, .4 142, .5 -10!, .74 -8, .9 0'), y: k('.34 -2, .5 3!, .74 3') }), ...pair('fistL', 'fistR', { r: k('.34 20, .5 -6!'), s: k('.34 .1, .5 .35!, .74 .25') }), flare: { on: [[0.24, 0.88]] }, core: { on: [[0.24, 0.88]] }, head: { y: k('.34 -2, .5 4!, .74 3') },
    all: { sy: k('.36 .07, .5 -.12!, .58 .03, .66 0'), sx: k('.36 -.02, .5 .1!, .58 -.02, .66 0'), y: k('.36 -3, .5 1!') } } },
  // Minotaur: paws, snorts, and charges
  16: { ms: 1500, pop: 1.40, hit: 0.5, parts: {
    head: { y: k('.2 3, .4 6, .5 -4!, .74 -3, .9 0'), s: k('.4 -.06, .5 .55!, .74 .42, .9 0'), r: add(osc(3, 5), k('.4 0, .5 -5!')) }, jaw: { y: k('.44 0, .5 4.6!, .76 4, .84 0') }, ring: { r: osc(4, 30) }, armL: { y: k('.16 -4, .24 2!, .3 0'), x: k('.5 -3!, .74 -2') }, armR: { y: k('.26 -4, .34 2!, .4 0'), x: k('.5 3!, .74 2') },
    all: { x: shake(0.8, 0.5, 0.78), y: k('.4 2, .5 -2!') } } },
  // Hydra: three heads, three bites
  17: { ms: 1700, pop: 1.40, hit: 0.62, parts: {
    neckL: { b: k('.2 16, .3 -30!, .4 -22, .54 8, .7 -8, .9 0'), r: k('.2 4, .3 -9!, .5 0') }, headL: { r: k('.2 10, .3 -8!, .5 0') }, jawL: { r: k('.16 -30, .27 -34, .31 0!, .56 0, .64 -26, .84 -22, .9 0') }, neckR: { b: k('.34 -16, .44 30!, .54 22, .7 -4, .9 0'), r: k('.34 -4, .44 9!, .6 0') }, headR: { r: k('.34 -10, .44 8!, .6 0') }, jawR: { r: k('.28 30, .41 34, .45 0!, .56 0, .64 26, .84 22, .9 0') },
    neckM: { y: k('.48 5, .62 -6!, .78 -5'), b: osc(2, 9) }, headM: { s: k('.48 -.08, .62 .5!, .78 .4, .92 0'), y: k('.62 -3!, .78 -2') }, jawM: { y: k('.48 0, .58 4.4, .8 4, .88 0') }, tail: { b: osc(3, 34) } } },
  // Basilisk: rises, spreads its hood, and looks at you
  18: { ms: 1600, pop: 1.42, hit: 0.5, parts: {
    body: { y: k('.24 5, .46 -7, .52 -7, .76 -6, .92 0'), r: osc(1.5, 6) }, hood: { sx: k('.24 -.45, .46 .22^, .76 .18, .92 0'), sy: k('.46 .06, .76 .06') }, head: { s: k('.4 0, .5 .3!, .76 .2'), y: k('.4 -1, .5 3!, .76 2'), r: osc(1.5, 7) }, jaw: { y: k('.42 0, .5 4!, .76 3.4, .84 0') },
    stare: { on: [[0.44, 0.88]], s: osc(6, 0.18) }, tongue: { on: [[0.14, 0.2], [0.25, 0.31], [0.35, 0.4], [0.56, 0.74]] }, crown: { y: k('.44 0, .52 -2.4^, .6 0') } } },
  // Kraken: arms everywhere, the ship goes down
  19: { ms: 1700, pop: 1.40, hit: 0.54, parts: {
    body: { y: k('.2 5, .42 -6^, .78 -5, .94 0'), s: k('.42 .06, .54 .14!, .78 .1') }, brow: { y: k('.2 2.4, .42 -1.6, .54 1.6!, .78 1') }, maw: { on: [[0.46, 0.86]], s: k('.46 -.5, .56 .2^, .78 .15, .86 -.5') }, ship: { r: k('.24 -10, .34 12, .44 -14, .54 -52!, .7 -64, .84 -30, .96 0'), y: k('.44 -7, .54 -2!, .74 16, .86 12, .97 0') },
    arm1: { b: add(osc(2, 26), k('.44 -20, .54 26!')), r: k('.44 -10, .54 8!') }, arm2: { b: add(osc(2.5, 28, 1), k('.44 -22, .54 22!')), r: k('.42 -14, .54 6!') }, arm3: { b: osc(2.4, 34, 2), r: k('.42 -12, .7 10') }, arm4: { b: osc(2, 34, 3), r: k('.42 16, .54 -8!') }, back1: { b: osc(2, 30, 1.5), r: k('.42 -8, .7 6') }, back2: { b: osc(2.2, 30, 0.5), r: k('.42 8, .7 -6') }, sea: { x: osc(2, 2.4), y: k('.42 -1.6, .56 1.2, .7 0') } } },
  // Phoenix: three beats of the wings and it is free
  20: { ms: 1700, pop: 1.40, hit: 0.46, parts: {
    ...pair('wingL', 'wingR', { r: k('.14 20, .28 -34!, .36 22, .48 -38!, .58 18, .7 -26!, .84 6, .94 0'), sx: k('.28 .1, .48 .22, .7 .1') }), ...pair('tipL', 'tipR', { r: k('.18 16, .32 -30, .4 20, .52 -32, .62 16, .74 -20, .88 0') }), all: { y: k('.14 4, .3 -8, .36 -6, .5 -15, .58 -13, .72 -15, .94 0') },
    head: { r: k('.14 6, .46 -9, .76 -6') }, beak: { r: k('.4 8, .74 8') }, low: { on: [[0.36, 0.8]], y: k('.36 0, .46 1.6, .76 1.4') }, tail: { b: osc(3, 22), sy: k('.5 .4, .74 .3') }, tailL: { b: osc(3, 30), r: k('.5 -14, .74 -10') }, tailR: { b: osc(3, 30, 1), r: k('.5 14, .74 10') } } },
  // Lich: the jaw drops, the crown floats, the gem burns
  21: { ms: 1700, pop: 1.42, hit: 0.5, parts: {
    jaw: { y: (t) => (t > 0.16 && t < 0.42 ? 1.6 + 1.6 * Math.sin(t * 170) : t >= 0.42 && t < 0.86 ? 5.4 * ease((t - 0.42) / 0.05) * (1 - ease((t - 0.8) / 0.06)) : 0) }, glare: { on: [[0.3, 0.92]], s: osc(8, 0.2) }, crown: { y: add(k('.3 0, .48 -7, .76 -7, .92 0'), osc(4, 0.7)), r: osc(2, 9) }, gem: { y: k('.24 0, .48 -4, .76 -4'), s: k('.3 0, .5 .75^, .76 .6, .92 0') },
    head: { r: osc(2, 6), y: k('.48 -5, .76 -5'), s: k('.4 0, .5 .16^, .76 .1') }, ...pair('armL', 'armR', { r: k('.48 -26, .76 -22'), y: k('.48 -3, .76 -3') }), cape: { sx: k('.48 .4^, .76 .3'), b: osc(3, 8) }, all: { y: k('.48 -5, .76 -5') } } },
  // Giant: heaves the boulder up, and lets go
  22: { ms: 1700, pop: 1.40, hit: 0.54, smear: ['rock'], parts: {
    rock: { y: k('.24 6, .42 -9, .46 -9, .54 24!, .6 24, .86 -40, .96 0!'), s: k('.42 0, .54 1.25!, .6 1.25, .61 0'), r: k('.42 -6, .54 18!, .6 18, .61 0'), off: [[0.555, 0.87]] }, ...pair('armL', 'armR', { y: k('.24 5, .42 -5, .46 -5, .54 5!, .7 3, .86 -2'), r: k('.42 6, .54 -46!, .72 -38, .9 0'), sy: k('.24 -.2, .42 .15, .54 0') }), roar: { on: [[0.3, 0.8]] },
    head: { y: k('.24 3, .42 -2, .54 3!, .74 1'), r: osc(3, 5) }, body: { sy: k('.24 -.08, .42 .08, .54 -.1!, .64 0') }, all: { y: k('.24 1, .42 -3, .54 1!') } } },
  // Unicorn: rears, and the horn catches the light
  23: { ms: 1600, pop: 1.42, hit: 0.5, parts: {
    all: { r: k('.2 -4, .4 15, .5 13, .64 -2, .8 0'), y: k('.4 -5, .5 -5, .64 0') }, neck: { r: k('.2 6, .4 9, .5 -9!, .72 -6') }, head: { r: k('.2 8, .4 15, .5 -12!, .72 -8') }, horn: { s: k('.42 0, .52 .35^, .74 .2') }, legF: { r: k('.2 -8, .32 24, .42 -14, .5 24, .62 0'), y: k('.4 -4, .6 0') }, legB: { r: k('.2 12, .32 -16, .42 18, .5 -12, .62 0'), y: k('.4 -4, .6 0') },
    mane1: { b: osc(3, 38) }, mane2: { b: osc(2.5, 34, 0.6) }, mane3: { b: osc(2.5, 34, 1.2) } } },
  // Cyclops: the eye finds you
  24: { ms: 1600, pop: 1.40, hit: 0.54, parts: {
    iris: { x: k('.14 0, .2 -3.6, .3 -3.6, .36 3.8, .44 3.8, .5 0^'), y: k('.2 .8, .3 .8, .36 -1, .44 -1, .5 0'), s: k('.44 0, .54 -.35!, .74 .25, .88 0') }, blink: { on: [[0.31, 0.34], [0.47, 0.5]] }, lid: { y: k('.47 1.4, .54 -2.2^, .8 -1.6') }, grin: { on: [[0.5, 0.88]] }, head: { s: k('.46 -.04, .56 .45!, .78 .36, .94 0'), r: k('.2 -7, .3 -7, .38 7, .45 7, .54 0'), y: k('.46 1, .56 3!, .78 2') }, white: { s: k('.47 0, .54 .1^, .8 .06') }, hand: { y: k('.46 3, .56 -4!, .74 -3'), x: k('.56 4, .74 3') } } },
  // Sphinx: the statue wakes
  25: { ms: 1700, pop: 1.42, hit: 0.5, parts: {
    ...pair('wingL', 'wingR', { r: k('.2 34, .3 36, .44 -16^, .6 6, .74 -14, .92 0'), sx: k('.2 -.25, .3 -.25, .46 .2^, .76 .1') }), gaze: { on: [[0.38, 0.9]], sx: k('.38 -.6, .5 .7^, .76 .4, .9 -.6') }, head: { y: k('.24 2, .46 -4, .76 -3'), s: k('.4 0, .5 .16^, .76 .1') }, pawL: { y: k('.24 -9, .36 -10, .5 2!, .7 0'), s: k('.36 .15, .5 .4!, .74 .2'), r: k('.3 14, .5 -8!') }, pawR: { y: k('.5 1') }, body: { sy: k('.24 -.05, .46 .06, .76 .04') } } },
  // Siren: one long note, and the sea listens
  26: { ms: 1700, pop: 1.43, hit: 0.4, parts: {
    body: { y: k('.18 3, .4 -5, .78 -4, .94 0') }, head: { r: k('.18 6, .4 -9, .56 -13, .78 -9') }, sing: { on: [[0.32, 0.86]], s: osc(9, 0.18) }, arm: { off: [[0.24, 0.88]] }, reach: { on: [[0.24, 0.88]], r: k('.24 -50, .4 8^, .56 -4, .78 6, .88 -50') }, tail: { b: osc(2, 24), r: k('.4 6, .56 -8, .78 4') }, hairF: { b: osc(2, 20) }, hairB: { b: osc(2, 24, 0.7) }, sea: { x: osc(2, 2.6), y: k('.4 -1.4, .6 .6') } } },
  // Archmage: the circle opens and he leaves the ground
  27: { ms: 1700, pop: 1.42, hit: 0.46, parts: {
    ring: { r: (t) => 480 * ease(t), s: k('.2 .2, .42 .8^, .78 .6') }, ring2: { on: [[0.36, 0.92]], r: (t) => -200 * t, s: k('.36 -.9, .5 .06^, .78 0, .92 -.9') }, eyes: { on: [[0.32, 0.9]] }, ...pair('armL', 'armR', { r: k('.2 -8, .42 16, .78 12'), y: k('.2 2, .42 -5, .78 -4') }), beard: { b: osc(2, 16) }, cape: { sx: k('.44 .35^, .78 .25'), b: osc(3, 10) }, head: { r: osc(1, 5), y: k('.44 -1') }, all: { y: add(k('.2 2, .48 -10, .78 -9, .95 0'), osc(4, 0.5)) } } },
  // Angel: the wings unfold, the sword is raised
  28: { ms: 1700, pop: 1.42, hit: 0.46, parts: {
    ...pair('wingL', 'wingR', { r: k('.2 38, .28 38, .44 -14^, .6 5, .76 -10, .92 0'), s: k('.2 -.12, .28 -.12, .46 .16^, .76 .1') }), ...pair('lowL', 'lowR', { r: k('.2 24, .28 24, .46 -12^, .76 -8, .92 0') }), armS: { r: k('.26 -8, .44 112^, .76 108, .94 0'), y: k('.44 -1') }, sword: { r: k('.26 6, .44 -98^, .76 -96, .94 0'), s: k('.44 .15^, .76 .15') }, light: { on: [[0.42, 0.9]], r: (t) => 50 * t, s: k('.42 -.9, .54 0^, .78 -.1, .9 -.9') },
    halo: { s: k('.42 0, .52 .2^, .78 .1') }, head: { r: k('.24 7, .46 -5, .78 -4') }, all: { y: k('.24 3, .5 -11, .78 -10, .95 0') } } },
  // Demon: laughs, and reaches out of the card
  29: { ms: 1700, pop: 1.42, hit: 0.5, smear: ['claw'], parts: {
    laugh: { on: [[0.13, 0.42], [0.62, 0.88]] }, claw: { on: [[0.36, 0.86]], s: k('.36 -.85, .42 -.7, .5 .5!, .56 .36, .74 .4, .86 -.85'), y: k('.36 5, .5 -3!, .74 -3, .86 5'), r: k('.42 -14, .5 6!, .6 -4, .74 3') }, hand: { y: k('.4 0, .5 5!, .74 5') }, blaze: { y: k('.4 0, .5 5!, .74 5'), s: osc(8, 0.16) }, ...pair('wingL', 'wingR', { r: k('.18 14, .32 -18, .42 12, .5 -22!, .74 -14, .92 0'), sx: k('.5 .15!, .74 .1') }),
    head: { y: add(shake(0.9, 0.13, 0.42), shake(0.9, 0.6, 0.88)), r: k('.28 -6, .5 5!, .74 -4') }, all: { s: k('.42 0, .5 .06!, .74 .04') } } },
  // Titan: throws the storm at the table
  30: { ms: 1600, pop: 1.44, hit: 0.5, smear: ['armR', 'bolt'], parts: {
    armR: { r: k('.34 24, .4 26, .5 -88!, .72 -82, .92 0'), y: k('.34 -3, .5 2!, .72 2') }, bolt: { off: [[0.5, 0.9]], r: k('.34 14, .5 -40!, .52 0'), s: k('.2 0, .4 .4, .5 .5, .52 0, .9 -.8, .98 0') }, roar: { on: [[0.28, 0.84]] }, head: { r: k('.36 9, .5 -9!, .72 -6'), y: shake(0.6, 0.28, 0.5) }, beard: { b: add(osc(3, 12), k('.36 12, .5 -16!')) }, crown: { y: k('.48 0, .54 -3^, .62 0') },
    armL: { r: k('.36 -12, .5 14!') }, cape: { sx: k('.36 .3, .5 .5!, .74 .3'), b: osc(2, 12) }, cloud: { x: osc(1.5, 3) }, all: { x: k('.36 2.4, .5 -3!, .72 -2'), r: k('.36 4, .5 -5!, .72 -3') } } },
  // Wizard: opens his arms and the night comes out
  wizard: { ms: 1900, pop: 1.48, hit: 0.44, parts: {
    ...pair('armL', 'armR', { r: k('.2 6, .42 -78^, .76 -72, .94 0'), y: k('.42 -2, .76 -2') }), orb: { y: k('.2 2, .42 -9, .78 -10, .94 0'), s: k('.2 -.15, .44 1.1^, .6 .9, .78 1, .94 0'), r: (t) => 360 * ease(t) }, stars: { on: [[0.36, 0.92]], r: (t) => 220 * t, s: k('.36 -.9, .52 .2^, .78 .1, .92 -.9') }, eyes: { on: [[0.3, 0.92]] }, tip: { b: osc(2.5, 26) }, beard: { b: osc(2, 14) },
    hat: { y: k('.4 0, .48 -2.4^, .6 0') }, head: { r: osc(1, 4) }, cape: { sx: k('.42 .45^, .78 .35'), b: osc(3, 8) }, all: { y: add(k('.2 2.4, .48 -9, .78 -8, .95 0'), osc(4, 0.5)) } } },
  // Jester: three balls and your nerves in the air
  jester: { ms: 1900, pop: 1.44, hit: 0.4, parts: {
    ball1: ball(2.4, 21, Math.PI), ball2: ball(6, 16.6, Math.PI * 1.667), ball3: ball(29.6, 21, Math.PI * 0.333), handL: { y: osc(7, 4), r: osc(3.5, 12) }, handR: { y: osc(7, -4), r: osc(3.5, 12) }, hornL: { b: osc(4, 36) }, hornR: { b: osc(4, 36, 0.8) }, hornM: { b: osc(4, 32, 1.6) }, laugh: { on: [[0.36, 0.56], [0.62, 0.9]] }, head: { r: osc(3, 13), y: add(osc(6, 1.2), shake(0.8, 0.36, 0.9)) }, ruff: { s: osc(6, 0.05) }, all: { y: add(k('.12 2, .22 -4, .3 0, .4 -5, .5 0, .6 -4, .7 0')), r: osc(1.5, 5) } } },
};

/** The figure stands here (units): it grows and leans from this spot. */
export const FOOT = { x: 16, y: 32 } as const;
const OUT = 0.13;
const BACK = 0.87;
/** How far the character is out of the card (0 = in it), with a small overshoot. */
export function outOfCard(t: number): number {
  if (t < 0 || t > 1) return 0;
  if (t < OUT) return back(t / OUT);
  return t < BACK ? 1 : 1 - ease((t - BACK) / (1 - BACK));
}

export type Pose = { r: number; x: number; y: number; sx: number; sy: number; b: number; on: boolean; off: boolean };
const within = (spans: readonly Span[] | undefined, t: number) => !!spans?.some(([a, b]) => t >= a && t < b);
/** Where a part is at time t. */
export function pose(move: Move, part: string, t: number): Pose {
  const q = move.parts[part];
  if (!q) return { r: 0, x: 0, y: 0, sx: 1, sy: 1, b: 0, on: false, off: false };
  const s = 1 + (q.s?.(t) ?? 0);
  return { r: q.r?.(t) ?? 0, x: q.x?.(t) ?? 0, y: q.y?.(t) ?? 0, sx: s * (1 + (q.sx?.(t) ?? 0)), sy: s * (1 + (q.sy?.(t) ?? 0)), b: q.b?.(t) ?? 0, on: within(q.on, t), off: within(q.off, t) };
}

export const moveOf = (card: Card): Move => MOVES[artKey(card)]!;
export const showMs = (card: Card) => moveOf(card).ms;
/** From the start of the show to the blow. */
export const hitMs = (card: Card) => Math.round(moveOf(card).ms * moveOf(card).hit);
