// Eight more emotes (C01): the Troll falls asleep, the Basilisk is up to something, the Crusader hides behind his shield,
// the Minotaur is sorry, the Hydra says no three times, the Sphinx finds it too easy, the Gnome says thank you and the
// Dragon is on fire. The first eight, and how acts work, are in emoteacts.ts.
import type { Grid } from './data.ts';
import { ALWAYS, FLOOR, INK, MS, VIEW, beats, mirrored, onto, outlined, spray, stamp } from './emotekit.ts';
import type { Act, G } from './emotekit.ts';
import { add, ease, k, pair } from './movekit.ts';

/** A round thing: a dark rim, a fill, a gleam. */
function bubble(g: G, x: number, y: number, r: number) {
  for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) {
    for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) {
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - y);
      if (d > r) continue;
      const shine = Math.hypot(i + 0.5 - x + r * 0.4, j + 0.5 - y + r * 0.4) < r * 0.28;
      g.globalAlpha = d > r - 1 || shine ? 1 : 0.8;
      g.fillStyle = d > r - 1 ? INK.v! : shine ? INK.W! : INK.V!;
      g.fillRect(i, j, 1, 1);
    }
  }
  g.globalAlpha = 1;
}

// ---- Zzz: the Troll --------------------------------------------------------------------------------------
/** The bubble at his nose bursts, and he wakes up. */
const BURST = 0.845;
const ZED: Grid[] = [
  outlined(['BBBB', '..B.', '.B..', 'BBBB']),
  outlined(['BBBBBB', 'BBBBBB', '...BB.', '..BB..', '.BB...', 'BBBBBB', 'BBBBBB']),
  outlined(['BBBBBBBBB', 'BBBBBBBBB', '.....BBB.', '....BBB..', '...BBB...', '..BBB....', '.BBB.....', 'BBBBBBBBB', 'BBBBBBBBB']),
];
const LIDS: readonly [Grid, number, number][] = [
  [['.222222', '.222222', 'K22222.', '.KKKK..', '...2...'], 12, 13],
  [['33333.', '.3333.', '..333K', '..KKK.', '...3..'], 29, 13],
];
const AWAKE: Grid = ['..KKKK..', '.KWWWWK.', 'KWWWWWWK', 'KWWKKWWK', 'KWWKKWWK', 'KWWWWWWK', '.KWWWWK.', '..KKKK..'];
const snot = k('.22 0, .34 2, .48 7.5, .62 3.5, .8 13, .84 13');
let trollHead: DOMMatrix | null = null;
const troll: Act = {
  card: { id: 'emote-troll', kind: 'number', suit: 'clubs', rank: 9 }, still: 0.42, face: [1, -10],
  move: { ms: MS, pop: 1, hit: BURST, parts: {
    club: { off: ALWAYS }, roar: { on: [[BURST, 2]] },
    // Down as he breathes out, up as he breathes in, and up in the air when it bursts.
    head: { r: k('.05 0, .16 9, .34 4, .48 10, .62 5, .8 12, .84 12, .87 -7^, .95 -3, 1 -3'), y: k('.05 0, .16 3, .34 -.6, .48 3.4, .62 -.6, .8 3.8, .84 3.8, .87 -4^, .95 -1, 1 -1') },
    body: { sy: k('.16 0, .34 .05, .48 0, .62 .05, .8 0') }, arm: { y: k('.16 1, .34 -1, .48 1, .62 -1, .8 1, .87 -3^, 1 -1') }, armL: { y: k('.16 1, .34 -1, .48 1, .62 -1, .8 1, .87 -3^, 1 -1') },
    all: { y: k('.84 0, .87 -2^, .93 0') },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head') return;
    trollHead = g.getTransform();
    if (t > 0.06 && t < BURST) LIDS.forEach(([lid, x, y]) => stamp(g, lid, x, y));
    if (t >= BURST) [12, 28].forEach((x) => stamp(g, AWAKE, x, 9));
  },
  front: (g, t) => {
    onto(g, trollHead, () => {
      const r = snot(t);
      if (t < BURST && r > 0.8) bubble(g, 28.5 + r * 0.75, 23 + r * 0.7, r);
      if (t < BURST || t > BURST + 0.05) return;
      // Burst: a ring of short strokes.
      const out = 10 + (t - BURST) * 130;
      for (let i = 0; i < 10; i++) stamp(g, ['AV', 'vA'], 38 + Math.cos((i * Math.PI) / 5) * out, 32 + Math.sin((i * Math.PI) / 5) * out);
    });
    [0.2, 0.36, 0.5, 0.66].forEach((born, i) => {
      const s = (t - born) / 0.34;
      if (s < 0 || s > 1 || t >= BURST) return;
      stamp(g, ZED[Math.min(2, Math.floor(s * 3))]!, 36 + s * 5 + 2.5 * Math.sin(s * 9 + i), 8 - s * 24);
    });
  },
};

// ---- Heh heh: the Basilisk -------------------------------------------------------------------------------
/** His left eye, narrowed; the other one is its mirror image. */
const SLY: Grid = ['11122222', 'KKK12222', '1KKKKK22', '.KHHHKKK', '.KHHHHHK', '.KHHHHK.', '..KKKK..'];
const HEH = [0.62, 0.7, 0.78, 0.86] as const;
const basilisk: Act = {
  card: { id: 'emote-basilisk', kind: 'number', suit: 'diamonds', rank: 18 }, still: 0.75, face: [1, -10],
  move: { ms: MS, pop: 1, hit: 0.55, parts: {
    // Peeks up on one side, then on the other, then comes out.
    all: { y: k('0 32, .07 16^, .2 16, .25 32, .31 32, .37 16^, .47 16, .56 0^, 1 0'), x: k('0 -6, .25 -6, .3 6, .47 6, .56 0, 1 0') },
    head: { r: add(k('.07 5, .2 5, .3 -5, .47 -5, .58 6, .74 7, .8 -6, 1 -5')), y: add((t) => HEH.reduce((y, h) => y - (t > h && t < h + 0.07 ? 1.8 * Math.sin(((t - h) / 0.07) * Math.PI) : 0), 0), k('.56 1, .6 0')) },
    hood: { sx: add(k('0 -.2, .47 -.2, .58 .12^, 1 .08'), beats(4, 0.025, 0.6, 0.95)) }, jaw: { y: (t) => HEH.reduce((y, h) => y + (t > h && t < h + 0.07 ? 2.4 * Math.sin(((t - h) / 0.07) * Math.PI) : 0), 0) },
    tongue: { on: [[0.13, 0.17], [0.42, 0.46], [0.57, 0.61], [0.94, 0.98]] }, crown: { r: beats(4, 3, 0.6, 0.95) },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head') return;
    stamp(g, SLY, 12, 6);
    stamp(g, mirrored(SLY), 27, 6);
    // His eyes go to the side, and to the other side.
    const look = Math.round(k('.08 -1, .13 1, .2 1, .37 1, .41 -1, .47 -1, .56 0, .64 1, .74 1, .8 -1, 1 -1')(t) * 1.4);
    g.fillStyle = INK.K!;
    for (const x of [15, 30]) g.fillRect(x + look, 9, 2, 3);
    // Up go the brows, twice.
    const up = Math.round(1.6 * Math.max(0, Math.sin(((t - 0.58) / 0.36) * 4 * Math.PI)) * (t > 0.58 && t < 0.94 ? 1 : 0));
    g.fillStyle = INK[5]!;
    for (const [x, y] of [[12, 4], [14, 4], [16, 5], [29, 5], [31, 4], [33, 4]] as const) g.fillRect(x, y - up, 2, 1);
  },
};

// ---- Eek: the Crusader -----------------------------------------------------------------------------------
const FRIGHT = 0.14;
const STARE: Grid = ['..KKK..', '.KWWWK.', 'KWWWWWK', 'KWWWWWK', 'KWWWWWK', 'KWWWWWK', '.KWWWK.', '..KKK..'];
const crusader: Act = {
  card: { id: 'emote-crusader', kind: 'number', suit: 'clubs', rank: 8 }, still: 0.6, face: [2, -9],
  move: { ms: MS, pop: 1, hit: FRIGHT, parts: {
    all: { y: k('.11 .8, .15 -4^, .2 1.5!, 1 2'), x: add(beats(34, 0.55, 0.2, 0.5), beats(12, 0.25, 0.5, 0.72), beats(24, 0.6, 0.72, 1.1)), sy: k('.11 -.03, .15 .05^, .22 -.03, 1 -.03') },
    // Up with the shield, a look over its rim, and up again.
    shield: { x: k('.14 0, .21 -9^, 1 -9'), y: k('.14 0, .21 -13.5^, .47 -13.5, .52 -5, .69 -5, .72 -14.5!, 1 -14.5'), s: k('.14 0, .22 .14, 1 .14'), r: beats(20, 2, 0.2, 1.1) },
    sword: { y: k('.14 0, .17 -4, .27 34!'), r: k('.14 0, .27 28'), x: k('.14 0, .27 -4'), off: [[0.26, 2]] },
    head: { y: k('.14 0, .17 -2^, .24 1.5, .47 1.5, .52 -1, .69 -1, .73 2, 1 2'), r: k('.47 0, .54 -5, .59 -5, .62 5, .68 5, .72 0') }, cloak: { sx: k('.14 0, .17 .15^, .26 -.06, 1 -.06') },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head' || t < FRIGHT) return;
    const look = Math.round(k('.5 0, .54 -1.4, .59 -1.4, .62 1.4, .68 1.4, .7 0')(t));
    for (const x of [15, 28]) {
      stamp(g, STARE, x, 2);
      g.fillStyle = INK.K!;
      g.fillRect(x + 3 + look, 5 + (Math.floor(t * 60) % 2), 1, 2);
    }
  },
  back: (g, t) => {
    // He gives up: a white flag from behind him.
    const up = ease((t - 0.77) / 0.06);
    if (up <= 0) return;
    const x = 5 + 2 * Math.sin(t * 60);
    const y = 34 - up * 45;
    g.fillStyle = INK.K!;
    g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 4, 60);
    g.fillStyle = INK[7]!;
    g.fillRect(Math.round(x), Math.round(y), 2, 60);
    for (let i = 0; i < 12; i++) {
      const wave = Math.round(1.6 * Math.sin(i * 0.6 + t * 70) * (i / 8));
      const cx = Math.round(x) - 1 - i;
      g.fillStyle = INK.K!;
      g.fillRect(cx, Math.round(y) + wave, 1, 12);
      if (i === 11) continue;
      g.fillStyle = i % 5 === 3 ? INK.w! : INK.W!;
      g.fillRect(cx, Math.round(y) + wave + 1, 1, 10);
    }
  },
  front: (g, t) => spray(g, t, 0.18, 0.72, [[13, 0], [36, 0]], 0.08),
};

// ---- Sorry: the Minotaur ---------------------------------------------------------------------------------
const OOPS = 0.1;
/** The angry brows and small eyes, painted over with skin; then two big wet ones. */
const PLAIN_L: Grid = ['..666777', '66667777', '66677777', '67777777', '77777777', '77777777', '77777777', '77777777'];
const PLAIN_R: Grid = ['888888..', '88888899', '88888999', '88888999', '88889999', '88899999', '88899999', '88999999'];
const PUPPY: Grid = ['..KKKKKK..', '.KbbbbbbK.', 'KbWWWKKbbK', 'KWWWWWKKbK', 'KWWWWWKKKK', 'KbWWWKKKKK', 'KOKKKKKWWK', 'KOOKKKKWWK', '.KOYYOOOK.', '..KKKKKK..'];
const BLINK: Grid = ['..........', '..........', '..........', '..........', 'K........K', 'KK......KK', '.KKKKKKKK.', '..KKKKKK..'];
const DAISY: Grid = [
  '.....KKK.....', '.KKK.KWK.KKK.', 'KWWWKWWWKWWWK', 'KWWWWWWWWWWWK', '.KWWWYYYWWWK.', 'KKKWYYHYYWKKK', 'KWWWYHHYYWWWK', 'KKKWYYYYyWKKK', '.KWWWYyyWWWK.', 'KWWWWWWWWWWWK', 'KWWWKWWWKWWWK', '.KKK.KWK.KKK.', '.....KKK.....',
];
const HOOF: Grid = ['..KKKKKKK..', '.K6677777K.', 'K667777788K', 'K677K77K88K', 'K777K78K89K', 'K778K88K99K', '.KKKKKKKKK.'];
const minotaur: Act = {
  card: { id: 'emote-minotaur', kind: 'number', suit: 'hearts', rank: 16 }, still: 0.7, face: [2, -5],
  move: { ms: MS, pop: 1, hit: 0.44, parts: {
    head: {
      r: k('.09 0, .13 4, .26 -9, .42 -9, .54 8, .74 8, .8 0, .9 0, .96 6, 1 6'),
      y: add(k('.08 1, .12 -2.4^, .26 3, .42 3, .54 .6, .74 .6, .81 6, .89 6, .96 .6, 1 .6'), beats(3, 0.9, 0.28, 0.42)),
    },
    snout: { y: beats(3, 0.9, 0.28, 0.42), sx: beats(3, 0.03, 0.28, 0.42) }, ring: { r: add(beats(3, 14, 0.24, 0.5), beats(3, 10, 0.78, 1)) },
    ...pair('armL', 'armR', { x: k('.1 0, .26 3, 1 3'), y: k('.1 0, .26 -1.5, 1 -1.5') }), all: { sy: k('.1 0, .13 .04^, .26 -.05, 1 -.04') },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head' || t < OOPS) return;
    stamp(g, PLAIN_L, 13, 11);
    stamp(g, PLAIN_R, 27, 11);
    const shut = [0.34, 0.6, 0.79].some((b, i) => t > b && t < b + (i === 2 ? 0.12 : 0.035));
    const wet = Math.floor(t * 24) % 2;
    for (const [i, x] of [11, 27].entries()) {
      stamp(g, shut ? BLINK : PUPPY, x, 10);
      if (!shut) {
        g.fillStyle = INK.W!;
        g.fillRect(x + 6, 15 + wet, 1, 1);
        // Worried: the outer corners hang.
        stamp(g, i ? ['.88', '..8'] : ['77.', '7..'], i ? x + 7 : x, 10);
      }
    }
    // He blushes.
    stamp(g, ['p.p.', '.p.p'], 11, 21);
    stamp(g, ['p.p.', '.p.p'], 33, 21);
    // One tear gathers and rolls.
    const s = (t - 0.3) / 0.22;
    if (s > 0 && s < 1) stamp(g, ['.K.', 'KVK', 'KAAK', 'KAvK', '.KK.'], 13, 18 + s * s * 26);
  },
  front: (g, t) => {
    // He has brought a flower. It hangs its head as well, until you look.
    const up = k('.36 0, .5 1^, .74 1, .81 .72, .89 .72, .96 1, 1 1')(t);
    if (up <= 0) return;
    g.save();
    g.translate(45, 54 - 13 * up);
    g.rotate((k('.4 0, .5 38, .6 38, .66 4^, .8 10, 1 0')(t) * Math.PI) / 180);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = INK.K!;
      g.fillRect(-2, -i, 4, 1);
      g.fillStyle = INK.G!;
      g.fillRect(-1, -i, 2, 1);
    }
    stamp(g, DAISY, -6, -23);
    g.restore();
    stamp(g, HOOF, 40, 52 - 13 * up);
  },
};

// ---- Nope: the Hydra -------------------------------------------------------------------------------------
const CROSS = outlined(['UU...UU', 'UUU.UUU', '.UUUUU.', '..UUU..', '.UUUUU.', 'UUU.UUU', 'RR...RR']);
const BIG_CROSS = outlined([
  '.UU.......UU.', 'UlUU.....UlUU', 'UUUUU...UUUUU', '.UUUUU.UUUUU.', '..UUUUUUUUU..', '...UUUUUUU...', '....UUUUU....', '...UUUUUUU...', '..UUUUUUUUU..', '.UUUUU.UUUUU.', 'UUUUU...UUUUU', 'RUUU.....UUUR', '.RR.......RR.',
]);
/** Head by head, then all of them. */
const NOS = { left: [0.06, 0.25], right: [0.27, 0.46], middle: [0.48, 0.7], all: [0.76, 0.98] } as const;
const no = (n: number, a: number, own: readonly [number, number]) => add(beats(n, a, ...own), beats(3, a, ...NOS.all));
const SHUT: Grid = ['.xxxxxx', 'KxxxxxK', '.KKKKK.'];
const hydra: Act = {
  card: { id: 'emote-hydra', kind: 'number', suit: 'spades', rank: 17 }, still: 0.66, face: [1, -8],
  move: { ms: MS, pop: 1, hit: 0.5, parts: {
    neckL: { b: no(2.5, 15, NOS.left), r: k('.04 -4, .08 4^, .25 3, .3 -2, .72 -2, .78 2, 1 2') }, headL: { r: no(2.5, -19, NOS.left), s: k('.05 0, .1 .12^, .24 .1, .28 0') }, jawL: { r: k('.05 0, .08 -26^, .13 0, .16 -26, .21 0, .76 0, .8 -24, .86 -4, .9 -24, .96 0') },
    neckR: { b: no(2.5, 15, NOS.right), r: k('.26 4, .3 -4^, .46 -3, .5 2, .72 2, .78 -2, 1 -2') }, headR: { r: no(2.5, -19, NOS.right), s: k('.26 0, .31 .12^, .45 .1, .49 0') }, jawR: { r: k('.27 0, .3 26^, .35 0, .38 26, .43 0, .76 0, .8 24, .86 4, .9 24, .96 0') },
    neckM: { b: no(3, 9, NOS.middle), y: k('.46 1, .52 -3^, .7 -2, .76 0, .82 -2, 1 -2') }, headM: { x: no(3, 3, NOS.middle), r: no(3, 7, NOS.middle), sx: add((t) => -0.1 * Math.abs(no(3, 1, NOS.middle)(t))), s: k('.47 0, .53 .16^, .7 .12, .76 .04, .82 .12, 1 .1') },
    jawM: { y: k('.48 0, .51 3.4^, .56 .6, .6 3.4, .65 .4, .69 1, .76 0, .8 3, .86 .6, .9 3, .96 0') }, tail: { b: beats(6, 30, 0.05, 1.1) },
  } },
  on: (g, p, t) => {
    // The middle one doesn't even look.
    if (p.n !== 'headM' || t < NOS.middle[0]) return;
    stamp(g, SHUT, 14, 9);
    stamp(g, ['zzzzzz'.replaceAll('z', 'X') + '.', 'KXXXXXK', '.KKKKK.'], 26, 9);
  },
  front: (g, t) => {
    for (const [from, x, y, sign] of [[0.1, -1, 21, CROSS], [0.31, 49, 21, CROSS], [0.53, 24, 39, BIG_CROSS]] as const) {
      if (t < from) continue;
      // Stamped on: big first, then its size; and again when all three speak.
      const s = 1 + 1.4 * Math.max(0, 1 - (t - from) / 0.04) + 0.22 * Math.max(0, beats(3, 1, ...NOS.all)(t));
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      stamp(g, sign, -sign[0]!.length / 2, -sign.length / 2);
      g.restore();
    }
  },
};

// ---- Too easy: the Sphinx --------------------------------------------------------------------------------
const ON = 0.24;
const SHADES: Grid = [
  'KKKKKKKKKKKKKKKKKKKKKKKK', 'KSSssssssKKKKKKSSssssssK', 'KSsssssssK....KSsssssssK', '.KssssssssK..KssssssssK.', '.KsssssssK....KsssssssK.', '..KsssssK......KsssssK..', '...KKKKK........KKKKK...',
];
const SMIRK: Grid = ['aaacccdRR', 'RaacccRUd', '.RRRRRUUd', 'aaUUUUUdd', 'aaaaccddd'];
const GLINT: Grid = ['.....K.....', '....KWK....', '....KWK....', '...KHWHK...', '.KKHWWWHKK.', 'KWWWWWWWWWK', '.KKHWWWHKK.', '...KHWHK...', '....KWK....', '....KWK....', '.....K.....'];
let sphinxHead: DOMMatrix | null = null;
/** Where the glasses are, above or below his eyes: they fall, sit, and slide down for a look over the rim. */
const glasses = k('0 -44, .08 -44, .24 0!, .27 -2, .3 0, .62 0, .66 6, .78 6, .82 0^, 1 0');
const groove = beats(5, 1.3, 0.34, 1.02);
const sphinx: Act = {
  card: { id: 'emote-sphinx', kind: 'number', suit: 'hearts', rank: 25 }, still: 0.46, face: [1, -10],
  move: { ms: MS, pop: 1, hit: ON, parts: {
    head: { y: add(k('.08 0, .2 -1, .25 2^, .32 0'), (t) => Math.abs(groove(t))), r: add(k('.3 0, .38 -7, .6 -7, .66 5, .78 5, .84 -7^, 1 -6'), beats(5, 1.6, 0.34, 1.02)) },
    ...pair('wingL', 'wingR', { r: add(k('.2 20, .3 -8^, 1 -4'), beats(2.5, 7, 0.34, 1.02)) }), pawL: { y: (t) => -Math.max(0, beats(5, 2, 0.34, 1.02)(t)) }, pawR: { y: (t) => -Math.max(0, beats(5, -2, 0.34, 1.02)(t)) },
    body: { sy: beats(5, 0.02, 0.34, 1.02) },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head') return;
    sphinxHead = g.getTransform();
    if (t > ON) stamp(g, SMIRK, 20, 21);
    const y = 12 + glasses(t);
    stamp(g, SHADES, 12, y);
    // A gleam runs over both lenses.
    for (const from of [0.3, 0.84]) {
      const s = (t - from) / 0.1;
      if (s < 0 || s > 1) continue;
      g.fillStyle = INK.W!;
      for (let j = 1; j < 6; j++) {
        for (let w = 0; w < 3; w++) {
          const x = Math.round(s * 30) - 2 - j + w;
          if ('sS'.includes(SHADES[j]![x] ?? '.')) g.fillRect(12 + x, Math.round(y) + j, 1, 1);
        }
      }
    }
  },
  back: (g, t) => {
    // The sun rises behind him.
    const s = ease((t - ON) / 0.14);
    if (s <= 0) return;
    g.save();
    g.translate(24, 14);
    g.rotate(t * 2.4);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i % 2 ? '#ffe9a8' : '#fbd977';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, 60 * s, (i * Math.PI) / 6, ((i + 0.55) * Math.PI) / 6);
      g.fill();
    }
    g.restore();
  },
  front: (g, t) => onto(g, sphinxHead, () => {
    for (const [from, x] of [[0.36, 34], [0.9, 34]] as const) {
      const s = (t - from) / 0.1;
      if (s >= 0 && s <= 1 && s !== 0.5) stamp(g, s > 0.2 && s < 0.75 ? GLINT : GLINT.slice(2, 9).map((r) => r.slice(2, 9)), x - (s > 0.2 && s < 0.75 ? 5 : 3), s > 0.2 && s < 0.75 ? 8 : 10);
    }
  }),
};

// ---- Thank you: the Gnome --------------------------------------------------------------------------------
/** What he keeps under his hat. */
const BIRD: Grid = ['...KKKK....', '..KAAAAK...', '.KAAWKAK...', '.KAAKKAKKK.', '.KAAAAAKOOK', 'KKVVVAAKKK.', 'KAKVVVVAK..', 'KvAKVVVAK..', '.KvvAAAK...', '..KKKKK....'];
const SINGS: Grid = ['...KKKK..K.', '..KAAAAKKOK', '.KAAWKAKOK.', '.KAAKKAKK..', '.KAAAAAKKK.', 'KKVVVAAKOOK', 'KAKVVVVAKK.', 'KvAKVVVAK..', '.KvvAAAK...', '..KKKKK....'];
const NOTES: Grid[] = [outlined(['...B..', '...BB.', '...B.B', '...B..', '.BBB..', 'BBBB..', '.BB...']), outlined(['..UUUUU', '..U...U', '..U...U', '..U...U', 'UUU.UUU', 'UUU.UUU'])];
const CHIRPS = [0.32, 0.4, 0.64, 0.7, 0.76] as const;
const gnome: Act = {
  card: { id: 'emote-gnome', kind: 'number', suit: 'hearts', rank: 1 }, still: 0.34, face: [2, -4],
  move: { ms: MS, pop: 1, hit: 0.22, parts: {
    all: { y: k('.06 0, .16 7, .84 7, .94 4, 1 4'), sy: k('.06 -.03, .16 0') },
    hat: { y: k('.1 0, .2 -8.5^, .82 -8.5, .89 0!, .92 0, .945 -2.6, .97 0, 1 0'), x: k('.1 0, .2 10, .82 10, .89 0'), r: add(k('.1 0, .2 50^, .82 50, .89 0, .945 -6, .97 0'), beats(3, 4, 0.28, 0.8)) },
    doff: { on: [[0.08, 0.9]], sy: k('.1 0, .2 .5^, .82 .5, .89 0'), r: k('.1 0, .2 22, .82 22, .89 0') }, hand: { off: [[0.08, 0.9]] }, grin: { on: [[0.16, 0.92]] },
    // A bow, and the bird bows with him.
    head: { r: k('.1 0, .2 -5, .46 -5, .54 13, .6 13, .66 -5, .84 -4, 1 0'), y: k('.46 0, .54 3, .6 3, .66 0') }, lamp: { r: beats(4, 16, 0.08, 1) }, pack: { r: beats(3, 3, 0.1, 0.9) },
  } },
  on: (g, p, t) => {
    if (p.n !== 'head' || t < 0.12 || t > 0.885) return;
    const sings = CHIRPS.some((c) => t > c && t < c + 0.045);
    const hop = CHIRPS.reduce((y, c) => y + (t > c && t < c + 0.06 ? 3 * Math.sin(((t - c) / 0.06) * Math.PI) : 0), 0);
    stamp(g, sings ? SINGS : BIRD, 15, -7 - hop + 12 * (1 - ease((t - 0.14) / 0.08)));
    // Its feet are behind his forehead.
  },
  front: (g, t) => CHIRPS.forEach((c, i) => {
    const s = (t - c) / 0.3;
    if (s < 0 || s > 1) return;
    stamp(g, NOTES[i % 2]!, 5 - s * 9 + 3 * Math.sin(s * 9 + i), 0 - s * 15);
  }),
};

// ---- On fire: the Dragon ---------------------------------------------------------------------------------
const ROAR = 0.22;
const EMBER: Grid[] = [['OO', 'OY'], ['Y'], ['UO', 'O.']];
const BLASTS: Grid[] = [
  ['.HH.', 'HWWH', 'HWWH', '.HH.'],
  ['..YYY..', '.YHHHY.', 'YHWWWHY', 'YHWWWHY', 'YHHWHHY', '.YHHHY.', '..YYY..'],
  ['...OOOO...', '.OOYYYYOO.', 'OOYYHHYYOO', 'OYYHHHHYYO', 'OYHHWWHHYO', 'OYYHHHHYYO', 'OOYYHHYYOO', '.OOYYYYOO.', '...OOOO...'],
  ['...UUUUU...', '.UUOOOOOUU.', 'UUOOYYYOOUU', 'UOOYYYYYOOU', 'UOYYHHHYYOU', 'UOYYHHHYYOU', 'UOOYYYYYOOU', 'UUOOYYYOOUU', '.UUOOOOOUU.', '...UUUUU...'],
  ['..R..RR....', '.RUUUUUR.R.', 'RUUOOOUUR..', 'RUOOYOOUUR.', '.UOOOOOUR..', 'RUUOOUURR..', '.RUUUUR..R.', '..R.RR.....'],
];
let dragonHead: DOMMatrix | null = null;
/** How much is burning: spreads from under his mouth to the whole floor. */
const blaze = (x: number, t: number) => ease((t - ROAR - 0.05 - (55 - x) * 0.0032) / 0.16) * (1 - 0.72 * ease((t - 0.82) / 0.12));
/** Tongues of flame along the floor, `high` pixels at most. */
function flames(g: G, t: number, high: number, seed: number) {
  const beat = Math.floor(t * 62);
  for (let x = VIEW.x; x < VIEW.x + VIEW.w; x++) {
    const lick = 0.5 + 0.5 * Math.abs(Math.sin(x * 0.27 + seed + beat * 0.21)) * (0.6 + 0.4 * Math.sin(x * 0.61 - beat * 0.37 + seed * 3));
    const h = Math.round(high * blaze(x, t) * lick);
    if (h < 2) continue;
    [['R', 1], ['U', 0.9], ['O', 0.68], ['Y', 0.4], ['H', 0.18]].forEach(([c, share]) => {
      g.fillStyle = INK[c as string]!;
      const part = Math.round(h * (share as number));
      g.fillRect(x, FLOOR - part, 1, part);
    });
  }
}
const dragon: Act = {
  card: { id: 'emote-dragon', kind: 'number', suit: 'hearts', rank: 13 }, still: 0.62, face: [-1, -12],
  move: { ms: MS, pop: 1, hit: ROAR, parts: {
    // A long breath in, and out it comes; from side to side; then he shuts his mouth, pleased.
    neck: { b: add(k('.04 0, .16 -26, .2 -26, .25 8!, .8 6, .9 -6, 1 -4'), beats(2, 7, 0.28, 0.8)), r: k('.16 -4, .2 -4, .25 3!, .8 3, .9 0') },
    head: { r: add(k('.04 0, .16 -16, .2 -16, .25 4!, .4 14, .6 2, .78 14, .86 -8^, 1 -6'), beats(18, 1.2, ROAR, 0.8)) }, jaw: { r: k('.12 6, .2 6, .235 40!, .78 40, .82 0!') },
    burn: { on: [[0.08, 0.84]] }, wingF: { r: add(k('.16 16, .25 -16!, .8 -6, 1 0'), beats(4, 7, 0.28, 0.95)) }, wingB: { r: add(k('.16 -14, .25 14!, .8 6, 1 0'), beats(4, -7, 0.28, 0.95)) },
    tail: { b: beats(3, 28, 0.05, 1.1) }, all: { x: add(k('0 -5, .16 -7, .25 -4!, .8 -5, 1 -5'), beats(30, 0.4, ROAR, 0.8)) },
  } },
  on: (g, p) => {
    if (p.n === 'head') dragonHead = g.getTransform();
  },
  back: (g, t) => {
    if (t < ROAR) return;
    flames(g, t, 40, 1.7);
  },
  front: (g, t) => {
    // Out of his mouth, down to the floor.
    if (dragonHead) {
      const here = g.getTransform().inverse().multiply(dragonHead);
      const [mouth, ahead] = [here.transformPoint(new DOMPoint(43, 17)), here.transformPoint(new DOMPoint(53, 25))];
      for (let born = ROAR; born < 0.79 && born < t; born += 0.009) {
        const s = (t - born) / 0.13;
        if (s > 1) continue;
        const i = Math.round(born / 0.009);
        const blast = BLASTS[Math.min(4, Math.floor(s * 5))]!;
        const go = s * 27;
        const side = (((i * 37) % 11) - 5) * s;
        stamp(g, blast, mouth.x + ((ahead.x - mouth.x) / 12.8) * go + side - blast[0]!.length / 2, mouth.y + ((ahead.y - mouth.y) / 12.8) * go + side * 0.6 + 8 * s * s - blast.length / 2);
      }
    }
    if (t > ROAR) flames(g, t, 26, 4.2);
    for (let i = 0; i < 26; i++) {
      const s = (t - 0.34 - i * 0.022) / 0.26;
      if (s < 0 || s > 1) continue;
      stamp(g, EMBER[s > 0.7 ? 1 : i % 3]!, VIEW.x + ((i * 29) % 60) + 3 * Math.sin(s * 8 + i), FLOOR - 8 - s * 56);
    }
    // Two small clouds from his nose.
    for (const born of [0.85, 0.91]) {
      const s = (t - born) / 0.13;
      if (s < 0 || s > 1 || !dragonHead) continue;
      onto(g, dragonHead, () => bubbleOfSmoke(g, 50 + s * 5, 1 - s * 11, 2 + s * 3));
    }
  },
};
function bubbleOfSmoke(g: G, x: number, y: number, r: number) {
  const size = Math.round(r);
  stamp(g, size < 4 ? ['.KK.', 'KIIK', 'KINK', '.KK.'] : ['..KKK..', '.KIIIK.', 'KIIIINK', 'KIIINNK', '.KNNNK.', '..KKK..'], x - size, y - size);
}

export const MORE_ACTS = { sleep: troll, sneaky: basilisk, scared: crusader, sorry: minotaur, nope: hydra, cool: sphinx, thanks: gnome, fire: dragon } as const;
