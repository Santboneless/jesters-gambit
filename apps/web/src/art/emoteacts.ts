// The emotes (C01), acted by the characters of the cards: the Jester laughs, the Cyclops falls in love, the Lich's jaw
// drops, the Sorcerer ponders, the Goblin loses his coin, the King rages, the Peasant drinks to you and the Queen nods;
// eight more are in emoteacts2.ts. They are the puppets of the played cards (LivingCard.tsx), with acts of their own
// that last as long as a bubble. Always the old kingdom's cast, so everybody at the table sees the same.
import type { Emote } from '@wizard/shared-types';
import { FIG } from './cards.ts';
import { limbs } from './cardart.ts';
import type { Limb } from './cardart.ts';
import type { Grid } from './data.ts';
import { MORE_ACTS } from './emoteacts2.ts';
import { ALWAYS, FINE, FLOOR, INK, MS, VIEW, beats, spray, stamp } from './emotekit.ts';
import type { Act, G } from './emotekit.ts';
import { puppet } from './LivingCard.tsx';
import { FOOT, pose } from './moves.ts';
import { add, ease, k, pair } from './movekit.ts';
import type { Span } from './movekit.ts';

// ---- Haha: the Jester ----------------------------------------------------------------------------------
const HA: readonly Span[] = [[0.1, 0.36], [0.4, 0.62], [0.66, 0.93]];
const jester: Act = {
  card: { id: 'emote-jester', kind: 'jester' }, still: 0.24, face: [1, -11],
  move: { ms: MS, pop: 1, hit: 0.1, parts: {
    laugh: { on: HA },
    head: { r: add(beats(4, 10, 0.08, 0.95), k('.05 5, .12 -5^, .9 -4')), y: add(beats(15, 1.1, 0.1, 0.94), k('.05 1.6, .12 -1^, .36 -1, .38 1, .42 -1, .62 -1, .64 1, .68 -1')) },
    hornL: { b: beats(7, 34, 0.08, 0.97) }, hornR: { b: beats(7, 34, 0.08, 0.97, 0.8) }, hornM: { b: beats(7, 26, 0.08, 0.97, 1.6) },
    ruff: { s: beats(15, 0.04, 0.1, 0.94) }, handL: { y: beats(9, 3, 0.1, 0.94), r: beats(4, 12, 0.1, 0.94) }, handR: { y: beats(9, -3, 0.1, 0.94), r: beats(4, 12, 0.1, 0.94) },
    ball1: { y: beats(9, 3, 0.1, 0.94, 0.5) }, ball2: { off: ALWAYS }, ball3: { y: beats(9, -3, 0.1, 0.94, 0.5) },
    all: { sy: add(k('.05 -.05, .12 .03^, .2 0'), beats(15, 0.02, 0.1, 0.94)) },
  } },
  front: (g, t) => spray(g, t, 0.18, 0.86, [[6, 17], [42, 17]]),
};

// ---- Grrr: the King ------------------------------------------------------------------------------------
/** When his fist lands. */
const SLAMS = [0.4, 0.56, 0.72] as const;
const slam = (t: number, a: number) => SLAMS.reduce((sum, s) => sum + (t >= s && t < s + 0.1 ? a * (1 - (t - s) / 0.1) * Math.cos((t - s) * 130) : 0), 0);
const anger = (t: number) => ease((t - 0.08) / 0.2) * (1 - 0.6 * ease((t - 0.9) / 0.1));
/** The part's skin only, in red. */
const flushed = new Map<string, HTMLCanvasElement>();
function flush(p: Limb): HTMLCanvasElement {
  let c = flushed.get(p.n);
  if (c) return c;
  flushed.set(p.n, (c = document.createElement('canvas')));
  c.width = p.w;
  c.height = p.h;
  const img = new ImageData(new Uint8ClampedArray(p.data.data), p.w, p.h);
  for (let i = 0; i < img.data.length; i += 4) {
    const [r, gr, b] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
    // Skin: warm, and not as red as his robe.
    if (r > 170 && r - b > 30 && gr > r * 0.5) {
      img.data[i + 1] = gr * 0.42;
      img.data[i + 2] = b * 0.36;
      img.data[i] = r * 0.94;
    } else img.data[i + 3] = 0;
  }
  c.getContext('2d')!.putImageData(img, 0, 0);
  return c;
}
const PUFFS: Grid[] = [
  ['.KK.', 'KIIK', 'KINK', '.KK.'],
  ['..KKK..', '.KIIIK.', 'KIIIINK', 'KIIINNK', '.KNNNK.', '..KKK..'],
  ['..KKK.K.', '.KIIIKIK', 'KIIIIINK', 'KIIIINNK', '.KINNNK.', 'KIKNNK..', '.K.KK...'],
  ['..n..n..', '.nIn....', '......n.', 'n..n.nIn', '....n.n.'],
];
const king: Act = {
  card: { id: 'emote-king', kind: 'number', suit: 'hearts', rank: 12 }, still: 0.62, face: [1, -10],
  move: { ms: MS, pop: 1, hit: 0.4, parts: {
    throne: { off: ALWAYS },
    shout: { on: [[0.24, 0.5], [0.53, 0.66], [0.69, 0.93]] },
    head: { r: add(k('.1 0, .2 5, .26 -6!, .5 -4, .9 -3'), beats(3, 5, 0.3, 0.9)), y: add(k('.1 0, .2 2, .26 -2!, .9 -1'), beats(26, 0.5, 0.12, 0.92), (t) => slam(t, 1.6)) },
    beard: { b: beats(6, 13, 0.24, 0.94) }, cape: { sx: k('.24 .2^, .9 .15'), b: beats(3, 8, 0.2, 0.95) },
    crown: { y: (t) => SLAMS.reduce((y, s) => y - (t > s && t < s + 0.11 ? 4.4 * Math.sin(((t - s) / 0.11) * Math.PI) : 0), 0), r: (t) => slam(t, 5) },
    armR: { off: [[0.3, 0.92]] },
    point: { on: [[0.3, 0.92]], s: k('.3 -.5, .35 -.2, .4 .15!, .5 -.15, .56 .15!, .66 -.15, .72 .2!, .85 0, .92 -.5'), x: k('.3 5, .36 4, .4 0!, .5 3, .56 0!, .66 3, .72 0!, .85 1, .92 5'), y: k('.3 5, .36 -4, .4 5!, .5 -4, .56 5!, .66 -5, .72 5!, .85 4, .92 5') },
    armL: { r: k('.3 8, .9 8') }, all: { y: (t) => slam(t, 1.4), x: beats(24, 0.45, 0.24, 0.9) },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head' && p.n !== 'point') return;
    g.globalAlpha = anger(t);
    g.drawImage(flush(p), p.x0 - FIG.o, p.y0 - FIG.o);
    g.globalAlpha = 1;
  },
  front: (g, t) => {
    // Steam out of both ears.
    for (let born = 0.24; born < 0.88 && born < t; born += 0.075) {
      const s = (t - born) / 0.2;
      if (s > 1) continue;
      const puff = PUFFS[Math.min(3, Math.floor(s * 4))]!;
      const w = puff[0]!.length;
      stamp(g, puff, 6 - s * 11 - w / 2, 14 - s * 15);
      stamp(g, puff.map((r) => [...r].reverse().join('')), 42 + s * 11 - w / 2, 14 - s * 15);
    }
  },
};

// ---- Oh no: the Goblin ---------------------------------------------------------------------------------
/** His face in tears, over his own head: brows, closed eyes, and a mouth that turns down. From art pixel (10, WAIL_TOP). */
const WAIL_TOP = 4;
const WAIL: Grid = [
  '...................ggggg....',
  '.................t..ggggg...',
  '.......ttt...........tgggg..',
  '.....ttttt.......gg.ttt.ggg.',
  '..i.............ggg..ttt..g.',
  '.i....iii.......gg......ttt.',
  '.i..iiii.........gggggg.....',
  '..................ggggg.....',
  '.................ggKKggg..K.',
  '..KKiiii..........ggKKg..KK.',
  '...KKii...........gggKKKKK..',
  '....KK......................',
  '............................',
  '.......................ggq..',
  '.......................qq...',
  '.....................qqqqq..',
  '....................qqqqqq..',
  '...................qqqqqqq..',
  '.....ii...........gqqqqqqq..',
  '.....iii.........ggqqqqqq...',
  '.....iiii........ggqqqqqq...',
  '......iiigg.....gggqqqqqq...',
  '......iiiKKKKKKKKKKqqqqqq...',
  '......iiK..........Kqqqq....',
  '......K..WWW....WWW..Kqq....',
  '.....KM...............K.....',
  '.....MM.M..MMMMMM.....MK....',
  '....KMMM.M..UUU..U...MMK....',
  '....KMMMM......l.UU.MMM.....',
  '.....KMMMUUUUUUUUUUMMMK.....',
  '.....K.K.KKKKKKKKKK.KK......',
];
const CRY = 0.36;
const wailing: readonly Span[] = [[CRY, 2]];
/** The coin goes up, misses his hand and is gone. */
const fall = (t: number) => {
  const s = Math.max(0, (t - 0.05) / 0.17);
  return -52 * s + 52 * s * s;
};
const goblin: Act = {
  card: { id: 'emote-goblin', kind: 'number', suit: 'clubs', rank: 2 }, still: 0.7, face: [1, -4],
  move: { ms: MS, pop: 1, hit: CRY, parts: {
    coin: { y: fall, x: (t) => 14 * Math.max(0, t - 0.05), sx: (t) => (t > 0.05 ? Math.cos((t - 0.05) * 60) - 1 : 0), off: [[0.31, 2]] },
    toss: { y: k('.03 2, .06 -3!, .12 0, .2 -3, .24 -3, .28 0, .36 0, .44 3, 1 3'), x: k('.12 0, .2 -2, .28 0') },
    laugh: { on: wailing },
    head: { r: add(k('.04 0, .13 -8, .25 9, .33 9, .38 -7^, .9 -6, 1 -5'), beats(5, 4, CRY, 1.1)), y: add(k('.13 -1, .25 1, .33 2, .38 -2^, .9 -1, 1 -1'), beats(16, 0.7, CRY, 1.1)) },
    earL: { r: k('.13 8, .25 0, .33 -10, .42 -46, 1 -44'), b: beats(9, 9, CRY, 1.1) }, earR: { r: k('.13 -8, .25 0, .33 10, .42 46, 1 44'), b: beats(9, -9, CRY, 1.1) },
    sack: { s: beats(16, 0.02, CRY, 1.1) }, all: { sy: beats(16, 0.014, CRY, 1.1) },
  } },
  on: (g, p, t) => {
    if (p.n !== 'laugh' || t < CRY) return;
    stamp(g, WAIL, 10, WAIL_TOP);
    // Two streams, their gleam running down.
    const run = Math.min(1, (t - CRY) / 0.12);
    for (const [x, y, end] of [[13, 17, 37], [32, 16, 36]] as const) {
      const long = Math.max(1, Math.round((end - y) * run));
      stamp(g, Array.from({ length: long }, (_, q) => ((q + 600 - Math.floor(t * 60)) % 6 < 2 ? 'KVVAvK' : 'KAVAvK')), x - 1, y);
    }
  },
  front: (g, t) => {
    if (t < CRY) return;
    spray(g, t, CRY + 0.04, 0.97, [[14, 14], [35, 13]], 0.05);
    // The bubble slowly fills up.
    const level = 13 * ease((t - CRY - 0.08) / 0.56);
    if (level < 0.5) return;
    for (let x = VIEW.x; x < VIEW.x + VIEW.w; x++) {
      const top = Math.round(FLOOR - level + 1.2 * Math.sin(x * 0.32 + t * 38));
      g.fillStyle = INK.V!;
      g.fillRect(x, top, 1, 1);
      g.fillStyle = INK.A!;
      g.fillRect(x, top + 1, 1, FLOOR - top);
      g.fillStyle = INK.v!;
      g.fillRect(x, top + 5 + ((x + Math.floor(t * 30)) % 9 < 4 ? 0 : 1), 1, FLOOR - top);
    }
  },
};

// ---- Love it: the Cyclops ------------------------------------------------------------------------------
const HEARTS: Grid[] = [
  ['.KKK...KKK.', 'KUUUK.KUUUK', 'KUWUUKUUUUK', 'KUUUUUUUURK', 'KUUUUUUUURK', '.KUUUUUURK.', '..KUUUURK..', '...KUURK...', '....KRK....', '.....K.....'],
  [
    '...KKKK.....KKKK...', '..KUUUUK...KUUUUK..', '.KUllUUUK.KUUUUUUK.', 'KUlWWUUUUKUUUUUUUUK', 'KUlWUUUUUUUUUUUUURK', 'KUlUUUUUUUUUUUUUURK', 'KUUUUUUUUUUUUUUUURK',
    '.KUUUUUUUUUUUUUURK.', '..KUUUUUUUUUUUURK..', '...KUUUUUUUUUURK...', '....KUUUUUUUURK....', '.....KUUUUUURK.....', '......KUUUURK......', '.......KUURK.......', '........KRK........', '.........K.........',
  ],
  [
    '....KKKKK.....KKKKK....', '..KKUUUUUK...KUUUUUKK..', '.KUUUUUUUUK.KUUUUUUUUK.', '.KUUllUUUUUKUUUUUUUUUK.', 'KUUllWWUUUUUUUUUUUUUURK', 'KUUlWWUUUUUUUUUUUUUUURK', 'KUUlWUUUUUUUUUUUUUUUURK', 'KUUUUUUUUUUUUUUUUUUUURK',
    '.KUUUUUUUUUUUUUUUUUUUK.', '.KUUUUUUUUUUUUUUUUUURK.', '..KUUUUUUUUUUUUUUUURK..', '...KUUUUUUUUUUUUUURK...', '....KUUUUUUUUUUUURK....', '.....KUUUUUUUUUURK.....', '......KUUUUUUUURK......', '.......KUUUUUURK.......', '........KUUUURK........', '.........KUURK.........', '..........KRK..........', '...........K...........',
  ],
];
const SMITTEN = 0.24;
/** Twice quickly, then a pause: a heart beating. */
const beat = (t: number) => ((t - SMITTEN) * 12) % 1 < 0.22 || (((t - SMITTEN) * 12) % 1 > 0.38 && ((t - SMITTEN) * 12) % 1 < 0.6);
const cyclops: Act = {
  card: { id: 'emote-cyclops', kind: 'number', suit: 'diamonds', rank: 24 }, still: 0.66, face: [1, -10],
  move: { ms: MS, pop: 1, hit: SMITTEN, parts: {
    iris: { x: k('.03 0, .06 -3.4, .1 -3.4, .13 3.4, .16 3.4, .18 0^'), off: [[SMITTEN - 0.02, 2]] }, blink: { on: [[SMITTEN - 0.04, SMITTEN]] },
    lid: { y: k('.18 0, .24 1.4, .28 -2.4^, .95 -2') }, grin: { on: [[SMITTEN + 0.04, 2]] },
    head: { r: add(k('.18 0, .24 4, .28 -5^, .4 0'), beats(4, 8, 0.32, 1.1)), y: add(k('.22 1, .27 -3^, .4 -1, .98 -1'), beats(8, 0.8, 0.32, 1.1)) },
    hand: { y: beats(4, 1.5, 0.3, 1.1) }, all: { y: k('.22 .6, .27 -1^, .36 0') },
  } },
  on: (g, p, t) => {
    if (p.n !== 'white' || t < SMITTEN) return;
    const heart = HEARTS[beat(t) ? 2 : 1]!;
    stamp(g, heart, 24.5 - heart[0]!.length / 2, 13 - heart.length / 2);
  },
  front: (g, t) => {
    // Small hearts rise on both sides.
    for (let i = 0; i < 9; i++) {
      const s = (t - SMITTEN - 0.05 - i * 0.075) / 0.3;
      if (s < 0 || s > 1) continue;
      stamp(g, HEARTS[0]!, (i % 2 ? 43 : -5) + 2.5 * Math.sin(s * 9 + i), FLOOR - 8 - s * 58 + (i % 3) * 4);
    }
  },
};

// ---- Wow: the Lich drops his gem, hands to his cheeks --------------------------------------------------
const GASP = 0.18;
const RAYS: Grid[] = [['KKKK....', 'KHHYKKK.', '.KKKHHYK', '....KKKK'], ['...KK', '..KYK', '.KHHK', 'KHHK.', 'KYK..', '.K...']];
const lich: Act = {
  card: { id: 'emote-lich', kind: 'number', suit: 'spades', rank: 21 }, still: 0.4, face: [1, -11],
  move: { ms: MS, pop: 1, hit: GASP, parts: {
    // The jaw falls, springs, hangs; at the end it snaps shut.
    jaw: { y: k('.1 0, .16 -.6, .24 10!, .3 5.4, .35 9.4, .4 7, .45 8, .82 8, .87 -.8!, .9 0'), r: add(k('.24 6, .32 -6, .4 3, .5 0'), beats(3, 4, 0.46, 0.84)) },
    glare: { on: [[GASP, 0.88]], s: add(k('.18 -.4, .23 .5^, .8 .35, .88 0'), beats(10, 0.12, 0.24, 0.86)) },
    crown: { y: k('.17 0, .27 -4.4^, .8 -3.6, .88 0!'), r: add(k('.27 -10, .36 8, .45 0'), beats(3, 5, 0.42, 0.84)) },
    head: { y: k('.12 1.2, .22 -2^, .8 -1.6, .87 .6!, .92 0'), r: beats(20, 1.1, 0.2, 0.84) },
    ...pair('armL', 'armR', { r: k('.14 0, .25 -62^, .8 -60, .9 0'), y: k('.14 0, .25 -5^, .8 -5, .9 0'), x: k('.14 0, .25 -1, .8 -1, .9 0') }),
    cape: { sx: k('.16 0, .26 .2^, .8 .14, .9 0') }, gem: { y: k('.17 0, .27 26!, .84 26, .92 0^'), r: k('.17 0, .27 40, .84 40, .9 0') }, all: { y: k('.12 .8, .2 -1^, .32 0') },
  } },
  on: (g, p, t) => {
    // The dark of the open mouth, between the skull and the fallen jaw.
    if (p.n !== 'cape' || t < GASP || t > 0.87) return;
    g.fillStyle = INK.K!;
    g.fillRect(14, 20, 20, 22);
  },
  front: (g, t) => {
    if (t < GASP + 0.02 || t > 0.8 || Math.floor(t * 30) % 4 === 3) return;
    RAYS.forEach((ray, i) => {
      const y = i ? -12 : -2;
      stamp(g, ray, i ? 43 : 45, y);
      stamp(g, ray.map((r) => [...r].reverse().join('')), (i ? 5 : 3) - ray[0]!.length, y);
    });
  },
};

// ---- Hmm: the Sorcerer -----------------------------------------------------------------------------------
const ASK: Grid = ['..KKKKK..', '.KHHHHHK.', 'KHHKKKHHK', 'KHYK.KYHK', '.KK.KYYHK', '...KYYYK.', '...KYYK..', '...KKKK..', '...KYYK..', '...KyyK..', '....KK...'];
const wizard: Act = {
  card: { id: 'emote-wizard', kind: 'wizard' }, still: 0.62, face: [1, -6],
  move: { ms: MS, pop: 1, hit: 0.5, parts: {
    orb: { y: add(k('.04 0, .16 -4.5, .92 -4.5, 1 -4'), beats(3, 0.8, 0.16, 1.1)), s: beats(6, 0.05, 0.1, 1.1), r: (t) => 200 * t },
    head: { r: add(k('.06 0, .18 7, .36 7, .46 -7, .66 -7, .76 6, 1 6'), beats(8, 0.8, 0.1, 1.1)), y: k('.06 0, .18 1.4, .36 1.4, .41 0, .46 1.4, .66 1.4, .71 0, .76 1.4, 1 1.4') },
    tip: { b: beats(3, 24, 0.02, 1.1) }, beard: { b: beats(4, 13, 0.06, 1.1) }, hat: { y: k('.36 0, .41 -1.6, .46 0, .66 0, .71 -1.6, .76 0') },
    armL: { y: add(k('.04 0, .16 -1.6, 1 -1.6'), beats(9, 0.7, 0.16, 1.1)) }, armR: { y: add(k('.04 0, .16 -1.6, 1 -1.6'), beats(9, -0.7, 0.16, 1.1)) },
  } },
  front: (g, t) => {
    // Question marks come up beside his hat, one after the other.
    ([[0.18, -6, 4], [0.46, 45, -4], [0.76, -5, -10]] as const).forEach(([from, x, y], i) => {
      if (t < from) return;
      const s = Math.min(1, (t - from) / 0.05);
      stamp(g, ASK, x, y + 8 * (1 - s) ** 2 - (s === 1 ? 0 : 2) + Math.sin(t * 40 + i * 2));
    });
  },
};

// ---- Cheers: the Peasant -------------------------------------------------------------------------------
const MUG: Grid = [
  '..KKKKKKKKK......', '.KWWWWWWWWWK.....', 'KWWwWWWWwWWWK....', 'KWWWWWwWWWWWKKK..', '.KOWWOWWWOWKmmmK.', '.KOWOOOWOOOKKKmmK', '.KOHOOOOHOOK..KmK', '.KOHOOOOHOOK..KmK',
  '.KOHOOOOHOOK..KmK', '.KOHOOOOHOOK..KmK', '.KOHOOOOHOOKKKmmK', '.KOHOOOOHOOKmmmK.', '.KOOOOOOOOOKKKK..', '.KyyyyyyyyyK.....', '.KbbbbbbbbbK.....', '..KKKKKKKKK......',
];
const BEER: Grid = ['.KK.', 'KHOK', 'KOOK', '.KK.'];
/** When the two mugs meet. */
const CLINKS = [0.2, 0.44, 0.68] as const;
/** His raised fist with a mug; the other one is its mirror image. */
const TOAST = {
  x: k('.1 -1, .2 5.4!, .24 4.6, .34 -1, .44 5.4!, .48 4.6, .58 -1, .68 5.4!, .72 4.6, .82 -.6, 1 -.6'),
  y: k('0 32, .1 20, .2 25!, .24 24, .34 17^, .44 25!, .48 24, .58 17^, .68 25!, .72 24, .82 15^, 1 16'),
  r: k('.1 -5, .2 6!, .24 4, .34 -7, .44 6!, .48 4, .58 -7, .68 6!, .72 4, .82 -7, 1 -6'),
};
const peasant: Act = {
  card: { id: 'emote-peasant', kind: 'number', suit: 'clubs', rank: 3 }, still: 0.36, face: [1, -12],
  move: { ms: MS, pop: 1, hit: CLINKS[0], parts: {
    fork: { off: ALWAYS }, arm: { off: ALWAYS }, hip: { off: ALWAYS }, shout: { on: [[0.25, 0.41], [0.49, 0.65], [0.73, 2]] },
    head: { r: add(k('.1 -3, .3 5, .54 -6, .8 5, 1 4'), beats(9, 1, 0.24, 1.1)), y: k('.2 1.4!, .3 -1.6, .44 1.4!, .54 -1.6, .68 1.4!, .78 -2, 1 -1.6') },
    hat: { y: (t) => CLINKS.reduce((y, c) => y - (t > c && t < c + 0.12 ? 4 * Math.sin(((t - c) / 0.12) * Math.PI) : 0), 0), r: beats(4, 5, 0.2, 1) },
    all: { y: k('.2 .8!, .3 -1.4, .44 .8!, .54 -1.4, .68 .8!, .8 -1.6, 1 -1') },
  } },
  front: (g, t) => {
    const hand = limbs(peasant.card, 'medieval').find((p) => p.n === 'fist')!;
    const [jx, jy] = [hand.x * FIG.unit, hand.y * FIG.unit];
    for (const side of [1, -1]) {
      g.save();
      if (side < 0) {
        g.translate(FOOT.x * FIG.unit * 2, 0);
        g.scale(-1, 1);
      }
      g.translate(jx + TOAST.x(t) * FIG.unit, jy + TOAST.y(t) * FIG.unit);
      g.rotate((TOAST.r(t) * Math.PI) / 180);
      g.translate(-jx, -jy);
      stamp(g, MUG.map((r) => [...r].reverse().join('')), -3, -15);
      g.drawImage(hand.image, hand.x0 - FIG.o, hand.y0 - FIG.o);
      g.restore();
    }
    for (const c of CLINKS) spray(g, t, c, c + 0.05, [[23, 25], [25, 25]], 0.012, BEER);
  },
};

// ---- Well played: the Queen ----------------------------------------------------------------------------
const STARS: Grid[] = [
  ['...K...', '..KHK..', '.KKHKK.', 'KHHWHHK', '.KKHKK.', '..KHK..', '...K...'],
  ['.....K.....', '....KHK....', '....KHK....', '...KHWHK...', '.KKHWWWHKK.', 'KHHWWWWWHHK', '.KKHWWWHKK.', '...KHWHK...', '....KHK....', '....KHK....', '.....K.....'],
];
const PETALS: Grid[] = [['KKK.', 'KUUK', 'KRUK', '.KKK'], ['.KKK', 'KHYK', 'KYYK', 'KKK.']];
const queen: Act = {
  card: { id: 'emote-queen', kind: 'number', suit: 'hearts', rank: 11 }, still: 0.56, face: [2, -10],
  move: { ms: MS, pop: 1, hit: 0.18, parts: {
    fan: { off: [[0.13, 2]] }, open: { on: [[0.13, 2]], s: k('.13 -.75, .19 -.12^, 1 -.12'), r: k('.13 55, .19 0^') },
    arm: { r: add(k('.1 -14, .19 6^, .3 0'), beats(7, 5, 0.28, 1.1)), y: k('.1 1.4, .19 -1^, 1 -.6') },
    look: { on: [[0.2, 0.4], [0.5, 0.62], [0.72, 2]] },
    // Two gracious nods, eyes closed.
    head: { r: k('.12 5, .24 -6, .38 -5, .45 5, .52 -5, .6 -5, .67 6, .75 -5, 1 -4'), y: k('.12 1, .24 -1.4, .38 -1.2, .45 3, .52 -1.2, .6 -1.2, .67 3.4, .75 -1.4, 1 -1.2') },
    veil: { b: beats(3, 8, 0.1, 1.1), sx: k('.14 0, .22 .12^, 1 .08') }, crown: { y: k('.14 0, .2 -2^, .28 0') }, all: { y: k('.1 .6, .2 -1.4^, .32 0') },
  } },
  front: (g, t) => {
    // Petals and gold rain down.
    for (let i = 0; i < 16; i++) {
      const s = (t - 0.2 - i * 0.045) / 0.42;
      if (s < 0 || s > 1) continue;
      stamp(g, PETALS[i % 2]!, VIEW.x + 1 + ((i * 23) % 57) + 3 * Math.sin(s * 8 + i), VIEW.y - 4 + s * 68);
    }
    // Her crown catches the light.
    for (const [from, x, y] of [[0.24, 36, -13], [0.42, 6, -8], [0.55, 28, -14], [0.76, 37, -6], [0.84, 8, -13]] as const) {
      const s = (t - from) / 0.11;
      if (s < 0 || s > 1) continue;
      const star = STARS[s > 0.25 && s < 0.7 ? 1 : 0]!;
      stamp(g, star, x + 5 - star.length / 2, y + 5 - star.length / 2);
    }
  },
};

const ACTS: Record<Emote, Act> = { laugh: jester, love: cyclops, wow: lich, think: wizard, cry: goblin, angry: king, cheers: peasant, crown: queen, ...MORE_ACTS };
export const ACT_MS = MS;
export const actCanvas = { width: VIEW.w * FINE, height: VIEW.h * FINE } as const;

/** The act's length and its main moment, for its sound (fx/emotesounds.ts). */
export const actClock = (emote: Emote): { ms: number; hit: number } => ACTS[emote].move;
/** The moment to show when the player wants less motion. */
export const stillOf = (emote: Emote): number => ACTS[emote].still;

/** Paints an act at time t (0..1). */
export function drawAct(g: G, emote: Emote, t: number) {
  const act = ACTS[emote];
  const U = FIG.unit;
  const all = pose(act.move, 'all', t);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.imageSmoothingEnabled = false;
  g.setTransform(FINE, 0, 0, FINE, -VIEW.x * FINE, -VIEW.y * FINE);
  act.back?.(g, t);
  g.save();
  g.translate((FOOT.x + all.x) * U, (FOOT.y + all.y) * U);
  g.rotate((all.r * Math.PI) / 180);
  g.scale(all.sx, all.sy);
  g.translate(-FOOT.x * U, -FOOT.y * U);
  puppet(g, act.card, act.move, t, { look: 'medieval', after: (p) => act.on?.(g, p, t) });
  g.restore();
  act.front?.(g, t);
}

/** The side of a portrait, in art pixels. */
export const FACE = 46;
const portraits = new Map<Emote, string>();
/** The character's face at the act's best moment, as an image address. */
export function portraitURL(emote: Emote): string {
  const { still, face } = ACTS[emote];
  let url = portraits.get(emote);
  if (!url) {
    const whole = Object.assign(document.createElement('canvas'), actCanvas);
    drawAct(whole.getContext('2d')!, emote, still);
    const c = Object.assign(document.createElement('canvas'), { width: FACE * FINE, height: FACE * FINE });
    c.getContext('2d')!.drawImage(whole, (VIEW.x - face[0]) * FINE, (VIEW.y - face[1]) * FINE);
    portraits.set(emote, (url = c.toDataURL()));
  }
  return url;
}
