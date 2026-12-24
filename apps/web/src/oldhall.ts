// The Old Kingdom's room (D-092, D-095): the castle's great hall at night, seen from your chair. A torch by the door and the
// hearth further back on the left, the moon in a row of windows on the right, a blue rug under the table. Places in metres:
// `x` to the right of you, `y` up, `z` away from you.
import { chance, dist, masonry, RIGHT, sharp, spot, tiles, UP, wrap } from './room.ts';
import type { Brush, Room, Skin, Stage, TableLook } from './room.ts';

const RAMPS = {
  stone: ['#120f1a', '#1c1826', '#282333', '#353042', '#443d51', '#565062', '#6c6474'],
  slab: ['#110f17', '#1a1721', '#25212d', '#322d3a', '#413b49', '#544d5b', '#6a626e'],
  wood: ['#130d0e', '#201514', '#30201b', '#432c22', '#583b2b', '#704c36', '#8a6145'],
  red: ['#1c0b13', '#33111b', '#4d1a22', '#672529', '#813533', '#9b4b40'],
  blue: ['#0f1326', '#182040', '#232f58', '#314170', '#445689', '#5d6fa0'],
  gold: ['#2c1b12', '#54361b', '#805527', '#ab7a35', '#d2a24c', '#efcd7c'],
  iron: ['#0d0c13', '#191822', '#282733', '#3b3a48', '#555463'],
  sky: ['#0e1230', '#151b40', '#1f2753', '#2d3868', '#41507f', '#c9d2ea'],
  fire: ['#6a1a16', '#b63a1a', '#e87722', '#f9b93e', '#ffedA0'],
};
const WIDE = 7, DEEP = 17;
const DOOR = 4.9;
/** Its middle, half its width, how far it stands out of the wall. */
const HEARTH = { z: 9.2, w: 1.45, out: 0.7 };
const FACE = -WIDE + HEARTH.out;
const WINDOWS = [4.7, 6.8, 8.9, 11, 13.1, 15.2];
const SILL = 0.95, LINTEL = 2.6;
/** The moon is a direction, not a place: it stays where it is, whichever window it is seen through. */
const MOON = { x: 1.03, y: 0.1, r: 0.038 };

/** Inside a pointed arch: half as wide as `w`, from the sill to the top. */
const arch = (d: number, y: number, w: number, sill: number, top: number): boolean => {
  if (Math.abs(d) > w || y < sill || y > top) return false;
  const h = y - (top - w * 1.45);
  return h < 0 || dist(Math.abs(d) + w * 0.55, h) < w * 1.55;
};
const stones = masonry(0.7, 0.36, 2.1);
const bricks = masonry(0.5, 0.25, 2.6);
const slabs = tiles(0.9, 2.3);
const banner = (d: number, y: number, q: Brush): number | null => {
  if (Math.abs(d) > 0.45 || y < 0.8 + Math.abs(d) * 0.8) return null;
  q.m = Math.abs(d) > 0.29 && Math.abs(d) < 0.38 ? 'gold' : 'red';
  return 1.3 + Math.sin(d * 15) * 0.5;
};
const left: Skin = (z, y, q) => {
  const d = z - DOOR;
  if (arch(d, y, 0.62, 0, 2.3)) { // oak and iron
    if (Math.abs(y - 0.5) < 0.05 || Math.abs(y - 1.5) < 0.05) { q.m = 'iron'; return 1.4; }
    q.m = 'wood';
    return wrap(d, 0.21) < Math.max(0.02, q.fu) ? 0.4 : 1.4 + (chance(Math.floor(d / 0.21), 4) - 0.5) * 0.7;
  }
  if (arch(d, y, 0.82, 0, 2.5)) return 3.1 - (wrap(y, 0.36) < 0.05 ? 1 : 0);
  for (const c of [6.7, 12, 14, 16]) { const b = banner(z - c, y, q); if (b !== null) return b; }
  return stones(z, y, q);
};
const right = (s: Stage): Skin => (z, y, q) => {
  const d = z - WINDOWS[Math.max(0, Math.min(WINDOWS.length - 1, Math.round((z - WINDOWS[0]!) / 2.1)))]!;
  if (arch(d, y, 0.55, SILL, LINTEL)) {
    if (Math.abs(d) > 0.55 - Math.max(0.04, q.fu * 0.8) || wrap(y - SILL, 0.6) < Math.max(0.04, q.fv)) { q.m = 'iron'; return 0.6; }
    q.m = 'sky'; q.own = true;
    const mx = WIDE / z - MOON.x;
    const my = (y - s.eye) / z - MOON.y;
    const m = dist(mx, my);
    if (m < MOON.r && dist(mx - MOON.r * 0.45, my - MOON.r * 0.35) > MOON.r * 0.85) return 5;
    const lead = Math.min(wrap(d + y, 0.3), wrap(d - y, 0.3)) < Math.max(0.02, q.fu) ? 0.7 * sharp(q.fu, 0.3) : 0;
    return 0.7 + 1.6 * Math.max(0, 1 - (y - SILL) / 1.8) + Math.max(0, 1 - m / 0.3) - lead;
  }
  if (arch(d, y, 0.72, SILL - 0.13, LINTEL + 0.17)) return y < SILL ? 3.6 : 3;
  return stones(z, y, q);
};
const back: Skin = (x, y, q) => {
  for (const c of [-1.8, 0, 1.8]) {
    const top = c ? 2.9 : 3.5;
    if (arch(x - c, y, 0.6, 1, top)) {
      if (Math.abs(x - c) < 0.07 || wrap(y - 1, 0.7) < q.fv * 0.9) { q.m = 'iron'; return 1; }
      q.m = 'sky'; q.own = true;
      return 3.2 - (y - 1) * 0.5;
    }
    if (arch(x - c, y, 0.8, 0.85, top + 0.2)) return 3.6;
  }
  return stones(x, y, q);
};
/** Flames in the opening of the hearth; `d` from its middle, `y` above its floor. */
const flames = (d: number, y: number, t: number, q: Brush): number => {
  const a = t * 2 * Math.PI;
  const h = 1.15 * (1 - (d / 0.92) ** 2) * (0.74 + 0.16 * Math.sin(d * 9 + a) + 0.12 * Math.sin(d * 21 - a * 2));
  if (y > h) return 0.6;
  q.m = 'fire'; q.own = true;
  return 4.4 - (y / h) * 2.7 - Math.abs(d) * 1.4;
};
const hall: Room = {
  ramps: RAMPS, ambient: -1, warm: [1.38, 0.96, 0.66], haze: { colour: '#1c2347', from: 6, to: 18, most: 0.62 },
  lamps: (s) => [
    { x: -4.2, y: 2.9, z: 3.4, r: 8.6, power: 5.2 }, // a lamp that hangs over the way from the door to the table, above the picture
    { x: FACE + 0.6, y: 0.7, z: HEARTH.z, r: 8.5, power: 4.4, halo: 2 },
    { x: 0, y: 2.7, z: s.mid, r: 4.4, power: 2 },
    { x: 5.8, y: 2.6, z: 4.6, r: 7, power: 2.3, cool: true },
  ],
  cast: (x, y, z, side) => {
    if (side !== UP || y > 0.3) return 0;
    const d = WIDE - x;
    const at = z + d * 0.2;
    for (const c of WINDOWS) if (arch(at - c, d * 0.5, 0.55, SILL, LINTEL)) return Math.abs(at - c) < 0.04 ? 0.3 : 1.4;
    return 0;
  },
  paint: (p, s, t) => {
    p.hall({ wide: WIDE, deep: DEEP, left: ['stone', left], right: ['stone', right(s)], back: ['stone', back], floor: ['slab', (x, z, q) => {
      const r = dist(x, z - s.mid) / 2.9;
      if (r > 1) return slabs(x, z, q);
      q.m = r > 0.9 && r < 0.93 ? 'gold' : 'blue';
      return r < 0.9 ? 2.1 : r < 0.93 ? 1.1 : 1.5;
    }] });
    const { z, w } = HEARTH;
    p.crate(-WIDE, FACE, 0, 1.75, z - w, z + w, 'stone', (u, v, q, face) => {
      if (face !== RIGHT) return bricks(u, v, q);
      const d = u - w;
      if (arch(d, v, 0.9, 0, 1.45)) return flames(d, v, t, q);
      return arch(d, v, 1.08, 0, 1.62) ? 4 : bricks(u, v, q);
    });
    p.crate(-WIDE, FACE + 0.14, 1.75, 1.95, z - w - 0.14, z + w + 0.14, 'wood', (_u, v) => (v > 0.12 ? 3 : 2));
    p.crate(-WIDE, FACE - 0.15, 1.95, 9, z - w + 0.3, z + w - 0.3, 'stone', bricks);
    p.crate(FACE, FACE + 0.55, 0, 0.1, z - w - 0.1, z + w + 0.1, 'stone', (_u, _v, _q, face) => (face === UP ? 3.4 : 2));
  },
  live: (s) => {
    const [x0, y0] = spot(s, FACE, 1.45, HEARTH.z - 0.9);
    const [x1, y1] = spot(s, FACE, 0, HEARTH.z - 0.9);
    const [x2] = spot(s, FACE, 0, HEARTH.z + 0.9);
    return [{ x: Math.floor(Math.min(x0, x1)), y: Math.floor(y0), w: Math.ceil(x2 - x0) + 1, h: Math.ceil(y1 - y0) + 1, frames: 6, ms: 130, jumpy: true }];
  },
};
export const OLD_TABLE: TableLook = {
  cloth: ['#16281f', '#20382c', '#2b4a3a', '#375c47', '#447056', '#548465'], weave: 'felt', thread: '#a09350',
  rim: ['#24150e', '#432817', '#673f20', '#8b592c', '#b07c40', '#cfa05c'], studs: ['#a87428', '#f7d46a'],
  room: hall,
};
