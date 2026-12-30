// How the coin turns and falls (D-161). Everything here is a function of time, so that a test can look at any moment of it;
// the stage around it is cointoss.tsx, the picture of its two sides art/coin.ts.
//
// It is pressed down, flies up turning over, lands on its edge and spins there, slower and slower, like the last clicks of
// a wheel of fortune: at the end it stands on its edge, trembles, and either goes over to the next side or falls back to
// the one before. How it falls was decided before any of this; `way` only says how it gets there.
import type { CoinSide } from '@wizard/game-engine';
import { CODES, COIN, COLOURS, SIDES } from './art/coin.ts';
import { wornMetal } from './art/cover.ts';
import type { Metal } from './art/cover.ts';

/** What the coin is about to do. It is the same toss everywhere, for a draw and for Double or Nothing (D-182). */
export type Fall = { result: CoinSide; /** 0 to 3: over or back, and whether it leans the wrong way first. */ way: number; /** How far it was turned when it was tossed. */ from?: number };
/** `spin` around its height, `flip` head over heels, `lean` to a side; `high` above the table; `size` and `flat`: 1 is as it is. */
export type Pose = { spin: number; flip: number; lean: number; high: number; size: number; flat: number };

// Turning over it stays below three times a second; what is faster is a blur (below).
const PLAN = { press: 170, fly: 860, high: 78, turns: 1, roll: 1290, halves: 7, slow: 2.3, hang: 430, fall: 260 } as const;
/** So long after it has landed it touches the table again. */
export const HOP_MS = 260;
const smooth = (u: number) => u * u * (3 - 2 * u);
const clamp = (u: number) => Math.min(1, Math.max(0, u));

/** When it touches the table, from when it stands on its edge, and when it lies: from then on everybody can see how it fell. */
export const LANDS = PLAN.press + PLAN.fly;
export const HANGS = LANDS + PLAN.roll;
export const FALLEN = HANGS + PLAN.hang + PLAN.fall;

const overOf = (f: Fall) => (f.way & 1) === 1;
/** Which way it is turned when it lands, so that the right side is up at the end. */
function start(f: Fall): number {
  const halves = PLAN.halves - (overOf(f) ? 0 : 1);
  return (halves % 2 === 0) === (f.result === 'crown') ? 0 : Math.PI;
}
/** How far it has turned on the table by the share `u` of its rolling. */
const rolled = (u: number) => (PLAN.halves - 0.5) * Math.PI * (1 - (1 - u) ** PLAN.slow);

/** `t`: ms since it was tossed. */
export function poseAt(f: Fall, t: number): Pose {
  const p = PLAN;
  const still = { flip: 0, lean: 0, high: 0, size: 1, flat: 1 };
  const [lands, hangs] = [LANDS, HANGS];
  const from = f.from ?? 0;
  const first = start(f);
  if (t < lands) {
    const u = clamp((t - p.press) / p.fly);
    // Going up it also turns to the side it has to land with.
    const spin = from + (first + 2 * Math.PI * Math.ceil((from - first) / (2 * Math.PI)) - from) * smooth(Math.min(1, u / 0.35));
    if (t < p.press) return { ...still, spin, flat: 1 - 0.14 * Math.sin((Math.PI * t) / p.press) };
    return { ...still, spin, flip: 2 * Math.PI * p.turns * u, high: 4 * p.high * u * (1 - u) };
  }
  const edge = first + rolled(1);
  if (t < hangs) {
    const u = (t - lands) / p.roll;
    const s = t - lands;
    const hop = HOP_MS;
    const high = s < hop ? 42 * (s / hop) * (1 - s / hop) : s < hop * 1.45 ? 8 * ((s - hop) / (hop * 0.45)) * (1 - (s - hop) / (hop * 0.45)) : 0;
    return { ...still, spin: first + rolled(u), high, lean: 0.09 * Math.sin(s / 75) * u * (1 - u) * 4 };
  }
  const way = overOf(f) ? 1 : -1;
  const u = clamp((t - hangs) / p.hang);
  // Trembling on the edge; now and then it leans the wrong way first.
  const wrong = f.way & 2 ? -way * 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 2 : 0;
  const tremble = 0.05 * Math.sin((t - hangs) / 17) * (0.4 + u);
  const off = wrong + tremble + way * 0.12 * u ** 3;
  if (t < hangs + p.hang) return { ...still, spin: edge + off, lean: 0.045 * Math.sin((t - hangs) / 26) };
  const v = clamp((t - hangs - p.hang) / p.fall);
  const at = way * 0.12 + tremble * (1 - v);
  if (v < 1) return { ...still, spin: edge + at + (way * Math.PI / 2 - at) * v * v };
  // It is down: one hard knock, and it settles.
  const s = (t - FALLEN) / 1000;
  return { ...still, spin: edge + way * (Math.PI / 2 + 0.3 * Math.exp(-7 * s) * Math.sin(24 * s)), size: 1 + 0.17 * Math.exp(-6 * s) };
}
/** Waiting to be tossed, it turns slowly and shows both sides. */
export const idlePose = (t: number): Pose => ({ spin: t / 1100, flip: 0, lean: 0, high: 0, size: 1, flat: 1 });

/** Half turns in a second. */
export function speedAt(f: Fall, t: number): number {
  const [a, b] = [poseAt(f, t - 4), poseAt(f, t + 4)];
  return Math.max(Math.abs(b.spin - a.spin), Math.abs(b.flip - a.flip)) / Math.PI / 0.008;
}
const faceOf = (spin: number): CoinSide => (Math.cos(spin) >= 0 ? 'crown' : 'cap');
/** The side that is up while it hardly turns any more, or null. */
export function sideAt(f: Fall, t: number): CoinSide | null {
  if (t < LANDS) return null;
  if (t >= FALLEN) return f.result;
  return speedAt(f, t) < 3 ? faceOf(poseAt(f, t).spin) : null;
}
/** The moments (ms) at which it goes over its edge, for the clicks. */
export function clicks(): number[] {
  const p = PLAN;
  return Array.from({ length: p.halves - 1 }, (_, k) => LANDS + p.roll * (1 - (1 - (k + 0.5) / (p.halves - 0.5)) ** (1 / p.slow)));
}

// ---- the picture ------------------------------------------------------------------------------------
const R = 27;
const THICK = 6;
type Texture = Uint8ClampedArray; // COIN x COIN, RGBA
let faces: Record<CoinSide, Texture> | null = null;
let made: Metal | null = null;
/** The gold of the picture, from dark to light. Another metal (D-197) takes its place, step by step. */
const GOLD: Metal = ['#5e3014', '#a3621b', '#dc9b2a', '#f8d050', '#fff2b0'];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
function texture(px: string, metal: Metal): Texture {
  const out = new Uint8ClampedArray(COIN * COIN * 4);
  let at = 0;
  let run = 0;
  for (const ch of px) {
    if (ch >= '0' && ch <= '9') { run = run * 10 + Number(ch); continue; }
    const its = COLOURS[CODES.indexOf(ch) - 1];
    const colour = metal[GOLD.indexOf(its!)] ?? its;
    for (let n = run || 1; n > 0; n--, at++) if (colour) out.set([...rgb(colour), 255], at * 4);
    run = 0;
  }
  return out;
}
/** Both sides of the coin you have chosen, or of this one. */
export function sides(metal: Metal | null = wornMetal()): Record<CoinSide, Texture> {
  if (faces && made === metal) return faces;
  made = metal;
  RIM = rim(metal ?? GOLD);
  return (faces = { crown: texture(SIDES.crown, metal ?? GOLD), cap: texture(SIDES.cap, metal ?? GOLD) });
}

/** The milled edge, light and dark, above and below; and the dark line around it. */
const rim = (m: Metal) => [m[3], m[2], m[2], m[1], '#1d1622'].flatMap(rgb);
let RIM = rim(GOLD);

/** Adds the coin to `sum` (four numbers a pixel, colours times how solid they are), its lowest point at (cx, ground). */
function add(sum: Float32Array, w: number, h: number, cx: number, ground: number, q: Pose, part: number): void {
  const [cf, sf, cl, sl] = [Math.cos(q.flip), Math.sin(q.flip), Math.cos(q.lean), Math.sin(q.lean)];
  let [ct, st] = [Math.cos(q.spin), Math.sin(q.spin)];
  if (Math.abs(ct * cf) < 0.04) { ct = Math.abs(ct) < 0.05 ? (ct < 0 ? -0.05 : 0.05) : ct; st = Math.sign(st || 1) * Math.sqrt(1 - ct * ct); }
  const c2 = Math.abs(cf) < 0.05 ? (cf < 0 ? -0.05 : 0.05) : cf; // never quite as thin as a line
  // Its own axes on the screen (x to the right, y down, z towards you): across (u), down (v), and out of the crown (n).
  const u0 = ct * cl; const u1 = ct * sl;
  const v0 = sf * st * cl - c2 * sl; const v1 = sf * st * sl + c2 * cl;
  const n0 = c2 * st * cl + sf * sl; const n1 = c2 * st * sl - sf * cl; const n2 = c2 * ct;
  const det = u0 * v1 - v0 * u1;
  const front = det >= 0 ? 1 : -1;
  const lit = 0.74 + 0.4 * front * (n0 * -0.45 + n1 * -0.6 + n2 * 0.66);
  const tex = sides()[front > 0 ? 'crown' : 'cap'];
  // What one unit of its thickness is worth across and down.
  const ca = (n0 * v1 - n1 * v0) / det; const cb = (u0 * n1 - u1 * n0) / det; const cc = ca * ca + cb * cb;
  const half = THICK / 2;
  const r2 = (R + 0.5) ** 2;
  const cy = ground - (R + 0.5) * q.size * q.flat - q.high;
  const reach = Math.ceil((R + half) * q.size) + 1;
  const gleam = 46 * st * front;
  for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(h, cy + reach); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(w, cx + reach); x++) {
    const px = (x + 0.5 - cx) / q.size;
    const py = (y + 0.5 - cy) / q.size / q.flat;
    const a = (px * v1 - py * v0) / det; const b = (u0 * py - u1 * px) / det;
    const fa = a - front * half * ca; const fb = b - front * half * cb;
    let red = 0; let green = 0; let blue = 0; let light = 0;
    if (fa * fa + fb * fb <= r2) {
      const tx = Math.min(COIN - 1, Math.max(0, Math.floor(front * fa + COIN / 2)));
      const ty = Math.min(COIN - 1, Math.max(0, Math.floor(fb + COIN / 2)));
      const at = (ty * COIN + tx) * 4;
      if (tex[at + 3]) {
        red = tex[at]!; green = tex[at + 1]!; blue = tex[at + 2]!;
        light = lit + (Math.abs((px - py) * 0.707 - gleam) < 3.2 ? 0.22 : 0);
      }
    }
    if (!light) {
      // Beside the face: where the edge begins there, seen from the front.
      const ac = a * ca + b * cb;
      const root = ac * ac - cc * (a * a + b * b - r2);
      if (root < 0 || cc < 1e-9) continue; // exactly from the front there is no edge to be seen
      const k = (ac + front * Math.sqrt(root)) / cc;
      if (Math.abs(k) > half) continue;
      const ea = a - k * ca; const eb = b - k * cb;
      const tone = (half - Math.abs(k) < 0.45 ? 4 : (Math.floor((Math.atan2(eb, ea) / Math.PI + 1) * 22) & 1) + (py > R * 0.45 ? 2 : 0)) * 3;
      red = RIM[tone]!; green = RIM[tone + 1]!; blue = RIM[tone + 2]!; light = 0.95;
    }
    const i = (y * w + x) * 4;
    sum[i]! += Math.min(255, red * light) * part;
    sum[i + 1]! += Math.min(255, green * light) * part;
    sum[i + 2]! += Math.min(255, blue * light) * part;
    sum[i + 3]! += 255 * part;
  }
}

/** Above this many half turns a second it is a blur, as a real one is, so that nothing flickers (D-102). */
const BLUR = 3.2;
/** The coin as it is at `t`, in the pixels of `img`. `fall` null: it waits. */
export function drawCoin(img: ImageData, cx: number, ground: number, fall: Fall | null, t: number): void {
  const { width: w, height: h, data } = img;
  const sum = new Float32Array(w * h * 4);
  const speed = fall ? speedAt(fall, t) : 0;
  // How long the picture was open: at full speed exactly one half turn.
  const open = fall && t > PLAN.press && t < FALLEN ? (1000 / Math.max(speed, BLUR)) * clamp((speed - BLUR) / 2.5) : 0;
  const shots = open < 6 ? 1 : 9;
  for (let k = 0; k < shots; k++) {
    const at = t + (shots === 1 ? 0 : (k / shots - 0.5) * open);
    const q = fall ? poseAt(fall, at) : idlePose(t);
    // Its place is that of the moment, only its turning is a blur.
    if (fall && shots > 1) q.high = poseAt(fall, t).high;
    add(sum, w, h, cx, ground, q, 1 / shots);
  }
  for (let i = 0; i < data.length; i += 4) {
    const a = sum[i + 3]!;
    if (a <= 0) { data[i + 3] = 0; continue; }
    for (let c = 0; c < 3; c++) data[i + c] = (sum[i + c]! * 255) / a;
    data[i + 3] = a;
  }
}

/** What it lies on: a round top of dark oak with a brass edge, seen from the side. */
export const TOP = { w: 150, h: 34 } as const;
export function tablePixels(): Texture {
  const out = new Uint8ClampedArray(TOP.w * TOP.h * 4);
  const oval = (half: number, high: number, y0: number, colour: (x: number, y: number) => string) => {
    for (let y = -high; y <= high; y++) {
      const w = Math.round(half * Math.sqrt(1 - (y / (high + 0.5)) ** 2));
      for (let x = -w; x < w; x++) out.set([...rgb(colour(x, y)), 255], ((y0 + y) * TOP.w + TOP.w / 2 + x) * 4);
    }
  };
  oval(74, 13, 20, () => '#0b0710');
  oval(72, 12, 18, (x) => (x < -30 ? '#a3621b' : x < 36 ? '#7a4716' : '#4c2a12'));
  oval(72, 12, 14, (x, y) => (x + y * 2 < -44 ? '#f8d050' : x < 30 ? '#dc9b2a' : '#a3621b'));
  oval(69, 10, 14, () => '#241018');
  // Light falls on the middle, in steps with a few loose pixels between them; darker lines are the grain.
  const oak = ['#6d4630', '#5b3a2a', '#4a2e24', '#3a231e', '#2d1a19'];
  oval(68, 9, 14, (x, y) => {
    const far = Math.hypot(x / 68, y / 9) * 4.4 + ((x + y) & 1 ? 0.22 : -0.22);
    return (y + 40) % 5 === 0 && (x * 7 + y * 13) % 23 > 4 ? '#2d1a19' : oak[Math.min(4, Math.max(0, Math.floor(far)))]!;
  });
  return out;
}
