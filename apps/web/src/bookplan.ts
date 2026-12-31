// The story book (D-205) in numbers and words: how long everything takes, how big it is, what moves in the pictures, and what
// is written on the shelf. Nothing here is about a browser, so that the C# version can take it as it is. Drawn in bookart.ts and
// art/placeart.ts, put together in book.tsx.

/** A picture of a place, in pixels (art/places.ts has the same numbers; a test compares them, because that file is loaded late). */
export const PIC = { w: 136, h: 96 } as const;

/** In ms. `open`: the closed book comes in (`rise`) and is opened. `step`: how many pictures a page that turns has. */
export const BOOK_MS = { rise: 260, open: 760, turn: 560, shut: 420, gone: 160, parallax: 2600, taken: 420, step: 14 } as const;
/** A picture that only breathes is drawn so often, one in which something moves with every frame. */
export const IDLE_MS = 66;
/** How far the layers of a picture come from the side when its page is opened, in pixels: the back, whoever stands there, the front. */
export const DEPTH = { back: 3, cast: 1, boss: 0, front: -5 } as const;

type Box = { x: number; y: number; w: number; h: number };
/** Everything in cells: a cell is one pixel of the pictures, `z` pixels of the page. `tall`: one page above the other. */
export type BookLayout = { z: number; tall: boolean; W: number; H: number; cover: Box; left: Box; right: Box; pic: Box; words: Box };
/** The cover is so much bigger than its pages. */
export const EDGE = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** `dpr`: device pixels for one of the page. The pictures grow by whole device pixels. */
export function bookLayout(w: number, h: number, dpr = 1): BookLayout {
  const tall = h > w;
  const least = tall ? { w: PIC.w + 8 + 2 * EDGE, h: PIC.h + 8 + 112 + 2 * EDGE } : { w: 2 * (PIC.w + 10) + 2 * EDGE, h: PIC.h + 22 + 2 * EDGE };
  const z = Math.max(1, Math.floor(Math.min(w / least.w, h / least.h) * dpr)) / dpr;
  const [W, H] = [Math.ceil(w / z), Math.ceil(h / z)];
  const [inW, inH] = [Math.floor(w / z) - 2 * EDGE, Math.floor(h / z) - 2 * EDGE];
  if (tall) {
    const pw = clamp(inW - 2, PIC.w + 4, 176);
    const top = PIC.h + 10;
    const low = clamp(inH - top - 2, 100, 172);
    const [x, y] = [Math.floor((W - pw) / 2), Math.floor((H - top - low) / 2)];
    return {
      z, tall, W, H, cover: { x: x - EDGE, y: y - EDGE, w: pw + 2 * EDGE, h: top + low + 2 * EDGE },
      left: { x, y, w: pw, h: top }, right: { x, y: y + top, w: pw, h: low },
      pic: { x: x + Math.floor((pw - PIC.w) / 2), y: y + 5, w: PIC.w, h: PIC.h }, words: { x: x + 7, y: y + top + 7, w: pw - 14, h: low - 12 },
    };
  }
  const pw = clamp(Math.floor((inW - 2) / 2), PIC.w + 8, 172);
  const ph = clamp(inH - 2, PIC.h + 18, 148);
  const [x, y] = [Math.floor(W / 2) - pw, Math.floor((H - ph) / 2)];
  return {
    z, tall, W, H, cover: { x: x - EDGE, y: y - EDGE, w: 2 * pw + 2 * EDGE, h: ph + 2 * EDGE },
    left: { x, y, w: pw, h: ph }, right: { x: x + pw, y, w: pw, h: ph },
    pic: { x: x + Math.floor((pw - PIC.w) / 2), y: y + Math.floor((ph - PIC.h) * 0.42), w: PIC.w, h: PIC.h }, words: { x: x + pw + 10, y: y + 9, w: pw - 19, h: ph - 17 },
  };
}

/**
 * The others in a picture (`cast`) wear one suit each, whichever picture they are in, by the number of their card: each the one
 * that suits it, so that a table is not all of one colour. Whoever isn't here is green (clubs).
 */
export const CAST_SUIT: Record<'medieval' | 'clockwork', Partial<Record<number, 'hearts' | 'diamonds' | 'clubs' | 'spades'>>> = {
  // Gnome, Peasant, Archer, Monk, Troll, Necromancer, King, Griffin, Unicorn, Archmage
  medieval: { 1: 'hearts', 3: 'clubs', 4: 'clubs', 5: 'diamonds', 9: 'spades', 10: 'spades', 12: 'diamonds', 14: 'diamonds', 23: 'hearts', 27: 'spades' },
  // Mouse, Sweep, Stoker, Marksman, Watchmaker, Chemist, Cyclist, Boiler, Surgeon, Baroness, Tycoon, Carousel, Skyqueen
  clockwork: { 1: 'diamonds', 2: 'spades', 3: 'hearts', 4: 'clubs', 5: 'diamonds', 6: 'clubs', 7: 'spades', 9: 'diamonds', 10: 'spades', 11: 'hearts', 12: 'diamonds', 23: 'hearts', 28: 'spades' },
};

// ---- what moves in a picture -------------------------------------------------------------------
export type Drift = 'leaves' | 'snow' | 'rain' | 'embers' | 'dust' | 'stars' | 'steam' | 'bubbles' | 'fireflies' | 'petals';
/** One thing in the air: `w` x `h` pixels at x, y, how strong (0 to 1), its colour; `near`: in front of whoever stands there. */
export type Mote = { x: number; y: number; w: number; h: number; a: number; c: string; near: boolean };
export const MANY: Record<Drift, number> = { leaves: 11, snow: 30, rain: 42, embers: 16, dust: 16, stars: 18, steam: 9, bubbles: 13, fireflies: 11, petals: 13 };
/** Always the same number (0 to 1) for the same thing. */
const luck = (i: number, k: number) => { const n = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return n - Math.floor(n); };
const round = (v: number, of: number) => ((v % of) + of) % of;
/** Where thing `i` is after `t` seconds. It has no memory, so any moment can be drawn at once. */
export function mote(kind: Drift, i: number, t: number): Mote {
  const [p, q, r] = [luck(i, 1), luck(i, 2), luck(i, 3)];
  const near = i % 3 === 0;
  const one = (c: string, x: number, y: number, a = 1, w = 1, h = w): Mote => ({ x: Math.round(x), y: Math.round(y), w, h, a, c, near });
  /** Falls (or rises) through the picture and begins again. */
  const falls = (speed: number, sway: number, side = 0) => ({ x: round(p * 150 + side * t + sway * Math.sin(t * (0.7 + r) + i), 150) - 7, y: round(q * 110 + speed * (0.7 + 0.6 * r) * t, 110) - 7 });
  switch (kind) {
    case 'leaves': { const s = falls(9, 7, 5); const flat = Math.sin(t * 3 + i) > 0; return one(['#d9762e', '#b8432a', '#e0a83c', '#9a5a26'][i % 4]!, s.x, s.y, 1, flat ? 3 : 2, flat ? 1 : 2); }
    case 'petals': { const s = falls(7, 6, 4); return one(['#f2b6c6', '#e88aa6', '#fbe0e6'][i % 3]!, s.x, s.y, 1, Math.sin(t * 2.4 + i) > 0 ? 2 : 1, 1); }
    case 'snow': { const s = falls(8, 4, 2); return one('#eef4ff', s.x, s.y, 0.9, i % 5 === 0 ? 2 : 1); }
    case 'rain': { const s = falls(110, 0, -22); return one('#b9d3ea', s.x, s.y, 0.4, 1, 5); }
    case 'embers': { const s = falls(-13, 5); return one(['#ffd98a', '#f39a2b', '#e8551c'][Math.floor(t * 3 + i) % 3]!, s.x, s.y, 0.35 + 0.65 * Math.min(1, Math.max(0, s.y / 70))); }
    case 'dust': { const s = falls(-1.6, 6, 1); return one('#fff1d0', s.x, s.y, 0.25 + 0.25 * Math.sin(t * 0.9 + i * 2)); }
    case 'stars': { const k = 0.5 + 0.5 * Math.sin(t * (0.8 + r) + i * 2.4); return one('#fff6d8', p * PIC.w, q * 44, 0.15 + 0.85 * k * k, r > 0.8 && k > 0.8 ? 2 : 1); }
    case 'steam': { const k = round(q + t * (0.09 + 0.06 * r), 1); const s = Math.round(3 + 9 * k); return one('#eef0f4', p * PIC.w + 6 * Math.sin(k * 5 + i) - s / 2, PIC.h - k * 84, 0.24 * Math.sin(Math.PI * k), s, Math.round(s * 0.7)); }
    case 'bubbles': { const s = falls(-10, 3); return one('#cdeff5', s.x, s.y, 0.65, i % 4 === 0 ? 3 : 2); }
    case 'fireflies': { const k = Math.sin(t * (0.9 + r) + i * 1.9); return one('#e6f58a', p * 124 + 8 * Math.sin(t * 0.5 + i) + 6, 30 + q * 56 + 6 * Math.sin(t * 0.7 + i * 1.7), Math.max(0, k), i % 4 === 0 ? 2 : 1); }
  }
}
/** Lights breathe: how strong a lamp is after `t` seconds, 0 to 1, each in its own time. */
export const glow = (i: number, t: number): number => 0.72 + 0.2 * Math.sin(t * 1.5 + i * 2.1) + 0.08 * Math.sin(t * 5.3 + i);
/** Whoever stands there breathes: half pixels higher, from 0 to 2, in steps. */
export const breath = (i: number, t: number): number => Math.round(1 + Math.sin(t * 1.9 + i * 1.3));

/** What the wind, the water or the fire of a picture sounds like (BOOK_SOUNDS in fx/synth.ts). */
export const HEARD: Partial<Record<Drift, 'air-wind' | 'air-rain' | 'air-fire' | 'air-steam' | 'air-water' | 'air-night'>> = {
  leaves: 'air-wind', snow: 'air-wind', petals: 'air-wind', rain: 'air-rain', embers: 'air-fire', steam: 'air-steam', bubbles: 'air-water', stars: 'air-night', fireflies: 'air-night',
};

// ---- words -------------------------------------------------------------------------------------
export const SHELF = {
  title: 'Two books',
  /** Later, when somebody comes back to them. */
  again: 'The books',
  about: 'Which one shall be read? The whole game will look like the book you open. You can change that at any time in Settings.',
  /** Only for those who had come some way in the old story. */
  anew: 'The tale has been written anew, so it begins again for everybody. What you had unlocked is still yours.',
  lines: { medieval: 'A letter, an empty card, and a long way to the Jester.', clockwork: 'A telegram, a brass key, and a machine that is tired of losing.' },
  lost: 'That book could not be fetched. Check your connection and try again.',
} as const;
