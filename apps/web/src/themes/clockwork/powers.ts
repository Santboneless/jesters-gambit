// The Clockwork Court's high cards 23, 24 and 26 to 30: the wonders and the powers of nature. Moves, effects, sounds and loudness of each, side by side
// (drawings: tools/pixel-art/clockwork_powers.py; helpers shared with the others in moves.ts, effects.ts and sounds.ts).
import { add, ease, flips, k, osc, pair, shake, toss } from '../../art/movekit.ts';
import type { Move, Track } from '../../art/movekit.ts';
import { ARC, CLOUD, DUST, FIRE, HOLY, PARTY, SMOKE, SOOT, rnd } from '../../fx/cardfx.ts';
import type { Fx, Ramp } from '../../fx/cardfx.ts';
import { D4, FADE, RISE, SWELL, beats, semi } from '../../fx/cardsounds.ts';
import type { Snd } from '../../fx/cardsounds.ts';
import { BRASS, STEAM, jet, scrap } from './effects.ts';
import type { THINGS as Things } from './effects.ts';
import { hiss, ratchet, tick } from './sounds.ts';

const TAU = Math.PI * 2;
/** Turns `a` degrees by `hit`, waits there until `go`, and turns on to `b` (a whole number of turns). */
const orbit = (a: number, hit: number, go: number, b: number): Track => (t) => (t < hit ? a * ease(t / hit) : t < go ? a : a + (b - a) * ease((t - go) / (0.97 - go)));
/** The telescope's tubes slide out along its axis. */
const out = (keys: string) => ({ x: (t: number) => 0.8 * k(keys)(t), y: (t: number) => -0.6 * k(keys)(t) });

export const MOVES: Record<string, Move> = {
  // Carousel: up and down, up and down, as for forty years. Then something gives way, and it is the pole
  23: { ms: 1850, pop: 1.42, hit: 0.5, parts: {
    pole: { r: k('.4 0, .46 -5, .5 6!, .62 74, .9 74, .93 0'), y: k('.42 0, .5 -4!, .62 6, .9 6, .93 -34, .99 0!'), x: k('.5 0, .62 16, .9 16, .93 0'), off: [[0.62, 0.93]] },
    all: { y: add((t) => (t < 0.4 ? -3.4 * Math.sin((t / 0.4) * 2 * TAU) : 0), k('.4 0, .46 3, .54 -12!, .62 0!'), toss(0.62, 0.74, 7), toss(0.74, 0.86, 5)), r: k('.46 0, .54 -9!, .64 8, .76 -7, .88 0'), x: k('.46 0, .56 -5, .68 5, .8 -3, .9 0') },
    wild: { on: [[0.42, 0.9]], s: osc(9, 0.1) }, neigh: { on: [[0.47, 0.72], [0.76, 0.86]], sy: k('.46 -.2, .53 .3^, .7 .1') }, head: { r: add(k('.2 4, .4 -4, .5 -12!, .64 11, .78 -8, .9 0'), osc(2, 3)), y: k('.46 1.6, .54 -3!, .7 0'), s: k('.46 0, .54 .2!, .84 .12') },
    ...pair('legL', 'legR', { r: add(k('.44 -10, .52 44!, .62 -16, .7 36, .78 -12, .86 24, .94 0'), osc(2, 5)), y: k('.52 -5!, .66 0, .72 -4, .84 0') }), plume: { b: osc(5, 38), sy: k('.5 .2^, .8 .1') }, mane: { s: osc(6, 0.07) }, tail: { b: osc(4, 44) } } },
  // Stargazer: looks here, looks there, focuses; looks again. There you are
  24: { ms: 1850, pop: 1.42, hit: 0.62, smear: ['t3'], parts: {
    tube: { r: k('.1 0, .2 -46, .3 14, .38 -20, .46 0, .54 -12, .62 52!, .84 46, .96 0') }, t2: out('.14 -4, .22 2, .3 -2, .4 3, .54 -5, .62 5!, .84 4'), t3: out('.14 -9, .22 3, .3 -5, .4 5, .54 -11, .62 10!, .84 8'), pivot: { r: k('.1 0, .2 -120, .3 40, .46 0, .62 160!, .96 0') }, dome: { r: k('.2 -3, .3 3, .46 0, .62 -4!, .8 0') },
    pupil: { x: k('.12 0, .2 -2.2, .3 1.4, .38 -1.6, .46 .8, .9 0'), y: k('.12 0, .2 -1.2, .46 .4, .9 0'), s: k('.46 0, .52 -.4!, .62 .5^, .84 .3, .92 0') }, peek: { on: [[0.47, 0.88]], s: k('.46 -.3, .52 .24^, .84 .1') }, eyeL: { s: k('.46 0, .52 .2^, .84 .1') },
    ...pair('browL', 'browR', { y: k('.12 1, .4 1.6, .5 -4.6^, .84 -4, .94 0'), r: k('.4 6, .5 -10^, .84 -8') }), ...pair('tashL', 'tashR', { r: add(k('.4 -6, .5 14^, .62 -22!, .8 10, .94 0'), osc(4, 5)) }), beard: { b: add(osc(3, 14), k('.6 0, .66 -34!, .8 14, .94 0')) }, nose: { r: osc(3, 8) },
    all: { x: k('.56 1.4, .63 -4!, .8 -1'), y: k('.42 -1, .54 2, .62 -3!, .78 0'), r: k('.54 2, .63 -6!, .8 0') } } },
  // Magnet: switched on, it wants everything; everything comes. Then somebody switches it off
  26: { ms: 1900, pop: 1.44, hit: 0.5, parts: {
    lids: { y: k('.12 1.2, .24 1.6, .3 -5!, .72 -5, .82 1.6, .92 0'), off: [[0.29, 0.72]] }, lust: { on: [[0.28, 0.72]], s: add(k('.28 -.4, .34 .16^, .7 .1'), shake(0.08, 0.3, 0.72)) }, eyes: { r: (t) => (t > 0.72 && t < 0.92 ? 9 * Math.sin(t * 90) * (0.92 - t) * 5 : 0) }, mouth: { sx: k('.24 -.1, .34 .16^, .5 .2, .72 -.2, .84 0'), sy: k('.3 0, .36 .5^, .5 .7, .72 -.3, .84 0') },
    pile: { on: [[0.455, 0.76]], s: k('.455 .36, .5 0!, .53 .06, .7 0, .74 .05, .76 .2'), r: k('.455 26, .5 0!, .7 0, .76 -8!'), y: k('.7 0, .76 7!, .77 0') }, arc: { sy: osc(17, 0.5), sx: k('.28 0, .34 .2^, .7 .2, .73 -.9!, .84 -.9, .94 0'), s: shake(0.2, 0.28, 0.72) }, bits: { x: shake(0.8, 0.28, 0.5), y: k('.28 0, .5 1.4, .72 0, .78 3!, .88 0') }, screwL: { r: k('.28 0, .36 20^, .72 0') }, screwR: { r: (t) => 360 * ease((t - 0.2) / 0.6) },
    ...pair('footL', 'footR', { r: k('.28 0, .36 -7^, .5 9!, .72 6, .78 -8!, .9 0'), y: k('.36 0, .5 -1.4!, .72 0') }), body: { sy: k('.22 -.05, .32 .08^, .5 -.12!, .56 .04, .72 0, .77 .1!, .9 0'), sx: k('.32 -.03, .5 .08!, .56 0') }, all: { x: shake(1, 0.3, 0.52), y: k('.24 1.6, .34 -4^, .48 -4, .52 0!, .72 0, .77 -7!, .85 0!'), r: k('.32 0, .4 -4, .46 4, .5 0!, .62 -2, .72 0, .77 5!, .88 0') } } },
  // Tempest: one pull at the lever, and the weather in her hair wakes up
  27: { ms: 1900, pop: 1.44, hit: 0.48, parts: {
    lever: { r: k('.12 0, .34 13, .47 -36!, .84 -34, .96 0') }, armR: { x: k('.12 0, .34 3, .47 -9!, .84 -8.6, .96 0'), y: k('.34 -1, .47 2.6!, .84 2.4, .96 0') }, armL: { r: add(k('.34 -14, .5 -30^, .84 -24, .95 0'), osc(4, 5)), y: k('.34 2, .5 -7!, .84 -6, .95 0'), x: k('.34 0, .5 -4!, .84 -3.4, .95 0') },
    cloud: { s: add(k('.34 -.06, .5 .3!, .84 .2, .95 0'), shake(0.05, 0.48, 0.88)), y: add(k('.34 1, .5 -4!, .84 -3'), osc(3, 0.8)) }, boltA: { s: add(k('.1 0, .34 -.5, .48 1!, .84 .5, .95 0'), shake(0.35, 0.2, 0.9)), off: [[0.2, 0.23], [0.3, 0.34], [0.58, 0.61], [0.7, 0.72]] }, boltB: { s: add(k('.34 -.5, .48 1.2!, .84 .6, .95 0'), shake(0.35, 0.2, 0.9)), off: [[0.16, 0.19], [0.27, 0.3], [0.54, 0.57], [0.66, 0.69]] },
    blaze: { on: [[0.45, 0.9]], s: osc(9, 0.14) }, laugh: { on: [[0.46, 0.9]], sy: osc(9, 0.24) }, head: { r: add(k('.34 6, .5 -9!, .84 -7'), osc(2, 3)), y: add(k('.34 1.6, .5 -2!, .84 -1.6'), shake(0.6, 0.5, 0.88)) }, ...pair('coilL', 'coilR', { x: k('.36 -3, .84 -3, .95 0'), s: k('.14 0, .36 .14, .84 .14, .95 0') }), body: { sy: k('.34 -.05, .5 .07!, .8 0') }, all: { y: k('.34 1.4, .5 -4!, .84 -3'), x: shake(0.7, 0.48, 0.8) } } },
  // Skyqueen: the sabre goes up, the ship comes about, and down comes the sabre
  28: { ms: 1900, pop: 1.44, hit: 0.54, smear: ['sabre'], parts: {
    ship: { y: add(k('.14 1, .4 -7, .54 -5, .82 -6, .95 0'), osc(2, 0.7)), s: k('.14 -.03, .4 .16, .82 .12, .95 0'), r: osc(1.5, 3) }, ropes: { sy: k('.14 -.03, .4 .3, .54 .2, .82 .24, .95 0') }, fin: { r: osc(3, 9) }, propL: { sy: flips(0.03, 0.97, 16) }, propR: { sy: flips(0.03, 0.97, 16) },
    armR: { r: k('.2 0, .4 -26, .48 -28, .54 34!, .8 28, .94 0'), y: k('.4 -6, .48 -6, .54 1!, .8 0'), x: k('.4 1, .54 3!, .8 2, .94 0') }, sabre: { r: k('.2 0, .4 16, .48 20, .54 58!, .8 44, .94 0') }, order: { on: [[0.46, 0.76]], sy: k('.46 -.3, .54 .3^, .7 .1') }, head: { r: k('.4 -6, .54 7!, .8 4'), y: k('.4 -2, .54 1!, .7 0'), s: k('.5 0, .56 .12^, .8 .06') },
    gunL: { y: k('.44 -1.4, .54 -1.4, .57 4^, .72 0'), x: k('.44 -2, .54 -2, .57 6^, .74 0'), s: k('.44 .14, .54 .14, .57 .3!, .76 .06, .86 0') }, gunR: { y: k('.46 -1.4, .6 -1.4, .63 4^, .78 0'), x: k('.46 2, .6 2, .63 -6^, .8 0'), s: k('.46 .14, .6 .14, .63 .3!, .82 .06, .9 0') }, fireL: { on: [[0.54, 0.62]], s: k('.53 -.5, .57 .6!, .62 .2') }, fireR: { on: [[0.6, 0.68]], s: k('.59 -.5, .63 .6!, .68 .2') },
    deck: { r: k('.4 0, .54 0, .57 6!, .63 -6!, .74 0') }, all: { y: add(k('.14 1.6, .4 -6, .54 -5, .58 -7!, .8 -4, .94 0'), osc(2, 0.6)), r: k('.4 -3, .54 0, .58 4!, .64 -4!, .78 0') } } },
  // Crucible: down into the pot, all of him. Then up again, and over the rim
  29: { ms: 1900, pop: 1.46, hit: 0.5, parts: {
    head: { y: k('.1 0, .34 15, .42 15.6, .5 -4!, .6 -2, .72 -3.4, .84 -2, .95 0'), s: k('.34 -.1, .5 .24!, .72 .2, .95 0'), r: k('.2 4, .34 0, .5 -5!, .66 6, .8 -4, .92 0') }, body: { y: k('.1 0, .34 13, .42 13.6, .5 -6!, .72 -4, .95 0'), sx: k('.34 -.2, .5 .14!, .8 .06') }, flame: { b: osc(6, 30), sy: add(k('.34 -.5, .5 .3!, .7 .24, .94 0'), osc(10, 0.12)) },
    roar: { on: [[0.47, 0.88]], sy: k('.46 -.3, .54 .24^, .7 .1, .78 .2'), s: osc(12, 0.05) }, stare: { on: [[0.44, 0.9]], s: osc(8, 0.12) }, slag: { s: k('.34 -.06, .5 .16!, .84 .1, .94 0'), y: k('.5 -2.6!, .84 -1.6') }, brows: { y: k('.34 1, .5 -2.4!, .8 -1.4'), r: osc(3, 3) },
    ...pair('handL', 'handR', { y: k('.24 0, .34 -1.6, .42 -9, .5 1.6!, .6 0'), r: k('.34 6, .42 26, .5 -10!, .7 -4, .84 0'), s: k('.42 .1, .5 .26!, .84 .1') }), drip: { sy: k('.34 -.5, .5 .7!, .8 1.6, .92 1.2, 1 0'), y: k('.8 1, .94 0') }, rim: { y: osc(5, 0.4) }, pot: { r: add(shake(1.6, 0.34, 0.5), osc(2, 1)), sy: k('.44 .04, .5 -.09!, .62 .02') }, all: { y: k('.34 1, .44 1.6, .5 -2!, .6 0!'), x: shake(1.1, 0.5, 0.86) } } },
  // World Engine: the sky turns, faster and faster, until everything stands in one line. Then it opens its eyes
  30: { ms: 2000, pop: 1.48, hit: 0.56, parts: {
    wheel: { r: orbit(150, 0.54, 0.84, 360), s: k('.5 0, .6 .3^, .84 .2') }, ringC: { r: orbit(-240, 0.54, 0.84, -360), s: k('.5 0, .6 .06^, .84 .04') }, ringB: { r: orbit(-210, 0.54, 0.84, -360), s: k('.5 0, .6 .32^, .84 .22') }, rays: { r: (t) => 360 * ease(t), s: add(k('.44 0, .58 .2^, .84 .14, .95 0'), osc(8, 0.03)) },
    p1: { r: orbit(662, 0.54, 0.82, 720), y: k('.4 0, .56 -3!, .82 -3, .95 0'), s: k('.44 .1, .58 .34^, .82 .3, .95 0') }, p2: { r: orbit(462, 0.54, 0.82, 720), y: k('.4 0, .56 -8.6!, .82 -8.6, .95 0'), s: k('.44 .1, .58 .34^, .82 .3, .95 0') }, p3: { r: orbit(608, 0.54, 0.82, 720), y: k('.4 0, .56 -10.6!, .82 -10.6, .95 0'), s: k('.44 .1, .58 .34^, .82 .3, .95 0') }, p4: { r: orbit(336, 0.54, 0.82, 360), y: k('.4 0, .56 -14.6!, .82 -14.6, .95 0'), s: k('.44 .1, .58 .34^, .82 .3, .95 0') },
    awake: { on: [[0.52, 0.9]], sy: k('.52 -.8, .58 .3^, .84 .1, .9 -.7'), sx: k('.52 0, .58 .16^, .84 .08') }, head: { y: add(k('.2 1, .5 1.6, .58 -4^, .84 -3, .95 0'), osc(2, 0.5)), s: k('.44 0, .58 .2^, .84 .14, .95 0') }, ...pair('handL', 'handR', { x: k('.3 1, .5 1.4, .58 -7^, .84 -6, .95 0'), y: k('.5 1, .58 -4^, .84 -3, .95 0'), r: k('.5 4, .58 -20^, .84 -14, .95 0') }),
    globe: { y: add(k('.3 0, .5 -1, .58 -3^, .84 -3, .95 0'), osc(3, 0.6)), s: k('.44 0, .58 .5^, .84 .34, .95 0') }, land: { sx: flips(0.02, 0.98, 4) }, body: { sy: k('.5 -.04, .58 .08^, .84 .04') }, all: { y: k('.2 1, .5 2, .58 -1^, .84 -1, .95 0') } } },
};

export const THINGS: typeof Things = {
  p_bulb: { rows: ['.KKK.', 'KwSSK', 'KSSSK', 'KSSLK', '.KKK.', '.KgK.', '..K..'], colours: { w: '#ffffff', S: 'S', L: 'L', g: '#c98a1b' } },
  p_spoon: { rows: ['.KKK.....', 'KabbKKKKK', 'KabbaaaaK', 'KabbKKKKK', '.KKK.....'], colours: { a: '#f7fbff', b: '#8d9ab0' } },
  p_key: { rows: ['.KKK.....', 'KaaaKKKKK', 'KaKabbbbK', 'KaaaKKbKb', '.KKK..K.K'], colours: { a: '#ffe27a', b: '#c98a1b' } },
  p_nut: { rows: ['.KKKK.', 'KaabbK', 'KaKKbK', 'KaKKcK', 'KbbccK', '.KKKK.'], colours: { a: '#f7fbff', b: '#aab2c2', c: '#70778a' } },
  p_melt: { rows: ['..K..', '.KaK.', 'KabbK', 'KbbcK', '.KKK.'], colours: { a: '#fff6c8', b: '#ffb52e', c: '#e0521e' } },
  p_slag: { rows: ['.KKKK.', 'KaabbK', 'KabfcK', 'KbfccK', '.KKKK.'], colours: { a: '#70778a', b: '#474c5c', c: '#2b2e3a', f: '#ff9a2e' } },
  p_orb: { rows: ['..KKK..', '.KwSSK.', 'KwSSSLK', 'KSSSLLK', 'KSSLLLK', '.KLLLK.', '..KKK..'], colours: { w: '#ffffff', S: 'S', L: 'L' } },
  p_hail: { rows: ['.KK.', 'KwaK', 'KaaK', '.KK.'], colours: { w: '#ffffff', a: '#b0efff' } },
};

const LAMPS = ['#ff4f6d', '#ffd23f', '#4fd1ff', '#7bd34a'];
const STORM: Ramp = ['#cfc6e6', '#867ba6', '#594e77', '#3b3252'];
const SCRAP = ['cog', 'cogS', 'screw', 'p_spoon', 'p_nut', 'p_key', 'coin', 'coil'];

export const EFFECTS: Record<string, (f: Fx) => void> = {
  23: (f) => {
    // Lamps go round while it still behaves.
    f.during(80, f.ms * 0.4, 95, (q) => { const a = q * 9; f.throw('p_bulb', 16 + 25 * Math.cos(a), 6 + 9 * Math.sin(a), 1, { v: [0, 6], g: 0, spin: 0, size: 1.2, life: [0.3, 0.4], colours: [LAMPS[Math.floor(q * 24) % 4]!, '#ffffff'] }); });
    f.at(f.hit, () => {
      f.impact(24, -6, 1.2, BRASS); f.glow(16, 6, 50, '#fff2b0', { a: 0.9, life: 0.5 }); f.throw('plank', 24, -8, 5, { v: [90, 210], dir: -70, spread: 120, g: 260, size: 1.1 }); scrap(f, 23, -4, 9); f.throw('p_bulb', 16, 2, 14, { v: [120, 270], dir: -90, spread: 200, g: 220, size: 1.4, life: [0.8, 1.3], colours: LAMPS });
      f.throw('scrap', 16, 0, 14, { v: [80, 220], dir: -90, spread: 170, g: 130, spin: 15, size: 1.3, colours: PARTY, life: [0.9, 1.4] }); f.behind(() => { for (let i = 0; i < 12; i++) f.beam(16, 10, i * 30, 50, { ramp: i % 2 ? ['#ffffff', f.c.light, f.c.main] : HOLY, w: 5, life: 0.45 }); });
    });
    for (const t of [0.62, 0.74, 0.86]) f.at(f.ms * t, () => { f.ring(16, 35, 26, { ramp: DUST, w: 3, flat: 0.36, life: 0.4 }); f.puffs(6, 34, 9, { v: [60, 170], dir: 185, spread: 50, r: [1.8, 4], ramp: DUST, drag: 3.4 }); f.puffs(26, 34, 9, { v: [60, 170], dir: -5, spread: 50, r: [1.8, 4], ramp: DUST, drag: 3.4 }); f.throw('star', 16, 34, 4, { v: [80, 170], dir: -90, spread: 150, g: 200 }); });
    f.during(f.hit + 60, f.ms * 0.8, 90, () => { for (const [x, d] of [[12, 150], [20, 30]] as const) f.puffs(x, 15, 2, { v: [60, 140], dir: d, spread: 24, r: [1, 2.6], ramp: STEAM, drag: 3.4 }); });
  },
  24: (f) => {
    // Every look finds a star.
    for (const [t, x, y] of [[0.2, 12, -22], [0.3, 44, -4], [0.38, 32, -20]] as const) f.at(f.ms * t, () => { f.throw('star', x, y, 1, { v: [0, 3], g: 0, spin: 0, size: 2.1, life: [0.5, 0.6] }); f.ring(x, y, 9, { ramp: HOLY, w: 1.4, life: 0.35 }); });
    f.during(f.ms * 0.08, f.ms * 0.44, 120, () => f.sparks(15, 4, 2, { v: [30, 90], ramp: BRASS, len: 3, g: 120 }));
    f.during(f.ms * 0.47, f.hit - 30, 34, () => { const a = rnd(0, TAU); f.sparks(27 + Math.cos(a) * 26, -8 + Math.sin(a) * 26, 2, { v: [90, 130], dir: (a * 180) / Math.PI + 180, spread: 8, ramp: ['#ffffff', '#c9f4ff', '#6fd0ff'], len: 7, life: [0.18, 0.28] }); });
    f.at(f.hit, () => {
      f.glow(44, 11, 60, '#cfeaff', { a: 1, life: 0.8 }); f.beam(42, 11, 14, 120, { ramp: ['#ffffff', '#c9f4ff', '#6fd0ff'], w: 13, life: 0.72 }); f.impact(44, 11, 1.5, ARC); f.behind(() => f.puffs(6, 16, 16, { v: [90, 220], dir: 185, spread: 60, r: [2, 4.6], ramp: STEAM, drag: 3.2 }));
      f.throw('star', 46, 12, 14, { v: [120, 300], dir: 14, spread: 70, g: 40, drag: 1.2, size: 1.5, life: [0.8, 1.3] }); f.ring(42, 11, 30, { ramp: ['#ffffff', f.c.light, f.c.main], w: 4, life: 0.5, flat: 1.4 });
    });
    f.during(f.hit + 60, f.ms * 0.8, 60, () => { f.throw('spark', 50 + rnd(0, 40), 14 + rnd(-10, 14), 1, { v: [10, 50], g: -10, spin: 0, size: 1.6, colours: ['#6fd0ff', '#ffffff'] }); f.sparks(46, 12, 3, { v: [150, 280], dir: 14, spread: 40, ramp: ARC, len: 8 }); });
    f.at(f.hit + 150, () => f.behind(() => { for (let i = 0; i < 7; i++) f.throw('star', rnd(-20, 52), rnd(-34, -6), 1, { v: [0, 6], g: 0, spin: 0, size: 1.4, life: [0.6, 1] }); }));
  },
  26: (f) => {
    f.at(f.ms * 0.29, () => { f.glow(16, 6, 40, '#6fd0ff', { a: 0.9, life: 0.4 }); f.throw('spark', 16, -8, 2, { v: [4, 10], g: 0, spin: 0, size: 1.8, colours: ['#6fd0ff', '#ffffff'] }); });
    // Lines of force, and everything that is not nailed down.
    f.during(f.ms * 0.3, f.ms * 0.68, 95, (q) => f.behind(() => f.ring(16, 10, 10, { from: 46, ramp: ['#3f7be0', '#6fd0ff', '#ffffff'], w: 1.8 + q, life: 0.34 })));
    f.during(f.ms * 0.3, f.hit - 60, 26, (q) => { const a = rnd(0, TAU); const r = 52; f.throw(SCRAP[Math.floor(rnd(0, SCRAP.length))]!, 16 + Math.cos(a) * r, 8 + Math.sin(a) * r * 0.8, 1 + Math.round(q), { v: [150, 200], dir: (Math.atan2(-Math.sin(a) * 0.8, -Math.cos(a)) * 180) / Math.PI, spread: 6, g: 0, drag: 0, spin: 14, size: 1.5, life: [0.24, 0.3] }); });
    f.during(f.ms * 0.3, f.ms * 0.7, 80, () => f.bolt(4, 30, 28, 30, { ramp: ARC, w: 1.2, life: 0.14, wild: 6 }));
    f.at(f.hit, () => { f.impact(16, 12, 1.6, ['#ffffff', '#ffe27a', f.c.light, f.c.main]); f.sparks(16, 10, 26, { v: [120, 300], ramp: BRASS, len: 8, g: 140 }); f.slam(16, 36, 1.2, 10); });
    // Off.
    f.at(f.ms * 0.755, () => { for (const [n, m] of [['cog', 7], ['cogS', 7], ['screw', 8], ['p_spoon', 4], ['p_nut', 7], ['p_key', 4], ['coin', 6], ['coil', 3]] as const) f.throw(n, 16, 14, m, { v: [70, 210], dir: -90, spread: 200, g: 330, spin: 14, size: 1.7, life: [0.7, 1] }); f.puffs(16, 34, 16, { v: [80, 190], dir: -90, spread: 190, r: [1.8, 4.2], ramp: DUST, drag: 3.4, flat: 0.8 }); f.ring(16, 34, 40, { ramp: DUST, w: 3, flat: 0.36, life: 0.45 }); });
  },
  27: (f) => {
    const strike = (ms: number, x: number, y: number, big: number) => f.at(ms, () => { f.bolt(16 + (x - 16) * 0.45, -20, x, y, { ramp: ['#ffffff', '#c9f4ff', '#3f7be0'], w: 2.6 * big, life: 0.36, wild: 11 }); f.impact(x, y, 0.9 * big, ARC); f.throw('chip', x, y, 6 * big, { v: [80, 190], dir: -90, spread: 120, g: 270 }); f.puffs(x, y, 8 * big, { v: [50, 140], dir: -90, spread: 170, r: [1.6, 3.6], ramp: SMOKE, drag: 3 }); });
    f.during(100, f.ms * 0.88, 85, () => f.behind(() => f.puffs(16 + rnd(-26, 26), -8 + rnd(-8, 6), 2, { v: [14, 50], r: [2.6, 6.4], ramp: STORM, g: -10, life: [0.5, 1] })));
    f.during(f.ms * 0.12, f.hit - 40, 100, (q) => { for (const x of [-1, 33]) f.bolt(x, 4, x + (x < 0 ? -1 : 1) * rnd(-4, 9), -14 + rnd(-6, 6), { ramp: ARC, w: 0.9 + q * 0.7, life: 0.13, wild: 4 }); });
    f.at(f.hit, () => { f.glow(16, 0, 100, '#cfeaff', { a: 1, life: 0.6 }); f.ring(16, 4, 60, { ramp: ['#ffffff', '#6fd0ff', '#3f7be0'], w: 5, life: 0.55 }); f.sparks(26, 30, 18, { v: [110, 260], dir: -60, spread: 130, ramp: ARC, len: 7, g: 140 }); f.behind(() => f.puffs(16, -8, 30, { v: [110, 260], r: [3, 7.4], ramp: STORM, drag: 3, life: [0.5, 1.1] })); f.behind(() => f.bolt(-2, -10, 34, -10, { ramp: ARC, w: 3, life: 0.4, wild: 12 })); });
    strike(f.hit + 20, -22, 33, 1.3); strike(f.hit + 130, 54, 32, 1.2); strike(f.hit + 270, -36, 24, 0.9); strike(f.hit + 400, 66, 22, 0.8); strike(f.hit + 530, -14, 36, 0.8);
    f.during(f.hit + 40, f.ms * 0.88, 45, () => { f.throw('splash', rnd(-34, 66), -26, 1, { v: [150, 210], dir: 100, spread: 6, g: 120, drag: 0.2, spin: 0, life: [0.35, 0.5] }); if (Math.random() < 0.4) f.throw('p_hail', rnd(-30, 62), -26, 1, { v: [150, 210], dir: 100, spread: 8, g: 160, life: [0.35, 0.5] }); });
  },
  28: (f) => {
    f.during(60, f.ms * 0.88, 85, () => f.behind(() => { f.puffs(-4, 34 + rnd(-4, 3), 2, { v: [60, 140], dir: 180, spread: 24, r: [2, 5], ramp: CLOUD, life: [0.5, 0.9] }); f.puffs(36, 34 + rnd(-4, 3), 2, { v: [60, 140], dir: 0, spread: 24, r: [2, 5], ramp: CLOUD, life: [0.5, 0.9] }); }));
    f.at(f.ms * 0.4, () => { f.glow(26, -14, 18, '#ffffff', { a: 1, life: 0.35 }); f.throw('spark', 26, -14, 1, { v: [0, 4], g: 0, spin: 0, size: 2.4, colours: ['#ffffff'] }); });
    const broadside = (ms: number, x: number, dir: number) => f.at(ms, () => {
      f.glow(x, 26, 44, '#ffe65a', { a: 1, life: 0.35 }); f.behind(() => f.puffs(x, 26, 28, { v: [120, 320], dir, spread: 44, r: [2.4, 6.6], ramp: ['#fffbe0', '#ffe65a', ...SMOKE], drag: 3, life: [0.5, 1.1] })); f.throw('ball', x, 26, 3, { v: [260, 360], dir, spread: 16, g: 70, spin: 0, size: 1.9, life: [0.5, 0.7] }); f.sparks(x, 26, 18, { v: [140, 340], dir, spread: 50, ramp: FIRE, len: 9 }); f.impact(x, 26, 1.1, FIRE);
      f.at(ms + 210, () => { const far = dir > 90 ? x - 50 : x + 50; f.impact(far, 30, 1.2, FIRE); f.puffs(far, 32, 14, { v: [70, 200], dir: -90, spread: 170, r: [2, 5], ramp: ['#ffe65a', '#f7741f', ...SMOKE], drag: 3 }); f.throw('chip', far, 32, 7, { v: [90, 210], dir: -90, spread: 130, g: 270 }); });
    });
    f.at(f.hit - 30, () => f.slash(20, 14, 27, -75, 25, { ramp: ['#ffffff', '#c3cedc'], w: 3.6, life: 0.28 }));
    broadside(f.hit, -4, 186); broadside(f.ms * 0.6, 36, -6);
    f.at(f.ms * 0.6 + 60, () => { f.throw('scrap', 16, -12, 16, { v: [80, 200], dir: -90, spread: 180, g: 90, drag: 1.3, wob: 3, spin: 12, size: 1.3, life: [0.9, 1.5], colours: [f.c.main, '#ffd23f', f.c.light] }); });
    f.during(f.ms * 0.66, f.ms * 0.9, 80, () => { f.puffs(rnd(-6, 2), 26, 1, { v: [20, 50], dir: -90, spread: 50, r: [1.8, 4], ramp: SMOKE, g: -40, life: [0.5, 0.9] }); f.puffs(rnd(30, 38), 26, 1, { v: [20, 50], dir: -90, spread: 50, r: [1.8, 4], ramp: SMOKE, g: -40, life: [0.5, 0.9] }); });
  },
  29: (f) => {
    f.during(80, f.hit - 40, 60, (q) => { f.puffs(16 + rnd(-13, 13), 22, 1 + 2 * q, { v: [20, 70 + 60 * q], dir: -90, spread: 40, r: [1, 2.6], ramp: FIRE, g: 60, solo: true, life: [0.3, 0.55] }); if (Math.random() < 0.6) f.throw('p_melt', 16 + rnd(-12, 12), 20, 1, { v: [50, 120], dir: -90, spread: 50, g: 260, spin: 0 }); });
    f.at(f.hit, () => {
      f.glow(16, 12, 84, '#ff9a2e', { a: 1, life: 0.9 }); f.impact(16, 14, 1.8, FIRE); f.slam(16, 37, 1.5, 12); f.behind(() => f.puffs(16, 14, 40, { v: [130, 300], dir: -90, spread: 200, r: [2.8, 7.4], ramp: FIRE, drag: 2.6, life: [0.5, 1] })); f.throw('p_melt', 16, 18, 26, { v: [120, 300], dir: -90, spread: 170, g: 280, size: 1.8, spin: 0, life: [0.8, 1.2] }); f.throw('p_slag', 16, 4, 12, { v: [120, 280], dir: -90, spread: 190, g: 260, size: 1.7, life: [0.8, 1.2] });
    });
    // It runs over the rim and across the table.
    for (let i = 0; i < 4; i++) f.at(f.hit + 60 + i * 110, () => { for (const [x, d] of [[-4, 176], [36, 4]] as const) f.puffs(x + (i % 2 ? 3 : 0), 36, 9, { v: [110, 270], dir: d, spread: 14, r: [2.2, 5], ramp: FIRE, drag: 2.2, flat: 0.5, life: [0.6, 1.1] }); });
    f.during(f.hit + 100, f.ms * 0.88, 60, () => { f.sparks(16 + rnd(-16, 16), 20, 2, { v: [60, 170], dir: -90, spread: 80, ramp: FIRE, len: 5, g: 60 }); if (Math.random() < 0.6) f.behind(() => f.puffs(16 + rnd(-30, 30), 32, 2, { v: [30, 80], dir: -90, spread: 40, r: [2, 5], ramp: Math.random() < 0.5 ? SOOT : STEAM, g: -40, life: [0.5, 1] })); });
    f.at(f.ms * 0.86, () => { jet(f, 2, 26, -100, 10, 0.9); jet(f, 30, 26, -80, 10, 0.9); });
  },
  30: (f) => {
    // The sky is wound up: stars are drawn round and round, faster and closer.
    f.during(80, f.hit - 80, 32, (q) => { const a = q * q * 34; const r = 46 - 18 * q; f.sparks(16 + Math.cos(a) * r, 7 + Math.sin(a) * r, 2, { v: [70, 150], dir: (a * 180) / Math.PI + 95, spread: 10, ramp: q > 0.5 ? HOLY : ['#ffffff', f.c.light, f.c.main], len: 8, life: [0.22, 0.42] }); });
    f.during(f.ms * 0.1, f.hit - 60, 150, () => f.behind(() => f.throw('star', 16 + rnd(-44, 44), 4 + rnd(-32, 28), 1, { v: [0, 6], g: 0, spin: 0, size: 1.5, life: [0.6, 1] })));
    f.at(f.hit, () => {
      f.glow(16, 6, 120, '#fff6c8', { a: 1, life: 1.1 }); f.behind(() => { f.beam(16, 10, -90, 190, { ramp: ['#ffffff', '#fff6c8', '#ffe27a'], w: 20, life: 0.75 }); for (let i = 0; i < 16; i++) f.beam(16, 7, i * 22.5 + 11, i % 2 ? 58 : 84, { ramp: i % 2 ? ['#ffffff', f.c.light, f.c.main] : HOLY, w: i % 2 ? 4 : 7, life: 0.7 }); });
      f.slam(16, 37, 1.7, 14); f.throw('star', 16, 6, 20, { v: [120, 300], g: 30, drag: 1.4, size: 1.6, life: [1, 1.7] }); f.throw('p_orb', 16, 6, 9, { v: [120, 260], g: 0, drag: 1.5, spin: 0, size: 1.6, life: [1, 1.6], colours: [f.c.main, '#c2623c', '#2f918b', '#c8bb9b', f.c.light] }); scrap(f, 16, 8, 12, -90, 340);
    });
    // The great bell: a ring for every stroke.
    for (let i = 0; i < 6; i++) f.at(f.hit + i * 118, () => f.ring(16, 7, 52 + i * 9, { ramp: i % 2 ? ['#ffffff', f.c.light, f.c.main, f.c.dark] : HOLY, w: 5 - i * 0.4, life: 0.75, from: 18 }));
    f.during(f.hit + 80, f.ms * 0.88, 50, () => { f.throw('spark', 16 + rnd(-48, 48), rnd(-40, 32), 1, { v: [5, 26], g: -8, spin: 0, size: 1.8, colours: ['#fff6c8', f.c.light, '#c9f4ff'] }); f.sparks(16 + rnd(-10, 10), -10, 2, { v: [90, 200], dir: -90, spread: 16, ramp: HOLY, len: 8, life: [0.4, 0.7] }); });
  },
};

export const QUAKE: Record<string, 1 | 2> = { 23: 1, 24: 1, 26: 2, 27: 2, 28: 2, 29: 2, 30: 2 };

/** A note of the fairground organ: a reed and its octave. */
const organ = (s: Snd, at: number, dur: number, hz: number, vol: number, pan = 0) => { s.tone(at, dur, hz, { type: 'square', vol: vol * 0.5, env: [0.8, 1, 0.8, 0], low: [2400, 1800], vib: [6, 9], wet: 0.3, pan }); s.tone(at, dur, hz * 2, { type: 'triangle', vol: vol * 0.6, env: [0.8, 1, 0.8, 0], vib: [6, 9], wet: 0.3, pan }); };
const boom = (s: Snd, at: number, vol: number, pan: number) => { s.noise(at, 60, { kind: 'highpass', f: [1000], vol: vol * 1.1, pan }); s.thud(at, 1.7, vol); s.thunder(at, 0.7, vol * 0.5, pan); s.noise(at, 420, { kind: 'lowpass', f: [1400, 500, 200], vol: vol * 0.7, env: FADE, wet: 0.35, pan }); };

export const SOUNDS: Record<string, (s: Snd) => void> = {
  // Carousel: two bars of the old waltz, crack goes the pole, and off it goes, neighing, with the tune behind it
  23: (s) => {
    const root = s.maj * 2;
    for (let i = 0; i < 9; i++) { const t = s.f(0.02) + i * 78; organ(s, t, 74, i % 3 ? semi(root, i % 3 === 1 ? 4 : 7) : root / 2, i % 3 ? 0.1 : 0.17, -0.2); }
    [12, 11, 12, 16, 14].forEach((n, i) => organ(s, s.f(0.02) + i * 150, 140, semi(root, n), 0.1, 0.2));
    s.creak(s.f(0.38), s.hit - s.f(0.39), 700, 0.5); s.noise(s.hit, 60, { f: [1900], vol: 0.8 }); s.metal(s.hit, 420, 520, 0.26, 0.3); s.thud(s.hit, 1, 0.46);
    s.voice(s.hit + 20, s.f(0.2), [620, 980, 860, 700, 520], { vol: 0.5, mouth: ['i', 'e', 'a', 'e'], size: 0.95, rough: 0.5, rate: 24, breath: 0.25, vib: [13, 110] }); s.voice(s.f(0.76), s.f(0.1), [760, 560, 420], { vol: 0.32, mouth: ['e', 'a'], rough: 0.6, rate: 26, breath: 0.4, vib: [15, 90] });
    for (const t of [0.62, 0.74, 0.86]) { [0, 55, 95].forEach((d, i) => s.knock(s.f(t) + d, 420 - i * 60, 0.36 - i * 0.07, i % 2 ? 0.3 : -0.3)); s.thud(s.f(t), 0.6, 0.26); }
    [0, 4, 7, 12, 16, 12, 19, 24].forEach((n, i) => organ(s, s.hit + 90 + i * 72, 68, semi(root, n), 0.11, (i % 3) * 0.3 - 0.3)); for (let i = 0; i < 7; i++) s.coin(s.hit + 60 + i * 70, 0.05, rnd(-0.6, 0.6));
  },
  // Stargazer: the tubes click in and out, hmm, hmm, oh! And three hundred years of starlight at once
  24: (s) => {
    for (const [a, b] of [[0.08, 0.2], [0.2, 0.3], [0.3, 0.4]] as const) { ratchet(s, s.f(a), s.f(b) - 20, 7, 0.16, 0.8, a > 0.15 ? 0.4 : -0.4); s.metal(s.f(b), 1500 + a * 1200, 120, 0.1); }
    [0.2, 0.3, 0.38].forEach((t, i) => s.tone(s.f(t), 380, semi(s.maj * 8, [0, 7, 4][i]!), { vol: 0.06, wet: 0.6 }));
    s.voice(s.f(0.1), 230, [150, 138, 146], { vol: 0.24, mouth: ['u', 'u'], size: 1.15, breath: 0.3 }); s.voice(s.f(0.27), 250, [140, 128, 160], { vol: 0.26, mouth: ['u', 'o'], size: 1.15, breath: 0.3 }); s.voice(s.f(0.47), 200, [170, 300, 260], { vol: 0.4, mouth: ['o', 'o'], size: 1.05, breath: 0.4 });
    s.tone(s.f(0.48), s.hit - s.f(0.48), [294, 587, 2349], { type: 'triangle', vol: 0.16, env: RISE, wet: 0.4 }); ratchet(s, s.f(0.55), s.hit, 9, 0.18, 0.7);
    s.thud(s.hit, 1.1, 0.46); s.zap(s.hit, 200, 0.3, 0.4); s.noise(s.hit, s.f(0.3), { f: [3200, 1800, 900], q: 0.8, vol: 0.44, env: FADE, wet: 0.4, pan: 0.4 }); s.choir(s.hit, s.f(0.32), s.maj, [0, 7, 12, 16], 0.13, { mouth: ['a', 'a', 'o'] }); s.tone(s.hit, 620, [semi(s.maj * 4, 12), semi(s.maj * 4, 0)], { type: 'sawtooth', vol: 0.09, vib: [22, 40], low: [5000, 1500], wet: 0.4 });
    s.glitter(s.hit + 80, s.f(0.32), 16, s.maj, 0.06, [0, 4, 7, 12, 16]); s.metal(s.f(0.95), 900, 160, 0.1);
  },
  // Magnet: click, a hum that grows teeth, things begin to arrive, CLANG. Click. And everything falls down
  26: (s) => {
    s.metal(s.f(0.28), 900, 100, 0.24); s.knock(s.f(0.28), 240, 0.4);
    s.tone(s.f(0.29), s.f(0.46), [98, 110, 147, 147, 147], { type: 'sawtooth', vol: 0.26, env: [0.3, 0.8, 1, 0.9, 0.8, 0], low: [500, 1600, 1100], vib: [27, 35] }); s.tone(s.f(0.29), s.f(0.46), [294, 330, 440, 440], { type: 'square', vol: 0.09, env: [0.2, 0.8, 1, 0.8, 0], low: [900, 2600], vib: [27, 50] });
    for (let i = 0; i < 18; i++) { const t = s.f(0.32) + (s.hit - s.f(0.32)) * (i / 18) ** 0.7; s.metal(t, rnd(700, 2300), 110, 0.05 + i * 0.006, rnd(-0.8, 0.8)); } s.noise(s.f(0.3), s.hit - s.f(0.3), { f: [600, 1500, 3600], q: 1.2, vol: 0.4, env: RISE });
    s.metal(s.hit, 220, 1000, 0.42); s.metal(s.hit + 8, 330, 700, 0.26); s.thud(s.hit, 1.7, 0.66); s.voice(s.hit + 90, s.f(0.17), [190, 170, 210, 150], { vol: 0.34, mouth: ['u', 'u', 'o'], size: 1.3, rough: 0.3, breath: 0.2 });
    s.metal(s.f(0.75), 700, 90, 0.26); s.knock(s.f(0.75), 200, 0.4); s.debris(s.f(0.77), 300, 0.2);
    for (let i = 0; i < 22; i++) { const t = s.f(0.79) + i * rnd(11, 17); if (i % 3) s.metal(t, rnd(600, 2600), 130, 0.13 * (1 - i / 34), rnd(-0.7, 0.7)); else s.coin(t, 0.09, rnd(-0.7, 0.7), rnd(1600, 3400)); } s.coin(s.f(0.985), 0.12, 0.4, 2350);
  },
  // Tempest: it grumbles in her hair, clack goes the lever, and the sky answers wherever she looks
  27: (s) => {
    s.noise(40, s.hit - 60, { kind: 'lowpass', f: [240, 420, 900], vol: 0.6, env: RISE, wet: 0.3 }); for (let i = 0; i < 8; i++) s.zap(s.f(0.1) + i * 82, 70, 0.08 + i * 0.012, i % 2 ? 0.6 : -0.6); s.tone(s.f(0.12), s.hit - s.f(0.13), [147, 220, 587], { type: 'sawtooth', vol: 0.12, env: RISE, low: [400, 2600], vib: [14, 30] });
    ratchet(s, s.f(0.2), s.f(0.36), 8, 0.14); s.metal(s.hit - 15, 340, 260, 0.3, 0.3); s.knock(s.hit - 15, 180, 0.5, 0.3);
    s.thunder(s.hit, 1.5, 0.72); s.thud(s.hit, 1.6, 0.6); s.zap(s.hit, 300, 0.46);
    for (const [d, v, pan] of [[130, 0.36, 0.7], [270, 0.3, -0.7], [400, 0.26, 0.8], [530, 0.24, -0.4]] as const) { s.thunder(s.hit + d, 0.7, v, pan); s.zap(s.hit + d, 90, v * 0.6, pan); s.thud(s.hit + d, 0.7, v * 0.5); }
    s.laugh(beats(s, 0.55, 0.9, 7), 400, 78, { vol: 0.58, size: 0.95, rough: 0.35, rate: 50, mouth: ['a', 'a'], drop: 0.95 }); s.noise(s.hit + 60, s.f(0.42), { from: 'crackle', kind: 'highpass', f: [2600], vol: 0.36, env: SWELL }); s.brass(s.hit, 520, s.min, [-12, 0, 3, 7], 0.09);
  },
  // Skyqueen: the engines, a fanfare, FIRE! And the whole broadside
  28: (s) => {
    s.tone(30, s.f(0.9), [73, 98, 110, 98, 73], { type: 'sawtooth', vol: 0.16, env: [0.3, 1, 1, 0.7, 0], low: [500, 1100, 700], vib: [19, 60] }); for (let i = 0; i < 20; i++) s.noise(40 + i * 42, 26, { f: [520], q: 1.4, vol: 0.13, pan: i % 2 ? 0.6 : -0.6 });
    [[0.12, 0], [0.19, 0], [0.24, 4], [0.31, 7]].forEach(([t, n], i) => s.brass(s.f(t!), i === 3 ? 280 : 100, s.maj, [n!, n! + 12], 0.2)); s.metal(s.f(0.4), 2600, 420, 0.13, 0.3);
    s.voice(s.f(0.46), 210, [330, 460, 420, 300], { vol: 0.6, mouth: ['a', 'i', 'e'], size: 0.98, rough: 0.35, rate: 48, breath: 0.2 }); s.whoosh(s.hit - 110, 130, 0.4, 1500, 0.3);
    boom(s, s.hit, 0.66, -0.7); boom(s, s.f(0.6), 0.62, 0.7);
    for (const [at, pan] of [[s.hit, -0.8], [s.f(0.6), 0.8]] as const) { s.tone(at + 40, 170, [1500, 900], { vol: 0.09, env: [0.3, 1, 0], pan }); s.thud(at + 212, 0.9, 0.4); s.debris(at + 220, 260, 0.14); }
    s.brass(s.f(0.7), 420, s.maj, [0, 4, 7, 12], 0.16);
  },
  // Crucible: it glugs and goes under; a held breath; then forty tons of steel say what they think
  29: (s) => {
    s.fire(20, s.ms * 0.94, 0.34); for (let i = 0; i < 10; i++) { const t = s.f(0.04) + i * 62; const p = rnd(130, 260); s.tone(t, 80, [p, p * 2.2], { vol: 0.2 + i * 0.01, env: [0.4, 1, 0], pan: rnd(-0.4, 0.4) }); }
    s.voice(s.f(0.08), s.f(0.26), [120, 100, 74], { vol: 0.32, mouth: ['o', 'u', 'u'], size: 1.5, rough: 0.7, rate: 26, breath: 0.2 }); s.tone(s.f(0.34), s.hit - s.f(0.34), [55, 73, 165], { type: 'sawtooth', vol: 0.3, env: RISE, low: [200, 1100] }); s.metal(s.f(0.42), 300, 240, 0.1);
    s.voice(s.hit - 20, s.f(0.4), [78, 128, 140, 118, 96, 66], { vol: 0.74, mouth: ['o', 'a', 'a', 'a', 'o'], size: 1.5, rough: 0.9, rate: 31, breath: 0.35, wet: 0.35 });
    s.thud(s.hit, 2.1, 0.8); s.metal(s.hit, 165, 900, 0.3); s.noise(s.hit, 520, { kind: 'lowpass', f: [2600, 1100, 400], vol: 0.6, env: FADE }); s.fire(s.hit, s.f(0.4), 0.6, [1, 0.9, 0.7, 0.5, 0]);
    for (let i = 0; i < 9; i++) { s.noise(s.hit + 130 + i * 74, 110, { kind: 'highpass', f: [3200, 5200], vol: 0.2, pan: i % 2 ? 0.7 : -0.7 }); s.knock(s.hit + 100 + i * 66, rnd(200, 420), 0.16, rnd(-0.6, 0.6)); } hiss(s, s.f(0.86), 300, 0.34);
  },
  // World Engine: tick, tick, the sky is wound up, a silence as wide as the sky, and the great bell
  30: (s) => {
    ratchet(s, s.f(0.02), s.f(0.5), 34, 0.16, 0.6); [0, 3, 7, 10, 12, 15, 19, 22, 24].forEach((n, i) => s.tone(s.f(0.03) + s.f(0.46) * (i / 9) ** 0.8, 330, semi(D4, n), { type: 'triangle', vol: 0.07 + i * 0.008, wet: 0.45, pan: Math.sin(i * 2.1) * 0.6 }));
    s.tone(s.f(0.08), s.hit - s.f(0.11), [49, 73, 147], { type: 'sawtooth', vol: 0.24, env: RISE, low: [200, 1500], vib: [5, 12] }); s.choir(s.f(0.16), s.hit - s.f(0.18), D4, [-12, 0, 7], 0.08, { mouth: ['u', 'o', 'o'], env: RISE });
    s.bell(s.hit, D4 / 2, 1700, 0.8); s.bell(s.hit + 5, D4, 1200, 0.42); s.thud(s.hit, 2.2, 0.8); s.thunder(s.hit, 1, 0.3); s.noise(s.hit, 560, { f: [2600, 900, 300], q: 0.5, vol: 0.5, env: FADE, wet: 0.5 });
    s.choir(s.hit, s.f(0.42), D4, [-12, 0, 7, 12, 15, 19], 0.17, { mouth: ['o', 'a', 'a', 'o'], env: [0.5, 1, 1, 0.8, 0.5, 0] }); s.brass(s.hit + 20, 800, D4, [-12, -5, 0, 7], 0.17);
    for (let i = 1; i < 6; i++) s.bell(s.hit + i * 118, D4 * (i % 2 ? 1.5 : 1), 700, 0.24 - i * 0.026); s.glitter(s.hit + 120, s.f(0.36), 18, D4, 0.055, [0, 3, 7, 12, 15]); tick(s, s.f(0.94), 0.22); tick(s, s.f(0.985), 0.2, false);
  },
};
/** Balanced against the old kingdom's card of the same number (see LEVEL in cardsounds.ts). */
export const LEVELS: Record<string, number> = { 23: 0.48, 24: 1.07, 26: 0.4, 27: 0.54, 28: 0.39, 29: 0.45, 30: 0.37 };
