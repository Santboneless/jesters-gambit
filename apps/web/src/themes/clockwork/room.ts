// The Clockwork Court's room (D-092, D-095): the boiler hall at dusk, seen from your chair. A gas lamp by the iron door and a
// row of furnaces on the left, smoggy windows and the boiler on the right, a wheel that turns far back in the haze, and pipes
// that run along the walls into the distance. Places in metres: `x` to the right of you, `y` up, `z` away from you.
import { chance, dist, masonry, RIGHT, sharp, spot, tiles, UP, wrap } from '../../room.ts';
import type { Brush, Live, Pix, Room, Skin, Stage, TableLook } from '../../room.ts';

const RAMPS = {
  brick: ['#150e15', '#23151b', '#351f23', '#492b2b', '#5e3a35', '#754b42', '#8d6151'],
  iron: ['#0e0f16', '#181a23', '#242732', '#323643', '#444957', '#5a606e', '#757c8a'],
  brass: ['#26150f', '#4a2b15', '#74491d', '#a06d2a', '#cb9640', '#efc668'],
  copper: ['#241115', '#421d1c', '#653026', '#8c4833', '#b46a48', '#d99468'],
  smog: ['#2a1b2d', '#432636', '#66383b', '#8f523f', '#b97748', '#dea55a'],
  fire: ['#5e1614', '#a83218', '#e06c1e', '#f7b03a', '#ffeaa0'],
  dial: ['#4a2f22', '#8a6234', '#c89c52', '#ecd08a', '#fff1c4'],
  mat: ['#1a0f14', '#2b161a', '#401f20', '#582b27', '#713a30'],
};
const WIDE = 7, DEEP = 17;
const DOOR = 4.9;
/** The nearest furnace: its middle, half its width, how far it stands out of the wall; its round door's height and size. */
const FURNACE = { z: 9.1, w: 1.35, out: 0.8, y: 1.05, r: 0.74 };
const FACE = -WIDE + FURNACE.out;
/** More furnaces, further back. */
const ROW = [12.6, 15.2];
const WINDOWS = [4.7, 6.8, 8.9, 11, 13.1, 15.2];
const SILL = 0.95, LINTEL = 2.35;
const BOILER = { x: 5.5, z: 7.4, r: 1, h: 2.5 };
const WHEEL = { x: 2.9, y: 1.95, z: 14, r: 1.7 };

/** Inside a window with a flat arch. */
const arch = (d: number, y: number, w: number, sill: number, top: number): boolean => {
  if (Math.abs(d) > w || y < sill || y > top) return false;
  const h = y - (top - w * 0.55);
  return h < 0 || (d / w) ** 2 + (h / (w * 0.55)) ** 2 < 1;
};
const bricks = masonry(0.5, 0.22, 1.7);
const plain = tiles(0.9, 2.1);
/** Riveted plates; some of them are grates. */
const plates: Skin = (u, v, q) => {
  const tone = plain(u, v, q)!;
  const a = wrap(u + 0.45, 0.9);
  const b = wrap(v, 0.9);
  if (chance(Math.floor(u / 0.9 + 0.5) + 7, Math.floor(v / 0.9)) > 0.84 && q.fv < 0.05 && a > 0.16 && a < 0.76 && b > 0.12 && b < 0.8) return wrap(a, 0.15) < 0.07 ? tone - 1.3 * sharp(q.fu, 0.15) : tone;
  return q.fv < 0.03 && dist(Math.min(a, 0.9 - a) - 0.1, Math.min(b, 0.9 - b) - 0.1) < 0.035 ? tone + 1.2 : tone;
};
/** Roofs and chimneys against the evening; `c` makes every window's view another one. */
const dusk = (d: number, y: number, w: number, top: number, c: number, q: Brush): number => {
  if (Math.abs(d) > w - Math.max(0.045, q.fu * 0.8) || wrap(y - SILL, 0.5) < Math.max(0.04, q.fv)) { q.m = 'iron'; return 0.5; }
  q.m = 'smog'; q.own = true;
  const roof = SILL + 0.3 + chance(Math.floor((d + c * 3) / 0.3), 5) * 0.3 + (chance(Math.floor((d + c) / 0.16), 9) > 0.82 ? 0.3 : 0);
  return y < roof ? 0.1 : 2.6 - ((y - SILL) / (top - SILL)) * 1.6;
};
/** The round door of a furnace: `d` and `y` from its middle. */
const glow = (d: number, y: number, r: number, t: number, q: Brush): number | null => {
  const far = dist(d, y);
  if (far > r * 1.22) return null;
  if (far > r) { q.m = 'brass'; return 1.5 + y / r; }
  if (wrap(d + r * 0.08, r * 0.5) < Math.max(r * 0.12, q.fu * 0.7) || Math.abs(y) < r * 0.07) { q.m = 'iron'; return 0.4; }
  q.m = 'fire'; q.own = true;
  const a = t * 2 * Math.PI;
  return 2.9 - (far / r) * 1.4 - (y / r) * 0.8 + Math.sin(d * 9 + a) * 0.45 + Math.sin(y * 9 - a) * 0.4;
};
const left = (t: number): Skin => (z, y, q) => {
  const d = z - DOOR;
  if (Math.abs(d) < 0.8 && y < 2.45) { // the iron door
    q.m = 'iron';
    if (Math.abs(d) > 0.66 || y > 2.3) return 2.6;
    if (Math.abs(y - 0.55) < 0.05 || Math.abs(y - 1.75) < 0.05) return 2.2;
    if (dist(d - 0.1, y - 1.18) < 0.2) { q.m = 'brass'; return dist(d - 0.1, y - 1.18) < 0.13 && Math.min(Math.abs(d - 0.1), Math.abs(y - 1.18)) > 0.03 ? 0 : 0.8; }
    return wrap(d, 0.33) < q.fu ? 0.6 : 1.5;
  }
  for (const c of ROW) { const k = glow(z - c, y - 1, 0.62, t, q); if (k !== null) return q.m === 'brass' ? k - 0.8 : k; }
  return bricks(z, y, q);
};
const right: Skin = (z, y, q) => {
  const c = Math.max(0, Math.min(WINDOWS.length - 1, Math.round((z - WINDOWS[0]!) / 2.1)));
  const d = z - WINDOWS[c]!;
  if (arch(d, y, 0.65, SILL, LINTEL)) return dusk(d, y, 0.65, LINTEL, c, q);
  if (arch(d, y, 0.8, SILL - 0.12, LINTEL + 0.14)) return 3.2;
  return bricks(z, y, q);
};
const back: Skin = (x, y, q) => {
  for (const c of [-3.8, -1.9, 0]) {
    if (arch(x - c, y, 0.7, SILL, 3.1)) return dusk(x - c, y, 0.7, 3.1, c, q) + 0.4;
    if (arch(x - c, y, 0.9, 0.82, 3.3)) return 3.2;
  }
  return bricks(x, y, q);
};
/** Light on something round: `u` from -1 to 1 across it. */
const curve = (u: number, tone: number): number => tone + 0.8 - Math.abs(u + 0.35) * 1.7;
const tube = (tone: number, joint: number): Skin => (z, v, q) => curve(-v, tone) + (wrap(z, joint) < Math.max(0.14, q.fu) ? 0.7 : 0);
const column = (tone: number): Skin => (u) => curve(u, tone);

/** A cogwheel with `n` teeth, turned by `t` of one tooth. */
function gear(p: Pix, cx: number, cy: number, r: number, n: number, t: number, spokes: number) {
  p.disc(cx, cy, r + 0.5, 'brass', (dx, dy, d) => {
    const a = Math.atan2(dy, dx) + (t * 2 * Math.PI) / n;
    const tooth = wrap((a * n) / (2 * Math.PI), 1);
    if (d > (tooth > 0.22 && tooth < 0.78 ? r : r - Math.max(1.6, r * 0.13))) return null;
    const lit = 2.4 + ((-dx - dy) / (d + 0.1)) * 0.55;
    if (d > r * 0.66) return lit;
    if (d < r * 0.24) return d < r * 0.09 ? 0.4 : lit + 0.5;
    const arm = Math.abs(wrap((a * spokes) / (2 * Math.PI), 1) - 0.5) * ((2 * Math.PI) / spokes) * d;
    return arm < Math.max(0.9, r * 0.075) ? lit - 0.1 : null;
  });
}
function gauge(p: Pix, x: number, y: number, r: number, at: number) {
  p.disc(x, y, r, 'brass', (dx, dy) => 3 - (dx + dy) / r);
  p.disc(x, y, r - 1.3, 'dial', (_x, _y, d) => (d > r - 2.2 ? 1.4 : 2.4), true);
  for (let i = 0; i < r - 1.6; i++) p.put(x + Math.cos(at) * i, y + Math.sin(at) * i, 'iron', 0);
}
/** The big gauge on the boiler and the wheel, in big pixels: middle and radius. */
const dialAt = (s: Stage) => { const z = BOILER.z - BOILER.r; const [x, y] = spot(s, BOILER.x - 0.25, 1.62, z); return { x: Math.round(x), y: Math.round(y), r: Math.max(3.5, (0.36 / z) * s.f) }; };
const wheelAt = (s: Stage) => { const [x, y] = spot(s, WHEEL.x, WHEEL.y, WHEEL.z); return { x: Math.round(x), y: Math.round(y), r: (WHEEL.r / WHEEL.z) * s.f }; };

const boilerHall: Room = {
  ramps: RAMPS, ambient: -1, warm: [1.36, 0.96, 0.68], haze: { colour: '#3b222f', from: 6, to: 18, most: 0.6 },
  lamps: (s) => [
    { x: -4.2, y: 2.9, z: 3.4, r: 8.6, power: 5.2 }, // a gas lamp that hangs over the way from the door to the table, above the picture
    { x: FACE + 0.5, y: 1, z: FURNACE.z, r: 8.5, power: 4.6, halo: 2 },
    { x: 0, y: 2.7, z: s.mid, r: 4.4, power: 2.1 },
    { x: 5.8, y: 2.6, z: 4.6, r: 6, power: 1.4 },
  ],
  cast: (x, y, z, side) => {
    if (side !== UP || y > 0.3) return 0;
    const d = WIDE - x;
    const at = z + d * 0.2;
    for (const c of WINDOWS) if (arch(at - c, d * 0.5, 0.65, SILL, LINTEL)) return -1;
    return 0;
  },
  paint: (p, s, t) => {
    p.hall({ wide: WIDE, deep: DEEP, left: ['brick', left(t)], right: ['brick', right], back: ['brick', back], floor: ['iron', (x, z, q) => {
      const r = dist(x, z - s.mid) / 2.9;
      if (r > 1) return plates(x, z, q)! - 1.4 * Math.max(0, 1 - Math.max(0, dist(x - BOILER.x, z - BOILER.z) / BOILER.r - 1) / 0.4);
      q.m = r > 0.9 && r < 0.93 ? 'brass' : 'mat';
      return r < 0.9 ? 1.9 : r < 0.93 ? 0.9 : 1.3;
    }] });
    p.pipe(-WIDE + 0.2, 2.75, 0.13, 1, DEEP, 'copper', tube(1.9, 1.6));
    p.pipe(WIDE - 0.2, 0.4, 0.13, 1, DEEP, 'copper', tube(1.9, 1.6));
    p.pipe(WIDE - 0.15, 0.7, 0.07, 1, DEEP, 'brass', tube(1.5, 1.1));
    const { z, w, y, r } = FURNACE;
    p.crate(-WIDE, FACE, 0, 2.3, z - w, z + w, 'iron', (u, v, q, face) => {
      const k = face === RIGHT ? glow(u - w, v - y, r, t, q) : null;
      if (k !== null) return k;
      return v > 2.15 || v < 0.12 || (face === RIGHT && Math.abs(u - w) > w - 0.12) ? 3.4 : wrap(u, 0.55) < q.fu ? 1.6 : 2.5;
    });
    for (const d of [-0.7, 0.7]) p.post(-WIDE + 0.45, z + d, 0.18, 2.3, 9, 'copper', column(2.1));
    const b = BOILER;
    p.post(b.x, b.z, b.r, 0, b.h, 'copper', (u, v) => curve(u, 2) + (wrap(v, 0.62) < 0.09 ? 0.8 : wrap(v, 0.62) < 0.13 ? -0.7 : 0));
    p.post(b.x, b.z, 0.2, b.h, 9, 'copper', column(2.1));
    p.depth = b.z - b.r;
    const g = dialAt(s);
    gauge(p, g.x, g.y, g.r, 5.1 + (t < 0.5 ? 0 : 0.3));
    const [x2, y2] = spot(s, b.x - 0.35, 0.92, p.depth);
    gauge(p, Math.round(x2), Math.round(y2), g.r * 0.64, 3.9);
    p.depth = WHEEL.z;
    const wheel = wheelAt(s);
    gear(p, wheel.x, wheel.y, wheel.r, 14, t, 6);
  },
  live: (s) => {
    const round = (x: number, y: number, r: number): Pick<Live, 'x' | 'y' | 'w' | 'h'> => ({ x: Math.floor(x - r) - 1, y: Math.floor(y - r) - 1, w: Math.ceil(2 * r) + 3, h: Math.ceil(2 * r) + 3 });
    const [x0, y0] = spot(s, FACE, FURNACE.y + FURNACE.r, FURNACE.z - FURNACE.r);
    const [x1] = spot(s, FACE, 0, FURNACE.z + FURNACE.r);
    const [, y1] = spot(s, FACE, FURNACE.y - FURNACE.r, FURNACE.z - FURNACE.r);
    const wheel = wheelAt(s);
    const g = dialAt(s);
    return [
      { x: Math.floor(x0) - 1, y: Math.floor(y0) - 1, w: Math.ceil(x1 - x0) + 3, h: Math.ceil(y1 - y0) + 3, frames: 6, ms: 150 },
      { ...round(wheel.x, wheel.y, wheel.r), frames: 10, ms: 190 },
      { ...round(g.x, g.y, g.r), frames: 2, ms: 900, jumpy: true },
    ];
  },
};

/** Green leather, quilted, in a rim of riveted brass. */
export const TABLE: TableLook = {
  cloth: ['#0f2221', '#17312e', '#1f423d', '#29544c', '#35685d', '#457d70'], weave: 'quilt', thread: '#b98a3a',
  rim: ['#2c170e', '#583316', '#8c591f', '#c08a30', '#e6b64c', '#fbdc88'], studs: ['#b5802a', '#ffe9a0'],
  room: boilerHall,
};
