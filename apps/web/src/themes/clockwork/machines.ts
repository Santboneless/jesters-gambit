// The Clockwork Court's high cards 14, 15, 16, 19, 20 and 22: the great machines. Moves, effects, sounds and loudness of each, side by side
// (drawings: tools/pixel-art/clockwork_machines.py; helpers shared with the others in moves.ts, effects.ts and sounds.ts).
import { add, k, osc, pair, shake, toss } from '../../art/movekit.ts';
import type { Move, Track } from '../../art/movekit.ts';
import { DUST, FIRE, SMOKE, SOOT, WATER, rnd } from '../../fx/cardfx.ts';
import type { Fx } from '../../fx/cardfx.ts';
import { D4, FADE, RISE, SWELL, semi } from '../../fx/cardsounds.ts';
import type { Snd } from '../../fx/cardsounds.ts';
import { BRASS, COPPER, STEAM, jet, scrap } from './effects.ts';
import type { THINGS as Things } from './effects.ts';
import { chug } from './moves.ts';
import { boing, hiss, ratchet, tick, whistle } from './sounds.ts';

/** A beat of wings: fast all the way, calm at both ends. */
const flutter = (n: number, a: number, phase = 0): Track => (t) => a * Math.sin(t * n * 2 * Math.PI + phase) * Math.min(1, t * 9, (1 - t) * 8);

export const MOVES: Record<string, Move> = {
  // Dragonfly: whirrs up, spots you, dives and lets go of the bag. The pilot has never been happier
  14: { ms: 1750, pop: 1.4, hit: 0.56, parts: {
    ...pair('topL', 'topR', { r: add(flutter(17, 17), k('.2 -8, .5 -16, .6 20!, .8 4, .93 0')) }), ...pair('lowL', 'lowR', { r: add(flutter(17, 15, 2.2), k('.5 12, .6 -18!, .8 0')) }),
    all: { y: add(k('.12 3, .36 -14, .46 -16, .56 5!, .66 -3, .8 -2, .94 0'), osc(5, 0.8)), x: k('.24 -7, .38 6, .47 2, .56 0, .7 -2, .84 1, .94 0'), r: k('.24 -9, .38 8, .47 -2, .56 3!, .7 -4, .84 2, .94 0'), s: k('.46 -.06, .56 .16!, .72 .04, .92 0') },
    head: { r: k('.3 6, .47 -5, .56 6!, .7 -4, .9 0'), s: k('.47 -.03, .56 .1!, .76 .03') }, pilot: { y: k('.1 1.5, .36 -1, .56 -3!, .7 0'), r: osc(3, 7) }, face: { y: add(osc(7, 0.8), k('.56 -1.5^, .8 0')) }, scarf: { b: add(osc(7, 22), k('.4 14, .56 -50!, .74 10, .9 0')) },
    ...pair('jawL', 'jawR', { r: add(k('.44 0, .54 24^, .82 14, .92 0'), shake(7, 0.58, 0.9)) }), ...pair('hornL', 'hornR', { b: add(osc(6, 16), k('.56 24!, .7 -8, .84 0')) }),
    bag: { y: k('.44 0, .5 3, .56 20!, .6 0'), r: k('.3 9, .44 -8, .56 24!, .6 0'), off: [[0.56, 0.94]] }, body: { r: osc(2, 3) } } },
  // Digger: sees something nice, opens wide, takes a piece out of the world and chews it
  15: { ms: 1750, pop: 1.42, hit: 0.44, smear: ['jaw'], parts: {
    jaw: { y: add(k('.12 -1, .33 9, .44 -5!, .5 -3, .56 -5, .63 1.4, .69 -4, .75 1, .8 -3, .9 0')), r: k('.33 5, .44 -4!, .6 2, .72 -2, .88 0') }, load: { on: [[0.42, 0.79]], sy: k('.56 0, .78 -.72, .8 0'), y: k('.56 0, .78 3, .8 0') },
    ...pair('ramL', 'ramR', { y: k('.33 5, .44 -3!, .56 -1, .63 1, .69 -2, .9 0') }), body: { sy: k('.33 .05, .44 -.09!, .56 .02, .8 0'), sx: k('.33 -.03, .44 .06!, .56 0') },
    ...pair('lidL', 'lidR', { y: k('.12 -1, .33 -4, .44 3!, .5 1, .6 4.4, .8 4.4, .84 -2, .94 0'), r: k('.33 -10, .44 12!, .6 -5, .8 -5, .92 0') }), eyeL: { s: k('.33 .2, .44 -.04!, .8 0, .84 .1, .94 0'), y: k('.33 -1, .44 1!') }, eyeR: { s: k('.33 .34, .44 -.04!, .8 0, .84 .14, .94 0'), y: k('.33 -1, .44 1!') },
    stack: { s: k('.4 0, .46 .22^, .6 0, .8 0, .85 .3^, .93 0'), r: chug(0.05, 0.4, 5, 3) }, bird: { y: add(toss(0.44, 0.94, 17)), x: add(k('.44 0, .6 13, .78 8, .94 0'), osc(5, 1)), r: (t) => (t > 0.44 && t < 0.94 ? 16 * Math.sin(t * 80) : 0), sx: (t) => (t > 0.44 && t < 0.94 ? 0.22 * Math.sin(t * 90) : 0) },
    ...pair('trackL', 'trackR', { y: chug(0.04, 0.33, 7, 0.9) }), all: { y: k('.33 3, .44 -3!, .54 0, .62 1.4, .69 -.6, .76 1, .9 0'), r: k('.2 -3, .33 4, .44 -5!, .6 3, .7 -2, .8 1, .92 0'), x: k('.33 -2, .44 2!, .6 0'), s: k('.33 -.05, .44 .13!, .6 .04, .92 0') } } },
  // Iron Bull: one hoof scrapes, the pipes go, and then there is only bull
  16: { ms: 1700, pop: 1.4, hit: 0.52, parts: {
    hoofR: { y: k('.06 -5, .11 1!, .16 -5, .21 1!, .26 -5, .31 1!, .4 0, .47 -7, .52 3!, .7 0'), r: k('.06 -13, .11 9!, .16 -13, .21 9!, .26 -13, .31 9!, .4 0') }, hoofL: { y: k('.4 0, .47 -5, .52 3!, .7 0'), s: k('.47 0, .52 .2!, .7 0') },
    head: { y: k('.12 2, .4 7, .47 5, .52 9!, .62 -7^, .76 -4, .92 0'), r: k('.12 5, .24 -4, .4 0, .52 0, .6 -11!, .7 12, .8 -4, .92 0'), s: k('.4 -.05, .52 .3!, .64 .16, .82 .06, .94 0') }, snout: { y: osc(6, 0.5), s: k('.4 0, .52 .1!, .7 .04') }, ...pair('hornL', 'hornR', { r: k('.4 -5, .52 6!, .7 0') }),
    rage: { on: [[0.27, 0.92]], s: osc(8, 0.07) }, roar: { on: [[0.55, 0.84]], sy: k('.55 -.3, .62 .16^, .82 -.1') }, ...pair('pipeL', 'pipeR', { s: add(shake(0.1, 0.05, 0.5), k('.44 0, .52 .3^, .8 0')), r: k('.4 0, .52 -14^, .8 0') }),
    body: { y: k('.4 3, .52 -2!, .76 0'), sy: k('.4 -.07, .52 .08!, .7 0'), r: osc(3, 1.6) }, all: { y: k('.4 -5, .52 7!, .64 1, .78 0'), s: k('.4 -.16, .52 .36!, .64 .2, .82 .1, .94 0'), x: add(chug(0.04, 0.4, 4, 1.2), k('.52 0, .6 -2, .7 2, .8 0')) } } },
  // Submarine: down it goes; the periscope has a look; up it comes, and ptoo
  19: { ms: 1900, pop: 1.42, hit: 0.64, parts: {
    body: { y: add(k('.07 -2, .2 24, .39 24, .49 -11^, .56 -5, .585 -8, .64 0!, .74 -4, .86 -1, .95 0'), osc(2, 0.6)), r: k('.07 -4, .2 5, .39 0, .49 -5^, .6 4, .7 -4, .84 2'), s: k('.49 .05, .55 -.06, .6 .1^, .8 .03') }, scope: { y: k('.1 0, .2 -3, .39 -3, .5 -1, .56 3, .8 3, .92 0'), sx: k('.22 0, .245 -2!, .3 -2, .325 0!, .39 0'), r: k('.22 -4, .28 7, .34 -5, .39 0') },
    ...pair('lidL', 'lidR', { y: k('.2 0, .46 -4.6^, .54 -4.6, .58 2.4!, .68 2, .74 -3^, .86 -1, .95 0'), r: k('.46 -8^, .54 -8, .58 14!, .7 0') }), ...pair('finL', 'finR', { r: add(k('.2 -30, .39 -20, .49 34^, .62 -22!, .78 10, .94 0'), osc(4, 7)) }), tower: { y: k('.49 0, .53 -2.4^, .6 0') }, sail: { sy: k('.49 .3^, .62 -.1!, .76 0') },
    mouth: { s: k('.5 0, .55 -.3, .59 .1!, .7 0'), off: [[0.57, 0.76]] }, spit: { on: [[0.57, 0.76]], s: k('.57 -.3, .6 .3^, .72 0, .76 -.2') }, torpedo: { on: [[0.58, 0.64]], s: k('.58 -.5, .64 2.4!, .65 0'), y: k('.58 0, .64 4!, .65 0') }, sea: { y: add(osc(3, 1.1), k('.2 1.6!, .28 0, .47 -3!, .58 1, .7 0')), x: osc(2, 1.4) } } },
  // Ember Owl: the fire goes out. Nobody move. It was only asleep
  20: { ms: 1950, pop: 1.42, hit: 0.6, parts: {
    eyes: { off: [[0.15, 0.2], [0.23, 0.56]], s: k('.1 -.1, .22 -.3, .5 -.4, .56 -.4, .65 .34^, .84 .16, .94 0') }, ash: { on: [[0.17, 0.57]] }, brows: { y: k('.2 3, .5 3.4, .56 3.4, .65 -4^, .84 -2.6, .94 0'), r: osc(2, 1.4) }, grate: { s: add(k('.2 -.05, .5 -.05, .56 -.05, .65 .26^, .84 .12, .94 0'), osc(9, 0.03)) },
    head: { y: k('.2 3.4, .5 5, .56 5, .65 -7^, .84 -4, .94 0'), r: k('.2 -7, .36 -11, .52 -9, .6 5!, .7 -4, .84 0'), s: k('.5 -.05, .56 -.05, .65 .16^, .84 .08, .94 0') }, ...pair('earL', 'earR', { r: k('.2 -16, .5 -22, .56 -22, .65 20^, .84 10, .94 0') }), beak: { off: [[0.585, 0.86]], y: k('.36 .6') }, hoot: { on: [[0.585, 0.86]], s: osc(7, 0.12) },
    ...pair('wingL', 'wingR', { r: add(k('.2 -7, .5 -10, .56 -10, .65 104^, .72 88, .82 98, .95 0'), (t) => (t > 0.62 && t < 0.9 ? 9 * Math.sin((t - 0.62) * 60) : 0)), s: k('.5 -.06, .56 -.06, .65 .34^, .84 .26, .95 0') }), body: { sy: k('.2 -.07, .5 -.09, .56 -.09, .65 .1^, .84 .05'), sx: k('.48 .04, .6 .02') }, claws: { y: k('.6 0, .64 1, .7 0') },
    all: { y: k('.2 1, .5 2.6, .56 2.6, .65 -8^, .84 -6, .96 0') } } },
  // Strider: the lamp looks for you, finds you, and the house takes one step
  22: { ms: 1900, pop: 1.4, hit: 0.6, smear: ['shinR', 'footR'], parts: {
    blaze: { on: [[0.1, 0.9]], s: osc(9, 0.1) }, lamp: { x: k('.1 0, .2 -4, .34 4, .42 0'), s: k('.36 0, .44 .3^, .6 .1, .84 .1, .94 0') }, body: { y: k('.12 2, .36 -11, .5 -13, .6 -3!, .68 -8^, .84 -6, .96 0'), r: k('.2 4, .34 -4, .5 -9, .6 5!, .7 -3, .84 1, .95 0'), s: k('.5 .02, .6 .12!, .72 .04') },
    roof: { y: k('.58 0, .66 -8^, .74 0!, .78 -2, .82 0'), r: k('.58 0, .66 -8^, .74 4, .82 0') }, ...pair('shutL', 'shutR', { r: k('.12 -8, .4 14^, .84 10, .94 0'), y: k('.12 2, .4 .8, .6 -2.4^, .84 -1, .94 0') }), ...pair('winL', 'winR', { s: k('.12 -.14, .4 .14^, .6 .26^, .84 .1, .94 0') }), gape: { on: [[0.52, 0.88]], sy: k('.52 -.2, .6 .16^, .84 0') }, door: { off: [[0.52, 0.88]] },
    hipL: { r: k('.36 9, .5 14, .6 7!, .84 6, .95 0') }, shinL: { r: k('.36 -9, .5 -5, .6 -12!, .84 -7, .95 0'), sy: k('.12 -.08, .36 .46, .5 .54, .6 .12!, .84 .24, .96 0') }, footL: { r: k('.36 0, .5 -9, .6 5!, .84 0'), sy: k('.12 .08, .36 -.31, .5 -.35, .6 -.1!, .84 -.19, .96 0') },
    hipR: { r: k('.36 -9, .42 -9, .53 16, .6 -5!, .84 -6, .95 0'), y: k('.42 0, .53 -6, .6 0!') }, shinR: { r: k('.36 9, .42 9, .53 -84, .6 4!, .84 7, .95 0'), sy: k('.12 -.08, .36 .46, .42 .46, .53 .2, .6 .12!, .84 .24, .96 0') }, footR: { r: k('.42 0, .53 50, .6 0!'), s: k('.42 0, .53 .4, .6 .85!, .82 .35, .95 0'), sy: k('.12 .08, .36 -.31, .42 -.31, .53 -.15, .6 -.1!, .84 -.19, .96 0') },
    rear: { r: k('.36 -6, .5 8, .6 -4!, .84 0') }, deck: { r: osc(3, 2) }, all: { x: k('.36 0, .5 -5, .6 -2!, .84 -1'), y: k('.6 1!, .7 0') } } },
};

export const THINGS: typeof Things = {
  m_nut: { rows: ['.KKKK.', 'KaaabK', 'KaKKbK', 'KaKKbK', 'KabbbK', '.KKKK.'], colours: { a: '#eef2f8', b: '#8d9ab0' } },
  m_bone: { rows: ['.KK...KK.', 'KaaKKKaaK', 'KaaaaaaaK', 'KaaKKKabK', '.KK...KK.'], colours: { a: '#fffaea', b: '#c8bb9b' } },
  m_boot: { rows: ['KKKKK..', 'KabbK..', 'KabbK..', 'KabbKKK', 'KabbbbK', 'KcccccK', 'KKKKKKK'], colours: { a: '#b07946', b: '#825034', c: '#2d1a1e' } },
  m_fish: { rows: ['K..KKKK..', 'KKKaaaaK.', 'KbaaaaKaK', 'KKKbbbbK.', 'K..KKKK..'], colours: { a: 'L', b: 'S' } },
  m_plume: { rows: ['....KKK', '..KKLLK', '.KLLSSK', 'KLLSSK.', 'KLSSK..', 'YKKK...'], colours: { L: 'L', S: 'S', Y: '#ffcf3f' } },
  m_tile: { rows: ['KKKKKK', 'KLSSSK', 'KLSSSK', '.KSSK.', '..KK..'], colours: { L: 'L', S: 'S' } },
  m_shirt: { rows: ['KKK.KKK', 'KaaKaaK', 'KaaaabK', '.KaabK.', '.KaabK.', '.KKKKK.'], colours: { a: '#ffffff', b: '#c4c4d8' } },
};

export const EFFECTS: Record<string, (f: Fx) => void> = {
  14: (f) => {
    f.during(60, f.hit - 60, 70, (q) => f.behind(() => { f.sparks(-4, 6 - q * 12, 2, { v: [60, 140], dir: 110, spread: 40, ramp: ['#ffffff', f.c.light, f.c.main], len: 6, life: [0.18, 0.34] }); f.sparks(36, 6 - q * 12, 2, { v: [60, 140], dir: 70, spread: 40, ramp: ['#ffffff', f.c.light, f.c.main], len: 6, life: [0.18, 0.34] }); }));
    f.during(120, f.ms * 0.86, 170, () => f.puffs(16 + rnd(-10, 10), 34, 2, { v: [40, 100], dir: 90, spread: 90, r: [1.2, 2.8], ramp: STEAM, drag: 3 }));
    f.at(f.hit, () => {
      f.glow(16, 34, 40, '#fff2b0', { a: 0.9, life: 0.4 }); f.slam(16, 36, 1.05, 4); f.ring(16, 33, 34, { ramp: ['#ffffff', f.c.light, f.c.main], w: 3, flat: 0.5, life: 0.5 });
      f.throw('m_nut', 16, 33, 13, { v: [150, 330], dir: -90, spread: 170, g: 280, spin: 16, size: 1.4, life: [0.8, 1.3] }); f.throw('screw', 16, 33, 12, { v: [140, 320], dir: -90, spread: 170, g: 280, spin: 18, size: 1.3, life: [0.8, 1.3] }); f.throw('cogS', 16, 33, 8, { v: [140, 300], dir: -90, spread: 170, g: 270, spin: 15, size: 1.4 }); f.sparks(16, 34, 16, { v: [120, 280], dir: -90, spread: 170, ramp: BRASS, len: 8, g: 160 });
    });
    f.during(f.hit + 160, f.ms * 0.86, 90, () => { f.throw(Math.random() < 0.5 ? 'm_nut' : 'screw', 16 + rnd(-24, 24), 34, 1, { v: [50, 120], dir: -90, spread: 60, g: 280, spin: 14, size: 1.1, life: [0.4, 0.7] }); });
  },
  15: (f) => {
    f.during(60, f.ms * 0.4, 105, (q) => f.puffs(24, -11, 3, { v: [50, 120 + 60 * q], dir: -80, spread: 40, r: [1.4, 3.4], ramp: SOOT, drag: 2.6, g: -30 }));
    f.at(f.ms * 0.33, () => { f.puffs(4, 35, 6, { v: [50, 120], dir: 200, spread: 50, r: [1.6, 3.4], ramp: DUST, drag: 3.4 }); f.puffs(28, 35, 6, { v: [50, 120], dir: -20, spread: 50, r: [1.6, 3.4], ramp: DUST, drag: 3.4 }); });
    f.at(f.hit, () => {
      f.slam(16, 36, 1.45, 18); f.behind(() => f.puffs(16, 28, 26, { v: [110, 260], dir: -90, spread: 180, r: [2, 5.4], ramp: ['#e4b066', '#bc7e40', '#87512a', '#4a291d'], drag: 3, life: [0.4, 0.8] }));
      f.throw('rock', 16, 20, 9, { v: [130, 280], dir: -90, spread: 170, g: 280, size: 1.6 }); f.throw('m_boot', 16, 18, 1, { v: [190, 230], dir: -60, spread: 20, g: 230, spin: 10, size: 1.8, life: [1.1, 1.3] }); f.throw('m_bone', 16, 18, 2, { v: [180, 260], dir: -120, spread: 40, g: 240, spin: 12, size: 1.6, life: [1, 1.3] }); f.throw('feather', 15, -8, 3, { v: [40, 90], dir: -90, spread: 150, g: 30, wob: 3, life: [0.9, 1.3] });
    });
    // Chewing.
    for (const t of [0.56, 0.69, 0.8]) f.at(f.ms * t, () => { f.ring(16, 18, 20, { ramp: DUST, w: 2, flat: 0.4, life: 0.3 }); f.throw('chip', 5, 17, 6, { v: [80, 180], dir: -150, spread: 70, g: 260 }); f.throw('chip', 27, 17, 6, { v: [80, 180], dir: -30, spread: 70, g: 260 }); f.puffs(16, 15, 5, { v: [70, 160], dir: Math.random() < 0.5 ? 180 : 0, spread: 40, r: [1, 2.6], ramp: ['#e4b066', '#bc7e40', '#87512a'], drag: 3 }); });
    f.at(f.ms * 0.85, () => { f.puffs(24, -11, 14, { v: [90, 210], dir: -85, spread: 36, r: [2, 4.6], ramp: SMOKE, drag: 2.8, g: -20 }); f.throw('m_nut', 24, -12, 3, { v: [120, 200], dir: -90, spread: 40, g: 260 }); });
  },
  16: (f) => {
    for (const t of [0.11, 0.21, 0.31]) f.at(f.ms * t, () => { f.puffs(29, 35, 8, { v: [70, 180], dir: 20, spread: 60, r: [1.4, 3.6], ramp: DUST, drag: 3.2 }); f.sparks(28, 35, 6, { v: [90, 200], dir: -10, spread: 50, ramp: BRASS, len: 5, g: 120 }); f.throw('chip', 28, 34, 3, { v: [80, 170], dir: -30, spread: 60, g: 250 }); });
    f.during(f.ms * 0.08, f.hit - 60, 95, (q) => { jet(f, 5, -11, -105, 2, 0.5 + q * 0.7); jet(f, 27, -11, -75, 2, 0.5 + q * 0.7); if (q > 0.35) { jet(f, 11, 27, 130, 2, 0.6); jet(f, 21, 27, 50, 2, 0.6); } });
    f.at(f.hit, () => {
      f.glow(16, 18, 70, '#ffb52e', { a: 1, life: 0.6 }); f.impact(16, 18, 1.7, ['#ffffff', '#ffe65a', '#ff9a2e', '#c5301f']); f.slam(4, 36, 1.4, 12); f.slam(28, 36, 1.4, 12); jet(f, 6, 24, 175, 20, 1.7); jet(f, 26, 24, 5, 20, 1.7); jet(f, 5, -9, -110, 14, 1.4); jet(f, 27, -9, -70, 14, 1.4);
      f.throw('screw', 16, 6, 9, { v: [130, 280], dir: -90, spread: 160, g: 270, spin: 16, size: 1.2 }); f.behind(() => f.puffs(16, 30, 26, { v: [130, 310], dir: -90, spread: 190, r: [2, 5.6], ramp: DUST, drag: 2.8, life: [0.5, 0.95] }));
    });
    f.during(f.hit + 60, f.ms * 0.84, 60, () => { f.puffs(16 + rnd(-3, 3), 33, 3, { v: [80, 200], dir: 90 + rnd(-70, 70), spread: 40, r: [1.2, 3.2], ramp: FIRE, drag: 3, life: [0.2, 0.45] }); f.throw('ember', 16 + rnd(-8, 8), 32, 1, { v: [70, 170], dir: -90, spread: 170, g: 90, size: 0.9 }); });
  },
  19: (f) => {
    const drops = (x: number, n: number, v: number) => { const dir = -90 + (x - 16) * 2.4; f.throw('splash', x, 31, n * 0.7, { v: [v * 0.5, v], dir, spread: 46, g: 300, spin: 0, size: 1.2, life: [0.4, 0.8] }); f.behind(() => f.puffs(x, 31, n, { v: [v * 0.4, v * 0.9], dir: -90, spread: 100, r: [1.4, 3.6], ramp: WATER, drag: 2.4, g: 180, life: [0.35, 0.7] })); };
    f.at(f.ms * 0.15, () => { drops(8, 6, 130); drops(24, 6, 130); f.ring(16, 31, 26, { ramp: ['#ffffff', '#7ec5d6', '#3c8cb4'], w: 2.4, flat: 0.3, life: 0.5 }); });
    f.during(f.ms * 0.21, f.ms * 0.4, 75, (q) => { f.throw('bubble', 16 + rnd(-12, 12), 32, 2, { v: [24, 60], dir: -90, spread: 30, g: -30, spin: 0, wob: 2, size: 0.9 + q * 0.4, life: [0.4, 0.8] }); });
    f.at(f.ms * 0.43, () => { drops(-2, 14, 270); drops(34, 14, 270); f.behind(() => f.puffs(16, 30, 16, { v: [120, 270], dir: -90, spread: 120, r: [1.8, 4.4], ramp: WATER, drag: 2.4, g: 170, life: [0.4, 0.75] })); f.ring(16, 31, 46, { ramp: ['#ffffff', '#dbf4f3', '#3c8cb4'], w: 4, flat: 0.3, life: 0.6 }); f.throw('m_fish', 6, 28, 1, { v: [190, 220], dir: -110, spread: 10, g: 240, spin: 7, size: 1.7, life: [1.1, 1.2] }); f.throw('m_fish', 27, 28, 1, { v: [200, 230], dir: -66, spread: 10, g: 240, spin: 7, size: 1.4, life: [1.1, 1.2] }); });
    f.at(f.ms * 0.575, () => { jet(f, 9, 20, 200, 6, 0.9); jet(f, 23, 20, -20, 6, 0.9); });
    f.at(f.hit, () => {
      f.glow(16, 30, 80, '#fff3a6', { a: 1, life: 0.6 }); f.impact(16, 30, 1.5, ['#ffffff', '#fff3a6', '#fcb935', '#f1701f']); f.puffs(16, 32, 20, { v: [80, 230], dir: 90, spread: 150, r: [2.4, 5.4], ramp: ['#fffbe0', '#ffe27a', '#ff9a2e', '#c5301f', '#554c66'], drag: 3.2, life: [0.3, 0.6] }); f.behind(() => f.puffs(16, 24, 28, { v: [150, 320], r: [2.6, 6.4], ramp: ['#ffe27a', '#ff9a2e', '#c5301f', '#554c66', '#3a3448'], drag: 2.8, life: [0.5, 1] }));
      scrap(f, 16, 30, 12, -90, 180); drops(0, 10, 300); drops(32, 10, 300);
    });
    f.during(f.hit + 120, f.ms * 0.9, 80, () => { f.throw('splash', 16 + rnd(-28, 28), -22, 2, { v: [20, 60], dir: 90, spread: 20, g: 220, spin: 0, size: 1, life: [0.5, 0.8] }); });
  },
  20: (f) => {
    f.at(f.ms * 0.15, () => { for (const x of [3, 29]) f.puffs(x, -8, 5, { v: [30, 80], dir: -90, spread: 60, r: [1.4, 3.2], ramp: SMOKE, g: -30, life: [0.6, 1] }); });
    f.during(f.ms * 0.2, f.ms * 0.46, 130, () => f.puffs(Math.random() < 0.5 ? 3 : 29, -8, 1, { v: [20, 44], dir: -90, spread: 24, r: [1.4, 2.8], ramp: SMOKE, g: -26, life: [0.7, 1.1] }));
    // Somebody blows on the coals: they pull the sparks in.
    f.during(f.ms * 0.46, f.hit - 30, 34, (q) => { const a = q * 21; f.sparks(16 + Math.cos(a) * 27, 24 + Math.sin(a) * 22, 2, { v: [90, 170], dir: (a * 180) / Math.PI + 180, spread: 14, ramp: FIRE, len: 7, life: [0.16, 0.28] }); });
    f.at(f.hit, () => {
      f.glow(16, 14, 104, '#ffb52e', { a: 1, life: 0.9 }); f.impact(16, 20, 1.3, ['#ffffff', '#fff3a6', '#fcb935', '#f1701f']); f.ring(16, 14, 60, { ramp: ['#fff3a6', f.c.light, f.c.main], w: 5, life: 0.65 });
      f.behind(() => { for (const x of [-6, 16, 38]) f.puffs(x, 30, 16, { v: [130, 300], dir: -90, spread: 60, r: [2.4, 6], ramp: ['#fffbe0', '#ffe27a', '#ff9a2e', '#e0432f', '#7a1522'], drag: 2.2, g: -60, life: [0.5, 1] }); });
      f.throw('m_plume', 16, 12, 12, { v: [90, 240], dir: -90, spread: 230, g: 50, wob: 3, spin: 6, size: 1.4, life: [1, 1.5] }); f.throw('ember', 16, 20, 12, { v: [110, 260], dir: -90, spread: 220, g: 60, size: 1.2 });
    });
    f.during(f.hit + 60, f.ms * 0.9, 55, () => { const s = Math.random() < 0.5 ? -1 : 1; f.behind(() => f.puffs(16 + s * rnd(12, 34), rnd(-6, 12), 3, { v: [50, 130], dir: -90, spread: 40, r: [1.4, 3.8], ramp: FIRE, g: -60, life: [0.3, 0.6] })); f.throw('ember', 16 + s * rnd(8, 34), rnd(-4, 16), 1, { v: [40, 110], dir: -90, spread: 100, g: 24, wob: 2, size: 0.9 }); });
  },
  22: (f) => {
    const glare: readonly string[] = ['#ffffff', '#dffff0', '#a6f0d0'];
    // The lamp searches left and right, and stops at you.
    f.during(f.ms * 0.12, f.ms * 0.4, 48, (q) => f.behind(() => f.beam(16 + Math.sin(q * 6.6) * -4, -3 - q * 8, 90 + Math.sin(q * 6.6) * 62, 66, { ramp: glare, w: 12, life: 0.09 })));
    f.at(f.ms * 0.42, () => { f.glow(16, -10, 50, '#c4ffd8', { a: 1, life: 0.5, over: true }); f.ring(16, -10, 24, { ramp: glare, w: 2, life: 0.35 }); });
    for (const t of [0.16, 0.26, 0.34]) f.at(f.ms * t, () => { jet(f, 1, 6, 200, 4, 0.7); jet(f, 31, 6, -20, 4, 0.7); });
    f.at(f.ms * 0.5, () => { jet(f, 33, 4, -40, 10, 1.1); });
    f.at(f.hit, () => {
      f.glow(29, 34, 46, '#fff2b0', { a: 0.9, life: 0.4 }); f.slam(29, 36, 1.9, 22); f.ring(29, 36, 56, { ramp: DUST, w: 5, flat: 0.34, life: 0.65 }); f.behind(() => f.puffs(28, 32, 26, { v: [130, 310], dir: -90, spread: 180, r: [2.2, 6], ramp: DUST, drag: 2.8, life: [0.5, 1] }));
      f.throw('m_tile', 16, -4, 13, { v: [110, 260], dir: -90, spread: 150, g: 250, spin: 12, size: 1.4, life: [0.9, 1.3] }); f.throw('m_shirt', 10, 6, 1, { v: [150, 180], dir: -120, spread: 20, g: 110, drag: 1.6, spin: 4, size: 1.8, life: [1.2, 1.4] }); f.puffs(23, -14, 10, { v: [70, 160], dir: -90, spread: 50, r: [2, 4.4], ramp: SMOKE, drag: 2.8 });
    });
    f.at(f.ms * 0.74, () => { f.puffs(16, 6, 10, { v: [60, 150], dir: Math.random() < 0.5 ? 0 : 180, spread: 60, r: [1.4, 3.2], ramp: DUST, drag: 3.4 }); f.throw('m_tile', 16, 2, 4, { v: [80, 170], dir: -90, spread: 170, g: 250 }); });
    f.during(f.hit + 100, f.ms * 0.86, 140, () => f.puffs(23, -14, 2, { v: [40, 90], dir: -90, spread: 30, r: [1.6, 3.4], ramp: COPPER.slice(1), g: -20, life: [0.4, 0.8] }));
  },
};
export const QUAKE: Record<string, 1 | 2> = { 14: 1, 15: 2, 16: 2, 19: 2, 20: 1, 22: 2 };

export const SOUNDS: Record<string, (s: Snd) => void> = {
  // Dragonfly: canvas wings that wind up to a whirr, a whoop, the dive, and a bagful of bolts all over the table
  14: (s) => {
    for (let i = 0; i < 26; i++) s.flap(s.f(0.02) + s.f(0.5) * (i / 26) ** 0.8, 0.1 + i * 0.008, 520 + i * 14);
    s.tone(s.f(0.04), s.f(0.44), [semi(D4, -12), semi(D4, -5), semi(D4, 0), semi(D4, 2)], { type: 'sawtooth', vol: 0.1, vib: [26, 90], low: [500, 1500, 1800], env: [0.2, 0.8, 1, 0.6] });
    s.voice(s.f(0.4), s.f(0.17), [520, 700, 780, 640], { vol: 0.24, mouth: ['u', 'i', 'i'], size: 0.8, vib: [9, 60] }); // wheee
    s.tone(s.f(0.46), s.hit - s.f(0.46), [1175, 880, 440], { type: 'triangle', vol: 0.15, env: [0.3, 0.8, 1, 0] });
    s.thud(s.hit, 1.3, 0.62); s.noise(s.hit, 200, { f: [2600, 1100], q: 0.6, vol: 0.5 }); s.metal(s.hit, 640, 300, 0.24);
    for (let i = 0; i < 24; i++) { const t = s.hit + 30 + i * rnd(16, 27); if (i % 2) s.metal(t, rnd(900, 2600), 110, 0.1 * (1 - i / 34), rnd(-0.7, 0.7)); else s.coin(t, 0.07 * (1 - i / 34), rnd(-0.7, 0.7), rnd(1800, 3800)); }
    s.laugh([0.66, 0.71, 0.76].map((q) => s.f(q)), 520, 60, { vol: 0.24, size: 0.8, mouth: ['e', 'i'], drop: 1.1 });
    for (let i = 0; i < 10; i++) s.flap(s.f(0.64) + i * 48, 0.11 - i * 0.008, 560);
  },
  // Digger: chugs, a hungry squeal of the ram, CHOMP, three good crunches, and a very satisfied burp
  15: (s) => {
    for (let i = 0; i < 7; i++) { const t = s.f(0.04) + s.f(0.3) * (i / 7) ** 0.85; s.thud(t, 0.5, 0.16); s.noise(t, 80, { f: [900, 500], vol: 0.24 }); }
    s.tone(s.f(0.12), s.f(0.21), [180, 260, 420, 390], { type: 'sawtooth', vol: 0.12, low: [700, 1900], env: SWELL, vib: [22, 40] }); s.creak(s.f(0.2), s.f(0.14), 460, 0.5);
    s.thud(s.hit, 1.9, 0.78); s.metal(s.hit, 392, 420, 0.36); s.knock(s.hit, 170, 0.5); s.noise(s.hit, 260, { f: [1900, 700, 300], q: 0.6, vol: 0.6 }); s.debris(s.hit + 50, 420, 0.24);
    for (const [q, v] of [[0.56, 1], [0.69, 0.85], [0.8, 0.7]] as const) { s.noise(s.f(q), 130, { from: 'crackle', f: [1500, 800], q: 0.6, vol: 0.95 * v }); s.noise(s.f(q), 90, { f: [1300, 600], q: 0.8, vol: 0.4 * v }); s.knock(s.f(q), 240, 0.3 * v); s.metal(s.f(q), 587, 90, 0.1 * v); }
    for (let i = 0; i < 5; i++) s.tone(s.hit + 130 + i * 90, 60, [2600 + i * 90, 3400, 2900], { vol: 0.045, env: [0.4, 1, 0], pan: 0.4 }); // the bird has an opinion
    s.voice(s.f(0.845), 190, [104, 86, 70], { vol: 0.36, mouth: ['o', 'a', 'o'], size: 1.3, rough: 0.8, rate: 30 }); hiss(s, s.f(0.85), 200, 0.2, 0.3);
  },
  // Iron Bull: three scrapes, the pipes blow, a snort, then hooves and a head of iron
  16: (s) => {
    for (const q of [0.07, 0.17, 0.27]) { s.noise(s.f(q), s.f(0.05), { f: [700, 1900, 1100], q: 1.2, vol: 0.5, env: RISE, pan: 0.35 }); s.metal(s.f(q + 0.045), 330, 150, 0.17, 0.35); s.knock(s.f(q + 0.045), 210, 0.3, 0.35); }
    hiss(s, s.f(0.33), 170, 0.34, -0.3); hiss(s, s.f(0.36), 170, 0.34, 0.3);
    s.tone(s.f(0.1), s.hit - s.f(0.1), [73, 82, 98, 147], { type: 'sawtooth', vol: 0.22, env: RISE, low: [260, 1100], vib: [13, 40] });
    for (let i = 0; i < 4; i++) { s.thud(s.f(0.41) + i * 43, 0.8, 0.22 + i * 0.05); s.knock(s.f(0.41) + i * 43, 250 + i * 20, 0.24); }
    s.thud(s.hit, 2, 0.82); s.metal(s.hit, 294, 900, 0.46); s.metal(s.hit + 8, 440, 600, 0.24); s.noise(s.hit, 380, { f: [2200, 900, 300], q: 0.5, vol: 0.6 });
    s.voice(s.hit + 40, s.f(0.3), [98, 147, 139, 110, 78], { vol: 0.62, mouth: ['u', 'o', 'a', 'o'], size: 1.4, rough: 0.7, rate: 26, breath: 0.25, wet: 0.35 }); s.brass(s.hit + 40, 520, semi(D4, -12), [0, 7], 0.13);
    s.fire(s.hit, s.f(0.32), 0.26); hiss(s, s.f(0.86), 200, 0.2);
  },
  // Submarine: blub, a ping that comes back, up through the surface, ptoo, and what it hits
  19: (s) => {
    s.splash(s.f(0.14), 0.8, 0.4); s.bubbles(s.f(0.17), s.f(0.24), 15, 0.17);
    for (const [q, v] of [[0.225, 0.2], [0.335, 0.22]] as const) { s.tone(s.f(q), 420, semi(s.min * 4, 0), { vol: v, wet: 0.7, env: [1, 0.5, 0.25, 0.1, 0] }); s.tone(s.f(q) + 130, 340, semi(s.min * 4, 0), { vol: v * 0.3, wet: 0.8, pan: 0.5 }); }
    for (const q of [0.24, 0.32]) s.creak(s.f(q), 60, 880, 0.26);
    s.whoosh(s.f(0.39), 200, 0.5, 700); s.splash(s.f(0.43), 1.5, 0.66); s.tone(s.f(0.44), 320, [semi(s.min, -12), semi(s.min, -5)], { type: 'square', vol: 0.12, low: [900, 600], env: SWELL }); // toot
    s.tone(s.f(0.572), 90, [220, 620, 300], { type: 'triangle', vol: 0.4, env: [0.6, 1, 0] }); s.noise(s.f(0.572), 110, { f: [1200, 3200], q: 1, vol: 0.55 }); // ptoo
    s.thud(s.hit, 2, 0.82); s.thunder(s.hit, 1, 0.4); s.noise(s.hit, 420, { f: [2000, 700, 260], q: 0.5, vol: 0.7 }); s.metal(s.hit, 392, 500, 0.24); s.splash(s.hit + 90, 1.4, 0.5); s.debris(s.hit + 120, 460, 0.18);
    for (let i = 0; i < 9; i++) s.tone(s.hit + 330 + i * rnd(30, 58), 60, [rnd(900, 1500), rnd(1600, 2300)], { vol: 0.055, env: [0.3, 1, 0], pan: rnd(-0.6, 0.6) });
    s.bubbles(s.f(0.82), s.f(0.14), 7, 0.13);
  },
  // Ember Owl: the fire sighs and goes out; ticking iron; two notes in the dark, and it is very much awake
  20: (s) => {
    s.fire(0, s.f(0.2), 0.24, [1, 0.8, 0.4, 0.1, 0]); s.tone(s.f(0.1), s.f(0.12), [semi(s.min, 0), semi(s.min, -7)], { type: 'triangle', vol: 0.16, env: [0.5, 1, 0.4, 0] }); hiss(s, s.f(0.14), 240, 0.2);
    for (const q of [0.24, 0.29, 0.355, 0.44]) { tick(s, s.f(q), 0.14, false, rnd(-0.4, 0.4)); s.metal(s.f(q), 1175, 80, 0.035); }
    s.noise(s.f(0.44), s.hit - s.f(0.44), { f: [300, 800, 2400], q: 0.8, vol: 0.5, env: RISE });
    s.thud(s.hit, 1.5, 0.6); s.fire(s.hit, s.f(0.36), 0.6); s.noise(s.hit, 300, { f: [1800, 700], q: 0.5, vol: 0.5 });
    const hoot = (at: number, dur: number, v: number) => { s.voice(at, dur, [s.min * 1.4, s.min * 1.5, s.min * 1.5, s.min * 1.42], { vol: v, mouth: ['u', 'o', 'u'], size: 1.05, breath: 0.2, wet: 0.5, env: [0.1, 1, 0.9, 0.5, 0] }); s.tone(at, dur, [s.min * 1.4, s.min * 1.5, s.min * 1.5, s.min * 1.4], { vol: v * 0.7, env: SWELL, wet: 0.5 }); };
    hoot(s.hit, 170, 0.5); hoot(s.hit + 215, 430, 0.56); // hoo-HOOO
    s.choir(s.hit, s.f(0.36), s.min, [-12, 0, 3, 7], 0.09, { mouth: ['o', 'a'] }); s.brass(s.hit, 620, s.min, [-12, 0, 7], 0.14); s.run(s.hit + 30, 40, s.min * 2, [0, 3, 7, 12, 15, 19, 24], { vol: 0.06, len: 260 });
    for (let i = 0; i < 6; i++) s.flap(s.hit + 60 + i * 86, 0.22 - i * 0.02, 300);
    tick(s, s.f(0.95), 0.12, false);
  },
  // Strider: joints and steam, the lamp hums left and right, ding, one leg goes up, and the street moves
  22: (s) => {
    for (const [q, p] of [[0.1, -0.5], [0.18, 0.5], [0.27, -0.5], [0.34, 0.5]] as const) { hiss(s, s.f(q), 110, 0.24, p); s.metal(s.f(q), 220 + 40 * q * 10, 160, 0.13, p); }
    s.creak(s.f(0.14), s.f(0.22), 240, 0.6);
    s.tone(s.f(0.12), s.f(0.29), [semi(s.maj, 0), semi(s.maj, 5), semi(s.maj, 0), semi(s.maj, 7)], { type: 'triangle', vol: 0.12, vib: [15, 40], env: SWELL, wet: 0.4 });
    s.bell(s.f(0.42), s.maj * 2, 500, 0.24); // found you
    ratchet(s, s.f(0.43), s.f(0.53), 8, 0.18, 1); s.tone(s.f(0.43), s.f(0.11), [110, 165, 220], { type: 'sawtooth', vol: 0.14, low: [500, 1300], env: RISE });
    s.whoosh(s.hit - 130, 170, 0.6, 520, 0.3);
    s.thud(s.hit, 2.3, 0.86); s.knock(s.hit, 130, 0.5, 0.3); s.thunder(s.hit, 0.9, 0.36, 0.2); s.noise(s.hit, 420, { f: [1500, 600, 240], q: 0.5, vol: 0.62 }); s.metal(s.hit, 294, 700, 0.26, 0.3); s.debris(s.hit + 70, 520, 0.22);
    whistle(s, s.hit + 40, 460, s.maj, 0.3);
    s.thud(s.f(0.74), 0.7, 0.34); for (let i = 0; i < 9; i++) s.knock(s.f(0.68) + i * 38, rnd(600, 1300), 0.12, rnd(-0.6, 0.6)); // tiles
    boing(s, s.f(0.74), 150, 200, 0.1); s.creak(s.f(0.85), s.f(0.1), 280, 0.3); s.noise(s.f(0.97), 40, { f: [900], vol: 0.2, env: FADE });
  },
};
export const LEVELS: Record<string, number> = { 14: 0.49, 15: 0.54, 16: 0.36, 19: 0.39, 20: 0.265, 22: 0.48 };
