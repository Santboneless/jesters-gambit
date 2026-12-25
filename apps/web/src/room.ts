// A small painter for the room behind the table (D-092, D-095). Table and room are seen by one eye: stageOf() works out from
// the table's ellipse where that eye is, and everything has a place in metres. So the floor runs away from you, things get
// smaller with distance, and lamps shine from where they hang. Things are put down as "material and brightness", the lamps
// and the haze of the distance come at the end, and only then it becomes colours, in big pixels.
// A look brings its room (Room) and its table (TableLook); the same painting paints the few parts that move, frame by frame.
import type { Grid } from './art/data.ts';

type RGB = readonly [number, number, number];
/** Colours of a material, dark to light. */
export type Ramp = readonly string[];
/** A lamp, in metres: `x` to the right of you, `y` above the floor, `z` away from you; `r` is how far it reaches. */
export type Lamp = { x: number; y: number; z: number; r: number; power: number; cool?: true; /** A glow in the air around it, this many metres wide. */ halo?: number };
/** Where things are, in big pixels of the picture; and the eye that sees them, in metres. */
export type Stage = {
  W: number; H: number;
  /** The table: middle, half width, half height. */
  x: number; y: number; a: number; b: number;
  /** Where the light falls on the table. */
  focus: number;
  /** The height of the eye in the picture: lines that lead away from you meet there, in the middle. */
  horizon: number;
  /** How big a thing of one metre looks one metre away. */
  f: number;
  /** The eye above the floor, and how far away the middle of the table is. */
  eye: number; mid: number;
};
/** The table in the room: half its width and its height, in metres. */
export const R = 1.5;
export const TOP = 0.75;
/** A part of the picture that moves: painted once per frame when the scene is built, then only swapped. */
export type Live = { x: number; y: number; w: number; h: number; frames: number; /** How long a frame stays. */ ms: number; /** Flames: any other frame next, not the following one. */ jumpy?: true };
export type Room = {
  ramps: Record<string, Ramp>;
  /** Light everywhere, before the lamps. */
  ambient: number;
  /** The colour of the warm lamps' light: red, green, blue. */
  warm: RGB;
  /** The colour of the distance, where it begins and is thickest (metres), and how thick it gets (0 to 1). */
  haze: { colour: string; from: number; to: number; most: number };
  lamps: (s: Stage) => Lamp[];
  /** More light (cool, or warm if negative) at a place, for example the moon through the windows. */
  cast?: (x: number, y: number, z: number, side: number) => number;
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
/** Math.hypot, only much faster. */
export const dist = (a: number, b: number): number => Math.sqrt(a * a + b * b);
const ease = (v: number): number => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };

/** What a surface looks like at a place on it (metres). A skin may change the brush's material and shine for its pixel. */
export type Skin = (u: number, v: number, q: Brush) => number | null;
/** `fu`, `fv`: how much of the surface one pixel shows, along `u` and `v`; a pattern finer than that is left out. */
export type Brush = { m: string; own: boolean; fu: number; fv: number };
/** Which way a surface looks: to the viewer, up, to the right, to the left, down. */
export const FRONT = 0, UP = 1, RIGHT = 2, LEFT = 3, DOWN = 4;

/** The picture (or, for a moving part, a window of it: what falls outside is not painted). */
export class Pix {
  readonly mat: Uint8Array;
  readonly tone: Float32Array;
  /** 1: shines by itself, the lamps don't change it. */
  readonly own: Uint8Array;
  /** How far away it is; what is nearer stays in front. */
  readonly z: Float32Array;
  readonly side: Uint8Array;
  /** Flat drawings (put, disc) stand at this distance; 0 is the table, in front of everything. */
  depth = 0;
  private readonly ids = new Map<string, number>();
  /** The colours of all materials in one row, and where each material's begin. */
  private readonly colours: RGB[] = [];
  private readonly first: number[] = [0];
  readonly x0: number; readonly y0: number; readonly w: number; readonly h: number; readonly s: Stage;
  constructor(s: Stage, x0: number, y0: number, w: number, h: number, ramps: Record<string, Ramp>) {
    this.s = s; this.x0 = x0; this.y0 = y0; this.w = w; this.h = h;
    this.mat = new Uint8Array(w * h);
    this.tone = new Float32Array(w * h);
    this.own = new Uint8Array(w * h);
    this.side = new Uint8Array(w * h);
    this.z = new Float32Array(w * h).fill(1e6);
    for (const [name, r] of Object.entries(ramps)) {
      this.ids.set(name, this.first.length - 1);
      this.colours.push(...r.map(rgb));
      this.first.push(this.colours.length);
    }
  }
  /** One big pixel. */
  put(x: number, y: number, m: string, tone: number, own = false) {
    const i = Math.floor(x) - this.x0;
    const j = Math.floor(y) - this.y0;
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    this.set(j * this.w + i, this.ids.get(m)!, tone, own, this.depth, FRONT);
  }
  private set(at: number, id: number, tone: number, own: boolean, z: number, side: number) {
    if (this.z[at]! < z) return;
    this.mat[at] = id;
    this.tone[at] = tone;
    this.own[at] = own ? 1 : 0;
    this.z[at] = z;
    this.side[at] = side;
  }
  /** Something round and flat, in big pixels; `f` gives a tone for a place seen from its middle, or null to leave it alone. */
  disc(cx: number, cy: number, r: number, m: string, f: (dx: number, dy: number, d: number) => number | null, own = false) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = dist(dx, dy);
      const tone = d > r ? null : f(dx, dy, d);
      if (tone !== null) this.put(x, y, m, tone, own);
    }
  }

  // ---- things with a place in the room (metres) ---------------------------------------------------
  /**
   * Anything that a line of sight can hit: `hit` gets the line's direction (`dx` to the right and `dy` down, per metre away)
   * and answers with a distance (null: missed); `look` then says what is there.
   */
  trace(box: readonly [number, number, number, number], m: string, hit: (dx: number, dy: number) => number | null, look: (x: number, y: number, z: number, q: Brush) => number | null, side: number | (() => number)) {
    const { s } = this;
    const q: Brush = { m, own: false, fu: 0, fv: 0 };
    const id = this.ids.get(m)!;
    for (let j = Math.max(this.y0, Math.floor(box[1])); j < Math.min(this.y0 + this.h, Math.ceil(box[3])); j++) {
      const dy = (j + 0.5 - s.horizon) / s.f;
      for (let i = Math.max(this.x0, Math.floor(box[0])); i < Math.min(this.x0 + this.w, Math.ceil(box[2])); i++) {
        const at = (j - this.y0) * this.w + i - this.x0;
        const was = this.z[at]!;
        if (was === 0) continue; // the table
        const dx = (i + 0.5 - s.x) / s.f;
        const z = hit(dx, dy);
        if (z === null || z <= 0 || z > was) continue;
        q.m = m; q.own = false;
        const tone = look(dx * z, s.eye - dy * z, z, q);
        if (tone !== null) this.set(at, q.m === m ? id : this.ids.get(q.m)!, tone, q.own, z, typeof side === 'number' ? side : side());
      }
    }
  }
  /** Floor and walls: `wide` from the middle to a side wall, `deep` to the back wall. The ceiling is out of sight. */
  hall(o: { wide: number; deep: number; floor: [string, Skin]; left: [string, Skin]; right: [string, Skin]; back: [string, Skin] }) {
    const { s } = this;
    const q: Brush = { m: '', own: false, fu: 0.5, fv: 0.5 };
    let last = '';
    let id = 0;
    for (let j = 0, at = 0; j < this.h; j++) {
      const dy = (j + this.y0 + 0.5 - s.horizon) / s.f;
      const down = dy > 0 ? s.eye / dy : 1e6;
      for (let i = 0; i < this.w; i++, at++) {
        if (this.z[at] === 0) continue; // the table
        const dx = (i + this.x0 + 0.5 - s.x) / s.f;
        const across = o.wide / Math.abs(dx);
        const z = Math.min(down, across, o.deep);
        const side = z === down ? UP : z === o.deep ? FRONT : dx < 0 ? RIGHT : LEFT;
        const what = side === UP ? o.floor : side === FRONT ? o.back : side === RIGHT ? o.left : o.right;
        q.m = what[0]; q.own = false;
        q.fu = q.fv = z / s.f;
        if (side === UP) q.fv *= z / s.eye;
        else if (side !== FRONT) q.fu *= z / o.wide;
        const y = s.eye - dy * z;
        // Where the floor meets a wall it is a little darker.
        const corner = side === UP ? Math.max(0, 0.6 - Math.min(o.wide - Math.abs(dx * z), o.deep - z)) : Math.max(0, 0.3 - y);
        const tone = what[1](side === UP || side === FRONT ? dx * z : z, side === UP ? z : y, q) ?? 0;
        if (q.m !== last) id = this.ids.get(last = q.m)!;
        this.mat[at] = id;
        this.tone[at] = tone - corner * 1.2;
        this.own[at] = q.own ? 1 : 0;
        this.z[at] = z;
        this.side[at] = side;
      }
    }
  }
  /** The pixels of the table (`rim`: beside it, down from its widest place). */
  oval(m: string, rim: number, f: (x: number, y: number) => number | null) {
    const { s } = this;
    const id = this.ids.get(m)!;
    for (let y = Math.max(this.y0, Math.floor(rim ? s.y : s.y - s.b)); y < this.y0 + this.h; y++) {
      const v = (y + 0.5 - s.y) / s.b;
      const half = Math.abs(v) < 1 ? s.a * Math.sqrt(1 - v * v) : 0;
      const from = Math.max(this.x0, Math.floor(s.x - (rim ? s.a + rim : half)));
      const to = Math.min(this.x0 + this.w, Math.ceil(s.x + (rim ? s.a + rim : half)));
      if (!rim && !half) continue;
      for (let x = from; x < to; x++) {
        if (rim && Math.abs(x + 0.5 - s.x) < half) { x = Math.floor(s.x + half - 0.5); continue; }
        const t = f(x, y);
        if (t !== null) this.set((y - this.y0) * this.w + x - this.x0, id, t, false, 0, UP);
      }
    }
  }
  /** A box standing anywhere. The skin gets metres from its left (or near), lower edge. */
  crate(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: string, skin: (u: number, v: number, q: Brush, face: number) => number | null) {
    const { s } = this;
    let face = FRONT;
    const xs = [x0 / z0, x1 / z0, x0 / z1, x1 / z1].map((v) => s.x + v * s.f);
    const ys = [y0, y1].flatMap((y) => [(s.eye - y) / z0, (s.eye - y) / z1]).map((v) => s.horizon + v * s.f);
    const flank = x0 > 0 ? x0 : x1 < 0 ? x1 : null;
    this.trace([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], m, (dx, dy) => {
      let x = dx * z0;
      let y = s.eye - dy * z0;
      if (x >= x0 && x < x1 && y >= y0 && y < y1) { face = FRONT; return z0; }
      if (flank !== null) {
        const z = flank / dx;
        y = s.eye - dy * z;
        if (z >= z0 && z < z1 && y >= y0 && y < y1) { face = flank === x0 ? LEFT : RIGHT; return z; }
      }
      const lid = y1 < s.eye ? y1 : y0 > s.eye ? y0 : null;
      if (lid !== null) {
        const z = (s.eye - lid) / dy;
        x = dx * z;
        if (z >= z0 && z < z1 && x >= x0 && x < x1) { face = lid === y1 ? UP : DOWN; return z; }
      }
      return null;
    }, (x, y, z, q) => {
      q.fu = face === LEFT || face === RIGHT ? (z * z) / (s.f * Math.abs(x)) : z / s.f;
      q.fv = face === UP || face === DOWN ? (z * z) / (s.f * Math.abs(s.eye - y)) : z / s.f;
      return skin(face === LEFT || face === RIGHT ? z - z0 : x - x0, face === UP || face === DOWN ? z - z0 : y - y0, q, face);
    }, () => face);
  }
  /** A round post: `u` runs from -1 (its left edge) to 1. */
  post(cx: number, cz: number, r: number, y0: number, y1: number, m: string, skin: Skin) {
    const { s } = this;
    const near = cz - r;
    const half = (r / near) * s.f * 1.3 + 1;
    const mid = s.x + (cx / cz) * s.f;
    this.trace([mid - half, s.horizon + ((s.eye - y1) / near) * s.f - 1, mid + half, s.horizon + ((s.eye - y0) / near) * s.f + 1], m, (dx, dy) => {
      const A = dx * dx + 1;
      const B = dx * cx + cz;
      const D = B * B - A * (cx * cx + cz * cz - r * r);
      if (D < 0) return null;
      const z = (B - Math.sqrt(D)) / A;
      const y = s.eye - dy * z;
      return y >= y0 && y < y1 ? z : null;
    }, (x, y, z, q) => { q.fv = z / s.f; return skin((x * cz - cx * z) / dist(cx, cz) / r, y, q); }, FRONT);
  }
  /** A pipe running away from you: `u` is the distance, `v` runs from -1 (below) to 1 (above). */
  pipe(cx: number, cy: number, r: number, z0: number, z1: number, m: string, skin: Skin) {
    const { s } = this;
    const xs = [z0, z1].flatMap((z) => [s.x + ((cx - r) / z) * s.f, s.x + ((cx + r) / z) * s.f]);
    const ys = [z0, z1].flatMap((z) => [s.horizon + ((s.eye - cy - r) / z) * s.f, s.horizon + ((s.eye - cy + r) / z) * s.f]);
    const h = cy - s.eye;
    this.trace([Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1], m, (dx, dy) => {
      const A = dx * dx + dy * dy;
      const B = dx * cx - dy * h;
      const D = B * B - A * (cx * cx + h * h - r * r);
      if (D < 0) return null;
      const z = (B - Math.sqrt(D)) / A;
      return z >= z0 && z < z1 ? z : null;
    }, (_x, y, z, q) => skin(z, (y - cy) / r, q), FRONT);
  }

  /** The lamps' light at a place (x, y, z) on a surface that looks to `side`: [warm, cool]. */
  private light(lamps: readonly Lamp[], X: number, Y: number, Z: number, side: number, out: [number, number]) {
    out[0] = out[1] = 0;
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i]!;
      const lx = l.x - X;
      const ly = l.y - Y;
      const lz = l.z - Z;
      const far = Math.sqrt(lx * lx + ly * ly + lz * lz);
      if (far >= l.r) continue;
      const d = 1 - far / l.r;
      // A surface that looks away from the lamp gets less.
      const face = (side === UP ? ly : side === RIGHT ? lx : side === LEFT ? -lx : side === DOWN ? -ly : -lz) / (far + 0.01);
      let k = d * d * l.power * (0.62 + 0.38 * face);
      if (Y < TOP - 0.02 && l.y > TOP) { // the table's shadow
        const c = (TOP - Y) / ly;
        const q = dist(X + lx * c, Z + lz * c - this.s.mid) / R;
        if (q < 1.12) k *= ease((q - 0.9) / 0.22) * 0.94 + 0.06;
      }
      out[l.cool ? 1 : 0] += k;
    }
  }
  /** Turns on the lamps. */
  develop(room: Pick<Room, 'ambient' | 'warm' | 'haze' | 'cast'>, lamps: readonly Lamp[]): ImageData {
    const { s } = this;
    const img = new ImageData(this.w, this.h);
    const px = new Uint32Array(img.data.buffer);
    const { warm, haze } = room;
    const fog = rgb(haze.colour);
    /** A colour in warm and cool light, behind this much haze; as a pixel. Every mixture is worked out once. */
    const mix = (c: RGB, hot: number, cold: number, far: number): number => {
      const [r, g, b] = [-0.22, -0.04, 0.2].map((cool, i) => Math.min(255, c[i]! * (1 + (warm[i]! - 1) * hot + cool * cold) * (1 - far) + fog[i]! * far)) as [number, number, number];
      return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    };
    const seen = new Uint32Array(this.colours.length * 5 * 5 * 9);
    const glow = lamps.filter((l) => l.halo).map((l) => { const [x, y] = spot(s, l.x, l.y, l.z); return { x, y, r: (l.halo! / l.z) * s.f, z: l.z, cool: l.cool }; });
    const lit: [number, number] = [0, 0];
    const { mat, own, side, colours, first } = this;
    const { ambient, cast } = room;
    // Light changes slowly: worked out for every second pixel along a row, on the table for every fourth.
    for (let j = 0, at = 0; j < this.h; j++) {
      const y = j + this.y0;
      const dy = (y + 0.5 - s.horizon) / s.f;
      const flat = Math.max(s.mid - R, Math.min(s.mid + R, (s.eye - TOP) / Math.max(0.01, dy)));
      let last = -1;
      for (let i = 0; i < this.w; i++, at++) {
        const x = i + this.x0;
        const z = this.z[at]!;
        let tone = this.tone[at]!;
        let hot = 0;
        let cold = 0;
        let thick = 0;
        if (z === 0) { // the table
          const block = -2 - (x >> 2);
          if (last !== block) { last = block; this.light(lamps, ((((x >> 2) << 2) + 2 - s.x) / s.f) * flat, TOP, flat, UP, lit); }
          hot = lit[0]; cold = lit[1];
          tone += ambient + hot + cold;
        } else {
          thick = z < haze.from ? 0 : haze.most * ease((z - haze.from) / (haze.to - haze.from));
          if (!own[at]) {
            const X = ((x + 0.5 - s.x) / s.f) * z;
            const Y = s.eye - dy * z;
            const block = (x >> 1) * 8 + side[at]!;
            if (last !== block) { last = block; this.light(lamps, X, Y, z, side[at]!, lit); }
            hot = lit[0]; cold = lit[1];
            const k = cast ? cast(X, Y, z, side[at]!) : 0;
            if (k > 0) cold += k; else hot -= k;
            tone += ambient + hot + cold;
            // Under the table and close round it: hardly any light gets there.
            if (Y < TOP && z < s.mid + R * 1.4) {
              const q = dist(X, z - s.mid) / R;
              if (q < 1.4) tone -= 1.5 * (1 - ease((q - 0.85) / 0.55));
            }
          }
          for (let n = 0; n < glow.length; n++) {
            const g = glow[n]!;
            if (z < g.z - 1) continue;
            const d = 1 - dist(x - g.x, y - g.y) / g.r;
            if (d <= 0) continue;
            const k = d * d;
            if (!own[at]) tone += k * 1.1;
            if (g.cool) cold += k * 0.6; else hot += k * 0.8;
            thick *= 1 - k * 0.6;
          }
        }
        // Mostly flat steps, a narrow band of dither between two of them: calm behind the cards.
        const from = first[mat[at]!]!;
        const dither = BAYER[(y & 3) * 4 + (x & 3)]! - 0.5;
        const c = Math.max(from, Math.min(first[mat[at]! + 1]! - 1, from + Math.floor(tone + 0.5 + dither * 0.62)));
        const h = Math.max(0, Math.min(4, Math.floor(hot * 2.6 + 0.5 + dither * 0.7)));
        const f = Math.max(0, Math.min(4, Math.floor(cold * 2.6 + 0.5 + dither * 0.7)));
        const a = Math.max(0, Math.floor(thick * 8 + 0.5 + dither * 0.7));
        const known = ((c * 5 + h) * 5 + f) * 9 + a;
        px[at] = seen[known] ||= mix(colours[c]!, h / 4, (f / 4) * (1 - h / 4), a / 8);
      }
    }
    return img;
  }
}

// ---- things that every room can use -------------------------------------------------------------

/** Where a place in the room is in the picture. */
export const spot = (s: Stage, x: number, y: number, z: number): [number, number] => [s.x + (x / z) * s.f, s.horizon + ((s.eye - y) / z) * s.f];
/** Stones or bricks in rows (metres), each a little different, with a lit upper edge. From far away only the rows are left, then nothing. */
export const masonry = (bw: number, bh: number, tone: number, rough = 0.7): Skin => (u, v, q) => {
  const row = Math.floor(v / bh);
  const off = row % 2 ? bw / 2 : 0;
  const j = wrap(v, bh);
  const rows = sharp(q.fv, bh);
  const cols = sharp(q.fu, bw) * rows;
  if (rows > 0.2 && j < Math.max(0.02, q.fv)) return tone - 1.1 * rows;
  if (cols > 0.2 && wrap(u + off, bw) < Math.max(0.02, q.fu)) return tone - 1.1 * cols;
  return tone + (chance(Math.floor((u + off) / bw), row) - 0.5) * rough * (0.3 + 0.7 * cols) + (j > bh - Math.max(0.03, q.fv) ? 0.45 * rows : 0);
};
/** How much of a pattern of this size is left when a pixel shows that much of it: 1 all, 0 nothing. */
export const sharp = (fine: number, size: number): number => Math.max(0, Math.min(1, 1.6 - (fine * 3.4) / size));
/** Square slabs or plates on the floor, light and dark in turn: their lines all run to the same point far away. */
export const tiles = (n: number, tone: number): Skin => (u, v, q) => {
  const i = Math.floor(u / n + 0.5);
  const j = Math.floor(v / n);
  const rows = sharp(q.fv, n);
  if (wrap(u + n / 2, n) < Math.max(0.025, q.fu * 0.9)) return tone - 0.8 * sharp(q.fu, n) * (0.4 + 0.6 * rows);
  if (wrap(v, n) < Math.max(0.025, q.fv * 0.9)) return tone - 0.8 * rows;
  return tone + (((i + j) & 1 ? 0.4 : -0.3) + (chance(i, j) - 0.5) * 0.45) * rows;
};

// ---- the table ------------------------------------------------------------------------------------

export type TableLook = {
  cloth: Ramp;
  /** Felt, or leather quilted in diamonds with a stud at every crossing; the others belong to cloths that players earn (D-133). */
  weave: 'felt' | 'quilt' | 'stars' | 'waves' | 'damask';
  /** The stitched line and the emblem in the middle. */
  thread: string;
  rim: Ramp;
  studs: readonly [string, string];
  room: Room;
};
const INK = '#17111b';

/** Woven patterns: how much lighter or darker the cloth is here; 'thread': a stitch. `fine`: how much of the pattern one pixel shows. */
const WEAVES: Record<Exclude<TableLook['weave'], 'felt' | 'quilt'>, (u: number, v: number, fine: number) => number | 'thread'> = {
  // Few stars, far apart, small and large.
  stars: (u, v, fine) => {
    const n = 1.15;
    const i = Math.floor(u / n);
    const j = Math.floor(v / n);
    const kind = chance(i, j);
    if (kind < 0.35) return 0;
    const x = Math.abs(wrap(u, n) - n * (0.3 + 0.4 * chance(i + 40, j)));
    const y = Math.abs(wrap(v, n) - n * (0.3 + 0.4 * chance(i, j + 40)));
    const near = fine * 0.5;
    const long = kind > 0.85 ? fine * 2.5 : kind > 0.65 ? fine * 1.5 : near;
    if (x <= near && y <= near) return kind > 0.65 ? 'thread' : 1.6;
    return (x <= near && y <= long) || (y <= near && x <= long) ? 1.3 : 0;
  },
  // Round waves in rows, each before the one behind it.
  waves: (u, v, fine) => {
    const r = 0.95;
    for (let j = Math.floor(v / (r / 2)) + 2; j >= v / (r / 2) - 1; j--) {
      const x = wrap(u + (j % 2 ? r : 0), 2 * r) - r;
      const d = dist(x, v - (j * r) / 2) / r;
      if (d > 1) continue;
      const line = Math.max(0.07, (fine / r) * 0.55);
      return d > 1 - 2 * line ? 0.75 : Math.abs(d - 0.64) < line || Math.abs(d - 0.3) < line ? 0.4 : -0.2;
    }
    return 0;
  },
  // Diamonds with a flower of four leaves in each, as if woven in with the same thread.
  damask: (u, v, fine) => {
    const a = wrap((u + v) * 0.62, 1);
    const b = wrap((u - v) * 0.62, 1);
    if (Math.min(a, 1 - a, b, 1 - b) < Math.max(0.03, fine * 0.4)) return -0.65;
    const x = Math.abs(a - 0.5);
    const y = Math.abs(b - 0.5);
    return dist(x - 0.13, y - 0.13) < 0.1 ? 0.75 : x < 0.05 && y < 0.05 ? -0.4 : 0;
  },
};

function table(p: Pix, s: Stage, look: TableLook, emblem: Grid) {
  // The side of the board below its edge, where you can see it.
  const thick = 0.055;
  p.oval('~rim', 2, (x, y) => {
    const dx = (x + 0.5 - s.x) / s.f;
    const A = dx * dx + 1;
    const D = s.mid * s.mid - A * (s.mid * s.mid - R * R);
    if (D < 0) return null;
    const z = (s.mid - Math.sqrt(D)) / A;
    const v = (TOP - s.eye + ((y + 0.5 - s.horizon) / s.f) * z) / thick;
    if (v < 0 || v > 1) return null;
    // Its left side looks to the fire.
    return v > 1 - z / s.f / thick ? -9 : (v < 0.18 ? -0.8 : v < 0.5 ? 0.5 : -0.4) - dx * 0.35;
  });
  const ew = Math.max(...emblem.map((r) => r.length));
  const eh = emblem.length;
  // The weave keeps a milder perspective of its own, so that emblem and diamonds stay easy to read.
  const deep = s.b * 2.1;
  const top = s.y - deep;
  const flat = s.b / s.a;
  const cell = 20;
  const along = (y: number) => (-deep * deep) / (y + 0.5 - top) / (cell * flat);
  const mid = along(s.focus);
  const cells = Math.min(4.4, (s.a * 0.62) / cell);
  const high = 1.35 * Math.min(1, 0.6 / flat); // so that the emblem looks right on a round and on a flat table
  const band = Math.max(3.4, 0.05 * s.b) / s.b;
  p.oval('~cloth', 0, (x, y) => {
    const dx = (x + 0.5 - s.x) / s.a;
    const dy = (y + 0.5 - s.y) / s.b;
    const r = dist(dx, dy);
    if (r > 1) return null;
    if (r > 1 - band) {
      const k = (1 - r) / band;
      const turn = Math.atan2(dy, dx);
      const n = 40;
      const a = wrap((turn * n) / (2 * Math.PI), 1) - 0.5;
      const knob = dist((a * 2 * Math.PI * s.a) / n, (k - 0.5) * band * s.b) < Math.max(1.05, band * s.b * 0.16);
      if (k < 0.14 || k > 0.9) p.put(x, y, '~ink', 0);
      else if (knob) p.put(x, y, '~stud', k > 0.5 ? 1 : 0);
      else p.put(x, y, '~rim', (dy < 0 ? 2.2 - Math.abs(k - 0.7) * 3.4 : 1.9 - Math.abs(k - 0.32) * 3.2) + chance(Math.floor(turn * 34), Math.floor(k * 4)) * 0.5);
      return null;
    }
    const z = y + 0.5 - top;
    const u = ((x + 0.5 - s.x) * deep) / z / cell;
    const v = along(y);
    const gone = r / (1 - band);
    // Under the rim it is dark; the light falls on the middle.
    let tone = 2.75 - 2.05 * dist(dx * 0.9, (y - s.focus) / s.b) ** 1.6;
    if (gone > 0.965) tone -= 1.5;
    let mark = '';
    if (look.weave === 'felt') tone += chance(Math.floor(u * 8), Math.floor(v * 8)) > 0.86 ? 0.55 : 0;
    else if (look.weave !== 'quilt') {
      const woven = WEAVES[look.weave](u, v, deep / z / cell);
      if (woven === 'thread') mark = 'thread';
      else tone += woven;
    } else {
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
    if (mark === 'thread') p.put(x, y, '~thread', 0);
    else if (mark) p.put(x, y, '~rim', tone * 0.7 + (mark === 'hi' ? 0.6 : 0));
    else if (Math.abs(gone - 0.885) < 0.6 / s.b && wrap(Math.atan2(dy, dx) * 34, 1) < 0.62) p.put(x, y, '~thread', 0);
    else return tone;
    return null;
  });
}

/** Everything, or the window `box` of it at time `t` of its movement. */
export function paintScene(s: Stage, look: TableLook, emblem: Grid, box: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: s.W, h: s.H }, t = 0): ImageData {
  const { room } = look;
  const p = new Pix(s, box.x, box.y, box.w, box.h, { ...room.ramps, '~ink': [INK], '~cloth': look.cloth, '~rim': look.rim, '~stud': look.studs, '~thread': [look.thread] });
  // The table first: what it hides is not painted at all.
  table(p, s, look, emblem);
  p.depth = 1;
  room.paint(p, s, t);
  return p.develop(room, room.lamps(s));
}
/**
 * The table's ellipse is a round table, seen by an eye that is `K` half heights above its middle in the picture: that says
 * where the eye is. The nearer to 1, the lower and closer you sit, and the faster things get small.
 */
export const K = 1.17;
export function stageOf(W: number, H: number, t: { x: number; y: number; a: number; b: number }, focus: number, k = K): Stage {
  const w = Math.sqrt(k * k - 1);
  return { W, H, ...t, focus, horizon: t.y - t.b * k, f: t.a * w, eye: TOP + ((R * t.b) / t.a) * w, mid: R * k };
}
