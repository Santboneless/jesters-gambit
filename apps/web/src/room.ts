// A small painter for the room behind the table (D-090): everything is put down as "material and brightness", lamps add
// their light at the end, and only then it becomes colours, in big pixels. So wall, floor and table share one light.
// A look brings its room (Room) and its table (TableLook); the same painting paints the few parts that move, frame by frame.
import type { Grid } from './art/data.ts';

type RGB = readonly [number, number, number];
/** Colours of a material, dark to light. */
export type Ramp = readonly string[];
export type Lamp = { x: number; y: number; /** How far it reaches. */ r: number; power: number; cool?: true };
/** Where things are, in big pixels of the picture. */
export type Stage = {
  W: number; H: number;
  /** The table: middle, half width, half height. */
  x: number; y: number; a: number; b: number;
  /** The table's far edge. */
  far: number;
  /** Where the back wall meets the floor (hidden behind the table in the middle). */
  foot: number;
  /** Lines that lead away from you meet here, high above the picture. */
  horizon: number;
  /** Where the light falls on the table. */
  focus: number;
};
/** A part of the picture that moves: painted once per frame when the scene is built, then only swapped. */
export type Live = { x: number; y: number; w: number; h: number; frames: number; /** How long a frame stays. */ ms: number; /** Flames: any other frame next, not the following one. */ jumpy?: true };
export type Room = {
  ramps: Record<string, Ramp>;
  /** Light everywhere, before the lamps. */
  ambient: number;
  /** The colour of the warm lamps' light: red, green, blue. */
  warm: RGB;
  lamps: (s: Stage) => Lamp[];
  /** Wall, floor and what stands there. `t` runs from 0 to 1 through the frames of a moving part. */
  paint: (p: Pix, s: Stage, t: number) => void;
  live?: (s: Stage) => Live[];
};

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Always the same "chance" for the same spot. */
export const chance = (x: number, y = 0): number => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
export const wrap = (v: number, n: number): number => ((v % n) + n) % n;

/** The picture (or, for a moving part, a window of it: what falls outside is not painted). */
export class Pix {
  readonly mat: Uint8Array;
  readonly tone: Float32Array;
  /** 1: shines by itself, the lamps don't change it. */
  readonly own: Uint8Array;
  private readonly ids = new Map<string, number>();
  private readonly ramps: RGB[][] = [];
  readonly x0: number; readonly y0: number; readonly w: number; readonly h: number;
  constructor(x0: number, y0: number, w: number, h: number, ramps: Record<string, Ramp>) {
    this.x0 = x0; this.y0 = y0; this.w = w; this.h = h;
    this.mat = new Uint8Array(w * h);
    this.tone = new Float32Array(w * h);
    this.own = new Uint8Array(w * h);
    for (const [name, r] of Object.entries(ramps)) {
      this.ids.set(name, this.ramps.length);
      this.ramps.push(r.map(rgb));
    }
  }
  put(x: number, y: number, m: string, tone: number, own = false) {
    const i = Math.floor(x) - this.x0;
    const j = Math.floor(y) - this.y0;
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    const at = j * this.w + i;
    this.mat[at] = this.ids.get(m)!;
    this.tone[at] = tone;
    this.own[at] = own ? 1 : 0;
  }
  /** Darker or lighter, whatever is there. */
  add(x: number, y: number, d: number) {
    const i = Math.floor(x) - this.x0;
    const j = Math.floor(y) - this.y0;
    if (i >= 0 && j >= 0 && i < this.w && j < this.h && !this.own[j * this.w + i]) this.tone[j * this.w + i]! += d;
  }
  /** Every pixel of a box that is in the picture; `f` gives a tone, or null to leave it alone. */
  each(x0: number, y0: number, x1: number, y1: number, m: string, f: (x: number, y: number) => number | null, own = false) {
    const id = this.ids.get(m)!;
    const o = own ? 1 : 0;
    const xa = Math.max(this.x0, Math.round(x0));
    const xb = Math.min(this.x0 + this.w, Math.round(x1));
    for (let y = Math.max(this.y0, Math.round(y0)); y < Math.min(this.y0 + this.h, Math.round(y1)); y++) {
      for (let x = xa; x < xb; x++) {
        const t = f(x, y);
        if (t === null) continue;
        const at = (y - this.y0) * this.w + x - this.x0;
        this.mat[at] = id;
        this.tone[at] = t;
        this.own[at] = o;
      }
    }
  }
  rect(x: number, y: number, w: number, h: number, m: string, tone: number, own = false) { this.each(x, y, x + w, y + h, m, () => tone, own); }
  /** A box with a light upper left and a dark lower right edge, outlined. */
  block(x: number, y: number, w: number, h: number, m: string, tone: number) {
    x = Math.round(x); y = Math.round(y);
    this.each(x, y, x + w, y + h, m, (i, j) => (i === x || j === y || i === x + w - 1 || j === y + h - 1 ? 0 : i === x + 1 || j === y + 1 ? tone + 1 : i === x + w - 2 || j === y + h - 2 ? tone - 1 : tone));
  }
  disc(cx: number, cy: number, r: number, m: string, f: number | ((dx: number, dy: number, d: number) => number | null), own = false) {
    this.each(cx - r - 1, cy - r - 1, cx + r + 2, cy + r + 2, m, (x, y) => {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      return d > r ? null : typeof f === 'number' ? f : f(dx, dy, d);
    }, own);
  }
  /** A small drawing: one letter per pixel, `key` says what each letter is. */
  stamp(x: number, y: number, rows: readonly string[], key: Record<string, readonly [string, number, true?]>) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => { const k = key[ch]; if (k) this.put(x + i, y + j, k[0], k[1], !!k[2]); }));
  }
  /** Turns on the lamps. */
  develop(room: Pick<Room, 'ambient' | 'warm'>, lamps: readonly Lamp[]): ImageData {
    const img = new ImageData(this.w, this.h);
    const [wr, wg, wb] = room.warm;
    for (let j = 0; j < this.h; j++) {
      const y = j + this.y0;
      for (let i = 0; i < this.w; i++) {
        const x = i + this.x0;
        const at = j * this.w + i;
        const ramp = this.ramps[this.mat[at]!]!;
        const dither = BAYER[(y & 3) * 4 + (x & 3)]!;
        let tone = this.tone[at]!;
        let hot = 0;
        let cold = 0;
        if (!this.own[at]) {
          tone += room.ambient;
          for (const l of lamps) {
            const d = Math.hypot(x - l.x, (y - l.y) * 1.12) / l.r;
            if (d >= 1) continue;
            const k = (1 - d) * (1 - d) * l.power;
            tone += k;
            if (l.cool) cold += k; else hot += k;
          }
        }
        // Mostly flat steps, a narrow band of dither between two of them: calm behind the cards.
        const step = Math.max(0, Math.min(ramp.length - 1, Math.floor(tone + 0.5 + (dither - 0.5) * 0.62)));
        const c = ramp[step]!;
        const q = (v: number) => Math.min(4, Math.floor(v * 2.6 + 0.5 + (dither - 0.5) * 0.7)) / 4;
        const h = Math.max(0, q(hot));
        const f = Math.max(0, q(cold)) * (1 - h);
        img.data[at * 4] = c[0] * (1 + (wr - 1) * h - 0.22 * f);
        img.data[at * 4 + 1] = c[1] * (1 + (wg - 1) * h - 0.04 * f);
        img.data[at * 4 + 2] = c[2] * (1 + (wb - 1) * h + 0.2 * f);
        img.data[at * 4 + 3] = 255;
      }
    }
    return img;
  }
}

// ---- things that every room can use -------------------------------------------------------------

/** Stones or bricks in rows, each a little different, with a lit upper edge. */
export function masonry(p: Pix, x0: number, y0: number, x1: number, y1: number, m: string, bw: number, bh: number, tone: number, rough = 0.7) {
  p.each(x0, y0, x1, y1, m, (x, y) => {
    const row = Math.floor(y / bh);
    const off = row % 2 ? bw / 2 : 0;
    const col = Math.floor((x + off) / bw);
    const i = wrap(x + off, bw);
    const j = wrap(y, bh);
    if (j < 1 || i < 1) return tone - 1.25;
    return tone + (chance(col, row) - 0.5) * rough + (j < 2 ? 0.45 : j >= bh - 1 ? -0.3 : 0);
  });
}
/** How tall a window (or a banner) is: it grows with the wall. */
export const tall = (s: Stage, least: number): number => Math.round(Math.max(least, Math.min(least * 1.7, s.foot * 0.72)));
/** The floor, seen in the same perspective as the table: `f` gets places on it (`u` across, `v` away from you). */
export function ground(p: Pix, s: Stage, m: string, f: (u: number, v: number, x: number, y: number, fine: number) => number) {
  const deep = s.y - s.horizon;
  const flat = s.b / s.a;
  p.each(0, s.foot, s.W, s.H, m, (x, y) => {
    const z = y + 0.5 - s.horizon;
    return f(((x + 0.5 - s.x) * deep) / z / 20, (-deep * deep) / z / (20 * flat), x, y, deep / z / 20);
  });
}
/** Where a point of the picture lies on the table or on something round below it: 1 is the edge. */
export const round = (s: Stage, x: number, y: number, size = 1, down = 0): number => Math.hypot((x + 0.5 - s.x) / (s.a * size), (y + 0.5 - s.y - down) / (s.b * size));

// ---- the table ------------------------------------------------------------------------------------

export type TableLook = {
  cloth: Ramp;
  /** Felt, or leather quilted in diamonds with a stud at every crossing. */
  weave: 'felt' | 'quilt';
  /** The stitched line and the emblem in the middle. */
  thread: string;
  rim: Ramp;
  studs: readonly [string, string];
  room: Room;
};
const INK = '#17111b';

function table(p: Pix, s: Stage, look: TableLook, emblem: Grid) {
  const thick = Math.max(3, s.b * 0.055);
  // Its shadow on the floor, and the side of the board below the edge.
  p.each(s.x - s.a * 1.2, s.y - s.b, s.x + s.a * 1.2, s.H, '~ink', (x, y) => {
    const r = round(s, x, y, 1.05, thick * 2.4);
    if (r < 1.1 && round(s, x, y) > 1) p.add(x, y, r < 1 ? -2.2 : -2.2 * ((1.1 - r) / 0.1));
    return null;
  });
  p.each(s.x - s.a - 1, s.y - s.b, s.x + s.a + 1, s.H, '~rim', (x, y) => {
    if (round(s, x, y) <= 1) return null;
    const r = round(s, x, y, 1, thick);
    if (r > 1) return null;
    return round(s, x, y, 1, thick - 1) > 1 ? -9 : 0.35 + (round(s, x, y, 1, thick * 0.45) > 1 ? -0.5 : 0.25);
  });
  const ew = Math.max(...emblem.map((r) => r.length));
  const eh = emblem.length;
  const deep = s.y - s.horizon;
  const flat = s.b / s.a;
  const cell = 20;
  const along = (y: number) => (-deep * deep) / (y + 0.5 - s.horizon) / (cell * flat);
  const mid = along(s.focus);
  const cells = Math.min(4.4, (s.a * 0.62) / cell);
  const high = 1.35 * Math.min(1, 0.6 / flat); // so that the emblem looks right on a round and on a flat table
  const band = Math.max(3.4, 0.05 * s.b) / s.b;
  p.each(s.x - s.a - 1, s.y - s.b - 1, s.x + s.a + 1, s.H, '~cloth', (x, y) => {
    const dx = (x + 0.5 - s.x) / s.a;
    const dy = (y + 0.5 - s.y) / s.b;
    const r = Math.hypot(dx, dy);
    if (r > 1) return null;
    if (r > 1 - band) {
      const k = (1 - r) / band;
      const turn = Math.atan2(dy, dx);
      const n = 40;
      const a = wrap((turn * n) / (2 * Math.PI), 1) - 0.5;
      const knob = Math.hypot((a * 2 * Math.PI * s.a) / n, (k - 0.5) * band * s.b) < Math.max(1.05, band * s.b * 0.16);
      if (k < 0.14 || k > 0.9) p.put(x, y, '~ink', 0);
      else if (knob) p.put(x, y, '~stud', k > 0.5 ? 1 : 0);
      else p.put(x, y, '~rim', (dy < 0 ? 2.2 - Math.abs(k - 0.7) * 3.4 : 1.9 - Math.abs(k - 0.32) * 3.2) + chance(Math.floor(turn * 34), Math.floor(k * 4)) * 0.5);
      return null;
    }
    const z = y + 0.5 - s.horizon;
    const u = ((x + 0.5 - s.x) * deep) / z / cell;
    const v = along(y);
    const gone = r / (1 - band);
    // Under the rim it is dark; the light falls on the middle.
    let tone = 2.75 - 2.05 * Math.hypot(dx * 0.9, (y - s.focus) / s.b) ** 1.6;
    if (gone > 0.965) tone -= 1.5;
    let mark = '';
    if (look.weave === 'felt') tone += chance(Math.floor(u * 8), Math.floor(v * 8)) > 0.86 ? 0.55 : 0;
    else {
      const a = wrap((u + v) * 0.62, 1);
      const b = wrap((u - v) * 0.62, 1);
      const da = Math.min(a, 1 - a);
      const db = Math.min(b, 1 - b);
      const fine = deep / z / cell;
      if (Math.max(da, db) < Math.max(0.05, fine * 0.62)) mark = a < 0.5 ? 'hi' : 'lo';
      else if (Math.min(da, db) < Math.max(0.026, fine * 0.5)) tone -= 1;
      else tone += (0.5 - Math.max(a, 1 - b)) * 0.7 + 0.12;
    }
    const sign = emblem[Math.floor(((v - mid) / (cells * high) + 0.5) * eh)]?.[Math.floor((u / cells + 0.5) * ew)];
    if (sign && sign !== '.') { tone += sign === 'K' ? -0.8 : 0.85; mark = ''; }
    if (mark) p.put(x, y, '~rim', tone * 0.7 + (mark === 'hi' ? 0.6 : 0));
    else if (Math.abs(gone - 0.885) < 0.6 / s.b && wrap(Math.atan2(dy, dx) * 34, 1) < 0.62) p.put(x, y, '~thread', 0);
    else return tone;
    return null;
  });
}

/** Everything, or the window `box` of it at time `t` of its movement. */
export function paintScene(s: Stage, look: TableLook, emblem: Grid, box: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: s.W, h: s.H }, t = 0): ImageData {
  const { room } = look;
  const p = new Pix(box.x, box.y, box.w, box.h, { ...room.ramps, '~ink': [INK], '~cloth': look.cloth, '~rim': look.rim, '~stud': look.studs, '~thread': [look.thread] });
  room.paint(p, s, t);
  // The top bar's paper throws a little shadow.
  for (let y = 0; y < 5; y++) for (let x = 0; x < s.W; x++) p.add(x, y, y / 4 - 1.5);
  table(p, s, look, emblem);
  return p.develop(room, room.lamps(s));
}
export function stageOf(W: number, H: number, t: { x: number; y: number; a: number; b: number }, focus: number): Stage {
  const far = t.y - t.b;
  return { W, H, ...t, far, focus, horizon: t.y - t.b * 2.1, foot: Math.round(Math.max(far + t.b * 0.4, 16)) };
}
