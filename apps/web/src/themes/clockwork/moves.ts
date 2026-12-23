// How the Clockwork Court moves (see art/moves.ts for the kit and tools/pixel-art/clockwork.py for the parts).
import { add, ease, flips, k, osc, pair, shake, toss } from '../../art/movekit.ts';
import type { Move, Track } from '../../art/movekit.ts';

/** A machine that gets faster: back and forth between two times, slowly at first. */
const chug = (from: number, to: number, n: number, a: number, phase = 0): Track => (t) => (t > from && t < to ? a * Math.sin(((t - from) / (to - from)) ** 1.7 * n * 2 * Math.PI + phase) : 0);

export const CLOCKWORK_MOVES: Record<string, Move> = {
  // Mouse: the key turns three times, it trembles, and off it goes in all directions
  1: { ms: 1600, pop: 1.36, hit: 0.44, parts: {
    key: { sx: add(flips(0.1, 0.38, 3), flips(0.44, 0.88, 7)), s: k('.1 .1, .4 .16, .5 0') }, all: { x: add(k('.4 1.6, .5 -8!, .58 7, .68 -6, .78 5, .88 0'), shake(0.7, 0.2, 0.44)), y: k('.4 1.4, .47 -7!, .54 0, .6 -4, .66 0, .73 -3, .8 0'), r: k('.4 4, .5 -11!, .58 9, .68 -8, .78 6, .88 0') },
    footL: { y: osc(9, 2.4), x: osc(9, 1.4, 1) }, footR: { y: osc(9, -2.4), x: osc(9, 1.4, 2) }, earL: { r: osc(6, 9) }, earR: { r: osc(6, -9) }, head: { r: osc(4.5, 5), y: osc(9, 0.8) }, tail: { b: osc(4, 42) } } },
  // Sweep: up goes the brush, and down comes the soot
  2: { ms: 1500, pop: 1.37, hit: 0.42, smear: ['brush'], parts: {
    brush: { y: k('.26 7, .42 -13!, .5 -8, .6 -13, .7 -8, .9 0'), r: add(k('.26 5, .42 -5!, .72 -3'), osc(4, 3)) }, arm: { y: k('.26 5, .42 -9!, .5 -5, .6 -9, .7 -5, .9 0') }, grin: { on: [[0.4, 0.88]] },
    head: { r: k('.26 6, .42 -8!, .62 -5, .74 -8'), y: k('.26 1.4, .42 -2!') }, cap: { y: k('.4 0, .48 -6^, .6 0!, .66 -1, .72 0'), r: k('.48 -12, .6 0') }, body: { sy: k('.26 -.06, .42 .06!, .7 .03') } } },
  // Stoker: one more shovel for the furnace
  3: { ms: 1500, pop: 1.38, hit: 0.48, smear: ['shovel', 'coal'], parts: {
    shovel: { r: k('.3 26, .36 28, .48 -72!, .7 -64, .9 0'), x: k('.3 3, .48 -4!, .72 -3'), y: k('.3 2, .48 -3!, .72 -1') }, coal: { off: [[0.485, 0.93]] }, shout: { on: [[0.4, 0.82]] },
    head: { r: k('.3 8, .48 -9!, .72 -6') }, cap: { y: k('.44 0, .52 -3^, .62 0') }, body: { r: k('.3 5, .48 -7!, .72 -4') }, all: { x: k('.3 3, .48 -3!, .72 -2') } } },
  // Marksman: takes aim, holds her breath, and the rifle kicks
  4: { ms: 1500, pop: 1.38, hit: 0.46, parts: {
    rifle: { r: k('.2 7, .32 -3, .455 -3, .5 -19^, .62 -7, .8 0'), x: k('.32 .6, .455 .6, .49 -6^, .62 -2, .8 0'), y: k('.32 -1, .455 -1, .5 -2') }, flash: { on: [[0.458, 0.54]], s: k('.45 -.5, .47 .7!, .54 .2') }, squint: { on: [[0.2, 0.46]] },
    head: { r: k('.32 5, .455 5, .5 -9^, .7 0') }, hat: { y: k('.455 0, .52 -4^, .64 0'), r: k('.455 0, .52 -14^, .66 0') }, braid: { b: add(osc(2, 12), k('.46 0, .54 48^, .74 0')) }, all: { x: k('.4 1, .455 1, .5 -4.5^, .74 0'), r: k('.455 1.4, .5 -7^, .74 0') } } },
  // Watchmaker: opens the great watch; the hands race, stop dead, and everything stands still
  5: { ms: 1700, pop: 1.36, hit: 0.5, parts: {
    watch: { off: [[0.2, 0.9]] }, face: { on: [[0.2, 0.9]], s: k('.2 -.12, .3 .25^, .48 .3, .52 .62^, .78 .55, .9 -.1'), y: k('.2 0, .34 -5, .5 -7, .78 -7, .9 0'), x: k('.34 2, .5 4, .78 4, .9 0') }, big: { on: [[0.2, 0.9]], r: (t) => 1440 * Math.min(1, Math.max(0, (t - 0.22) / 0.28)) ** 2 }, small: { on: [[0.2, 0.9]], r: (t) => 330 * Math.min(1, Math.max(0, (t - 0.22) / 0.28)) ** 2 },
    loupe: { off: [[0.34, 0.88]] }, wide: { on: [[0.34, 0.88]], s: k('.34 -.4, .5 .35^, .78 .25, .88 -.4') }, head: { r: k('.26 6, .5 -5!, .78 -5'), y: k('.26 1, .5 -2!, .78 -2') }, hand: { y: k('.3 -4, .5 -5, .78 -5'), x: k('.3 2, .78 2') }, tool: { r: osc(4, 9), y: k('.5 -3, .78 -3') } } },
  // Chemist: a drop of this into that, and bang
  6: { ms: 1600, pop: 1.37, hit: 0.46, parts: {
    tube: { x: k('.2 -6, .3 -17, .42 -17, .5 4!, .76 3'), y: k('.2 -7, .3 -13, .42 -13, .5 -2!'), r: k('.2 -20, .3 -104, .42 -110, .5 12!, .76 6') }, flask: { r: osc(5, 7), y: k('.42 1, .48 -3!, .76 -2'), s: k('.42 0, .48 .2!, .76 .1') }, brew: { on: [[0.44, 0.88]], s: add(k('.44 -.9, .54 .3^, .72 .15, .88 -.8'), osc(7, 0.05)), y: k('.5 -3, .8 -7') },
    hair: { off: [[0.46, 0.92]] }, burst: { on: [[0.46, 0.92]], s: k('.46 -.35, .54 .14^, .8 .06, .92 -.3') }, laugh: { on: [[0.44, 0.9]] }, head: { r: k('.3 -8, .42 -9, .5 7!, .7 3'), y: add(k('.42 1.6, .48 -3!, .6 0'), shake(0.8, 0.5, 0.86)) }, body: { sy: k('.42 -.03, .48 .06!, .6 0') } } },
  // Cyclist: pedals like mad, pulls the wheel up, tips his hat
  7: { ms: 1700, pop: 1.38, hit: 0.52, smear: ['scarf'], parts: {
    all: { x: k('.12 0, .3 -9, .52 9!, .74 7, .9 0'), y: k('.3 0, .46 1, .54 -4!, .68 0') }, frame: { r: k('.4 0, .54 -21!, .62 -17, .74 0!, .78 3, .84 0') }, wheel: { r: (t) => 900 * ease(t) }, little: { r: (t) => 2300 * ease(t) },
    legF: { y: osc(7, 1.6), r: osc(7, 7) }, legB: { y: osc(7, -1.6), r: osc(7, -7) }, rider: { r: k('.3 9, .5 4, .6 11, .76 0') }, armF: { r: k('.52 0, .6 -78^, .74 -74, .88 0') }, hat: { y: k('.52 0, .62 -9^, .74 -9, .86 0'), r: k('.52 0, .62 18^, .74 10, .86 0'), x: k('.62 3, .74 3, .86 0') }, head: { r: k('.3 7, .56 -9, .74 -6') }, scarf: { b: osc(4, 30), sx: k('.3 .2, .52 .5, .8 .1') } } },
  // Diver: the lamp goes on in the helmet, the harpoon shoots out
  8: { ms: 1600, pop: 1.38, hit: 0.5, smear: ['harpoon'], parts: {
    arm: { y: k('.34 5, .42 5, .5 -8!, .72 -6, .92 0'), x: k('.34 3, .5 -3!, .72 -2') }, harpoon: { y: k('.34 5, .42 5, .5 -9!, .72 -6, .92 0'), r: k('.34 9, .42 9, .5 -15!, .72 -13, .92 0') }, shine: { on: [[0.24, 0.27], [0.31, 0.88]], s: osc(5, 0.05) },
    helm: { r: k('.24 -6, .42 5, .5 -8!, .74 -5'), y: k('.42 1.6, .5 -1.6!') }, hose: { b: osc(2.5, 26) }, body: { sx: osc(2, 0.03) }, all: { y: add(k('.2 -1, .42 2, .52 -4, .8 -2'), osc(1.5, 1)), r: osc(1, 2) } } },
  // Boiler: the needles climb, everything rattles, and it lets go
  9: { ms: 1700, pop: 1.40, hit: 0.54, smear: ['arm', 'fist'], parts: {
    needleL: { r: add(k('.12 0, .46 232, .54 250, .62 60, .8 0'), shake(16, 0.3, 0.56)) }, needleR: { r: add(k('.16 0, .48 226, .54 250, .62 60, .8 0'), shake(16, 0.3, 0.56)) }, roar: { on: [[0.44, 0.86]] },
    head: { s: k('.12 0, .48 .12, .54 .02!, .7 .02'), x: shake(1, 0.24, 0.52), r: k('.4 7, .54 -8!, .74 -5') }, pipeL: { y: chug(0.12, 0.52, 7, 1.5), sy: k('.44 .2, .54 .5!, .7 .1') }, pipeR: { y: chug(0.12, 0.52, 7, 1.5, 2), sy: k('.44 .2, .54 .5!, .7 .1') },
    arm: { y: k('.38 -17, .47 -19, .54 3!, .74 3, .92 0'), x: k('.38 3, .54 -5!, .74 -4') }, fist: { y: k('.38 -9, .47 -10, .54 2!, .74 1, .92 0'), s: k('.47 .1, .54 .6!, .74 .4, .92 0'), r: k('.38 16, .54 -14!') }, armL: { y: k('.4 -4, .54 3!'), r: k('.4 -10, .54 8!') }, all: { sy: k('.47 .05, .54 -.1!, .62 .03, .7 0') } } },
  // Surgeon: the arm unfolds joint by joint, and snaps
  10: { ms: 1700, pop: 1.38, hit: 0.54, smear: ['fore', 'needle', 'clawA', 'clawB'], parts: {
    upper: { r: k('.14 0, .28 -38, .44 -34, .54 -62!, .74 -56, .92 0'), y: k('.28 -2, .74 -2') }, fore: { r: k('.2 0, .36 30, .46 34, .54 -48!, .74 -44, .92 0'), s: k('.36 .1, .54 .3!, .74 .2') }, clawA: { r: k('.36 -34, .5 -40, .55 16!, .62 -20, .68 14!, .78 0') }, clawB: { r: k('.36 34, .5 40, .55 -16!, .62 20, .68 -14!, .78 0') }, needle: { y: k('.4 2.4, .52 2.4, .56 -2!, .76 0') },
    glare: { on: [[0.3, 0.9]], s: osc(6, 0.1) }, head: { r: k('.24 9, .44 12, .54 -6!, .74 -4'), y: k('.44 -1.6, .74 -1') }, hat: { y: k('.5 0, .57 -2^, .66 0') }, tank: { y: osc(8, 0.4) }, cape: { b: osc(2, 8), sx: k('.4 .2, .54 .35!, .76 .25') }, all: { x: k('.44 2, .54 -3!, .74 -2'), y: k('.44 -2, .74 -1') } } },
  // Baroness: up goes the parasol, and it is a machine
  11: { ms: 1700, pop: 1.35, hit: 0.36, parts: {
    closed: { off: [[0.3, 0.9]], r: k('.18 -14, .3 -4') }, open: { on: [[0.3, 0.9]], sx: add(k('.3 -.85, .4 .1^, .8 .04, .9 -.8'), (t) => (t > 0.42 && t < 0.82 ? -0.16 * Math.abs(Math.sin(t * 34)) : 0)), sy: k('.3 -.4, .4 .12^, .8 .06, .9 -.4'), r: osc(3, 7) }, arm: { y: k('.18 3, .36 -5!, .8 -4, .92 0'), r: k('.18 -8, .36 5^, .8 3') },
    look: { on: [[0.42, 0.94]] }, head: { r: k('.2 7, .42 -9, .8 -7'), y: k('.42 -1.4, .8 -1') }, hat: { y: k('.34 0, .42 -3^, .54 0'), r: k('.42 7^, .6 0') } } },
  // Tycoon: the cane comes down, the lens pops out, all change please
  12: { ms: 1600, pop: 1.37, hit: 0.5, smear: ['cane'], parts: {
    arm: { y: k('.34 -15, .42 -16, .5 2!, .74 1, .92 0'), x: k('.34 -2, .5 -3!, .74 -2'), r: k('.34 -7, .5 3!') }, cane: { r: k('.34 -9, .5 4!') }, roar: { on: [[0.4, 0.86]] }, eye: { y: add(toss(0.5, 0.76, 15), k('.76 0, .8 1, .84 0')), x: k('.5 0, .63 5, .76 0'), r: (t) => (t > 0.5 && t < 0.76 ? ((t - 0.5) / 0.26) * 720 : 0) },
    cigar: { r: add(osc(4, 6), k('.42 8, .5 -16!, .74 -10')) }, hat: { y: k('.48 0, .56 -8^, .7 0!, .74 -1.4, .78 0'), r: k('.56 6, .7 0') }, head: { r: k('.34 7, .5 -6!, .74 -4'), y: add(k('.34 -1, .5 2!'), shake(0.6, 0.5, 0.82)) }, coat: { sx: k('.4 .2, .5 .35!, .76 .2') }, body: { sy: k('.42 .05, .5 -.07!, .6 0') } } },
  // Locomotive: the pistons start, faster and faster, the lamp comes on, and the jaws open
  13: { ms: 1900, pop: 1.40, hit: 0.5, parts: {
    face: { s: k('.42 -.05, .5 .34!, .76 .28, .92 0'), y: add(chug(0.08, 0.5, 7, 0.9), k('.42 1.6, .5 2!, .76 1.6')), r: add(chug(0.1, 0.5, 5, 2), k('.5 -3!, .76 2')) }, jaw: { y: k('.44 0, .5 9!, .58 6, .64 9, .76 8, .86 0!'), sx: k('.5 .08!, .76 .06') }, burn: { on: [[0.45, 0.88]], y: k('.5 2!, .76 2') }, funnel: { sy: add(chug(0.08, 0.5, 7, 0.16), k('.5 .3!, .7 .1')) },
    lamp: { off: [[0.34, 0.9]] }, beam: { on: [[0.3, 0.32], [0.34, 0.9]], s: osc(8, 0.08) }, buffL: { y: chug(0.08, 0.9, 13, 3.4), x: k('.5 -3!, .76 -2') }, buffR: { y: chug(0.08, 0.9, 13, 3.4, Math.PI), x: k('.5 3!, .76 2') }, cab: { x: shake(0.9, 0.3, 0.86) }, all: { x: add(shake(1.1, 0.48, 0.84), chug(0.1, 0.48, 7, 0.5)), y: k('.42 2, .5 -1!, .76 -1') } } },
  // Inventor: four arms unfold, the sphere wakes up, and it works
  wizard: { ms: 2000, pop: 1.46, hit: 0.46, parts: {
    ...pair('armA', 'armB', { r: add(k('.12 46, .24 52, .42 -34^, .78 -28, .94 0'), osc(5, 5)), s: k('.24 -.1, .46 .3^, .78 .22, .94 0') }), ...pair('armC', 'armD', { r: add(k('.16 30, .28 36, .44 -20^, .78 -16, .94 0'), osc(6, 6, 1)), s: k('.28 -.1, .48 .32^, .78 .24, .94 0') }),
    orb: { y: k('.2 2, .44 1, .78 0, .94 0'), s: k('.2 -.1, .46 .5^, .6 .3, .78 .4, .94 0') }, blaze: { on: [[0.42, 0.92]], r: (t) => 260 * t, s: osc(9, 0.12) }, ...pair('handL', 'handR', { y: k('.2 2, .44 -1, .78 -2, .94 0'), x: k('.44 -5^, .78 -4') }), specs: { off: [[0.32, 0.92]] }, lit: { on: [[0.32, 0.92]], s: k('.32 -.2, .46 .16^, .78 .1') },
    hair: { s: k('.42 0, .5 .16^, .78 .1'), y: k('.5 -1') }, head: { r: osc(1.5, 6), y: k('.24 1.4, .46 -1.6^, .78 -1') }, coat: { sx: k('.44 .4^, .78 .3'), b: osc(3, 8) }, all: { y: add(k('.2 2.4, .5 -8, .78 -7, .95 0'), osc(4, 0.5)) } } },
  // Automaton: ping. A screw is loose, then all of them
  jester: { ms: 1900, pop: 1.42, hit: 0.42, parts: {
    head: { y: add(k('.18 1.6, .34 4, .42 -20!, .52 -8, .6 -16, .68 -10, .76 -12, .9 0!'), osc(9, 0.7)), r: add(k('.18 -9, .34 12, .42 -16!, .54 20, .66 -16, .78 9, .9 0'), osc(3, 5)), x: k('.42 -2, .54 5, .66 -5, .78 2, .9 0') }, spring: { sy: k('.34 -.2, .42 2.1!, .52 .9, .6 1.7, .68 1.1, .76 1.3, .9 0!'), x: k('.54 2, .66 -2, .78 1, .9 0') },
    eye: { b: osc(8, 40), s: k('.38 0, .46 .5^, .8 .3') }, jaw: { on: [[0.36, 0.52], [0.58, 0.68], [0.73, 0.88]] }, ...pair('armL', 'armR', { r: add(k('.34 14, .44 -34^, .8 -24'), osc(7, 22)) }), hat: { y: k('.4 0, .48 -7^, .6 -1, .66 -4, .74 0'), r: k('.48 -22, .6 14, .72 0') }, ...pair('nutL', 'nutR', { r: (t) => -720 * t, y: osc(5, 2) }), ruff: { s: osc(6, 0.06) }, box: { sx: k('.34 .05, .42 -.05!, .52 0'), sy: k('.34 -.1, .42 .1!, .52 0') }, all: { x: shake(0.7, 0.14, 0.36), r: osc(1.5, 4) } } },
};
