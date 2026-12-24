// The Clockwork Court's room (D-092): the boiler room at dusk. A furnace on one side, on the other the boiler and a wheel
// that turns behind it, smoggy windows between them, a floor of riveted plates and grates.
import { chance, ground, masonry, round, tall, wrap } from '../../room.ts';
import type { Pix, Room, Stage, TableLook } from '../../room.ts';

const RAMPS = {
  brick: ['#150e15', '#23151b', '#351f23', '#492b2b', '#5e3a35', '#754b42', '#8d6151'],
  iron: ['#0e0f16', '#181a23', '#242732', '#323643', '#444957', '#5a606e', '#757c8a'],
  brass: ['#26150f', '#4a2b15', '#74491d', '#a06d2a', '#cb9640', '#efc668'],
  copper: ['#241115', '#421d1c', '#653026', '#8c4833', '#b46a48', '#d99468'],
  smog: ['#2a1b2d', '#432636', '#66383b', '#8f523f', '#b97748', '#dea55a'],
  fire: ['#5e1614', '#a83218', '#e06c1e', '#f7b03a', '#ffeaa0'],
  dial: ['#4a2f22', '#8a6234', '#c89c52', '#ecd08a', '#fff1c4'],
};

/** A cogwheel with `n` teeth, turned by `t` of one tooth. */
function gear(p: Pix, cx: number, cy: number, r: number, n: number, t: number, m: string, tone: number, spokes = 5) {
  const turn = (t * 2 * Math.PI) / n;
  p.disc(cx + 1.5, cy + 2.5, r, 'iron', () => null);
  p.disc(cx, cy, r + 0.5, m, (dx, dy, d) => {
    const a = Math.atan2(dy, dx) + turn;
    const tooth = wrap((a * n) / (2 * Math.PI), 1);
    const edge = tooth > 0.22 && tooth < 0.78 ? r : r - Math.max(2.5, r * 0.13);
    if (d > edge) return null;
    const lit = (-dx - dy) / (d + 0.1) * 0.55;
    if (d > edge - 1.1) return tone - 1.8 + lit;
    if (d > r * 0.66) return tone + lit + (Math.abs(d - r * 0.74) < 0.7 ? -0.9 : 0);
    if (d < r * 0.24) return d < r * 0.09 ? tone - 2.4 : tone + 0.5 + lit;
    const arm = Math.abs(wrap((a * spokes) / (2 * Math.PI), 1) - 0.5) * ((2 * Math.PI) / spokes) * d;
    return arm < Math.max(1.4, r * 0.075) ? tone - 0.1 : d > r * 0.63 ? tone - 1.5 : null;
  });
}
function pipeH(p: Pix, x0: number, x1: number, y: number, r: number, m: string, tone: number, joint = 38) {
  p.each(x0, y - r, x1, y + r + 1, m, (x, j) => {
    const k = (j - y) / r;
    const flange = wrap(x, joint) < 4;
    return (Math.abs(k) > 0.95 ? tone - 2.2 : tone + 0.9 - Math.abs(k + 0.35) * 1.7) + (flange ? (wrap(x, joint) % 3 === 0 ? -1.2 : 0.6) : 0);
  });
}
function pipeV(p: Pix, x: number, y0: number, y1: number, r: number, m: string, tone: number, joint = 26) {
  p.each(x - r, y0, x + r + 1, y1, m, (i, y) => {
    const k = (i - x) / r;
    return (Math.abs(k) > 0.95 ? tone - 2.2 : tone + 0.9 - Math.abs(k + 0.35) * 1.7) + (wrap(y, joint) < 4 ? (wrap(y, joint) % 3 === 0 ? -1.2 : 0.6) : 0);
  });
}
function gauge(p: Pix, cx: number, cy: number, r: number, at: number) {
  p.disc(cx, cy, r, 'brass', (dx, dy) => 3 - (dx + dy) / r);
  p.disc(cx, cy, r - 1.7, 'dial', (_x, _y, d) => (d > r - 2.6 ? 1 : 2.4), true);
  for (let i = 0; i < r - 2; i++) p.put(cx + Math.cos(at) * i, cy + Math.sin(at) * i, 'iron', 0);
}
function windowAt(p: Pix, cx: number, foot: number, hw: number, top: number, sill = 13) {
  const y0 = foot - top + hw * 0.6;
  const inside = (dx: number, dy: number, w: number) => Math.abs(dx) < w && (dy >= 0 || (dx / w) ** 2 + (dy / (w * 0.6)) ** 2 < 1);
  p.each(cx - hw - 3, y0 - hw, cx + hw + 4, foot - sill + 3, 'brick', (x, y) => {
    const dx = x + 0.5 - cx;
    if (y >= foot - sill) { p.put(x, y, 'iron', y === foot - sill ? 4 : 2); return null; }
    return inside(dx, y - y0, hw + 3) ? (wrap(y, 4) < 1 ? 1 : 3) : null;
  });
  p.each(cx - hw, y0 - hw, cx + hw, foot - sill, 'smog', (x, y) => {
    const dx = x + 0.5 - cx;
    const dy = y - y0;
    if (!inside(dx, dy, hw)) return null;
    if (!inside(dx, dy - 1.4, hw - 1.4) || Math.abs(dx) < 1 || wrap(y - y0, 12) < 1) { p.put(x, y, 'iron', 0.6); return null; }
    const k = (y - y0 + hw * 0.6) / (top - sill);
    // Roofs and chimneys against the evening.
    const roof = foot - sill - 7 - chance(Math.floor(x / 6), 5) * 7 - (chance(Math.floor(x / 3), 9) > 0.8 ? 6 : 0);
    if (y > roof) return 0.1;
    return 1.6 + k * 3.2 + (chance(Math.floor((x + y * 2) / 9), Math.floor(y / 4)) - 0.5) * 0.7;
  }, true);
}
const plates = (p: Pix, s: Stage, tone: number) => ground(p, s, 'iron', (u, v, _x, y, fine) => {
  const a = wrap(u, 3.2);
  const b = wrap(v, 3.2);
  const cell = chance(Math.floor(u / 3.2), Math.floor(v / 3.2));
  const dark = y < s.foot + 5 ? 0.9 : 0;
  if (a < Math.max(0.08, fine) || b < 0.12) return tone - 1.5 - dark;
  const ex = Math.min(a, 3.2 - a);
  const ey = Math.min(b, 3.2 - b);
  if (Math.hypot(ex - 0.34, (ey - 0.34) * 1.2) < 0.13) return tone + 1.3 - dark;
  // Some plates are grates: it is dark (and warm) below.
  if (cell > 0.8 && ex > 0.5 && ey > 0.5) return wrap(u * 2.6, 1) < 0.45 ? tone - 2 : tone + 0.2;
  return tone + (cell - 0.4) * 0.6 + (wrap(u + v, 0.5) < 0.09 && ex > 0.5 && ey > 0.5 ? 0.35 : 0) - dark;
});
const carpet = (p: Pix, s: Stage) => p.each(0, s.y - s.b * 1.2, s.W, s.H, 'brass', (x, y) => {
  const r = round(s, x, y, 1.17, s.b * 0.05);
  if (r > 1 || r < 0.93 || y < s.foot + 2) return null;
  const turn = Math.atan2((y - s.y) / s.b, (x - s.x) / s.a);
  return r > 0.985 || r < 0.943 ? 0.5 : wrap(turn * 12, 1) < 0.04 ? 0.3 : 1.4;
});

const places = (s: Stage) => {
  const x = Math.round(Math.max(28, s.x - s.a * 0.88));
  const r = Math.round(Math.min(27, Math.max(17, s.foot * 0.42)));
  return { fire: x, boiler: s.W - x, r, wheel: { x: s.W - x - 24 - Math.round(r * 0.62), y: s.foot - Math.round(r * 1.05) } };
};
const boilerRoom: Room = {
  ramps: RAMPS, ambient: -0.8, warm: [1.36, 0.96, 0.68],
  lamps: (s) => {
    const { fire, boiler } = places(s);
    return [{ x: fire, y: s.foot - 14, r: Math.max(140, s.W * 0.44), power: 3.1 }, { x: boiler - 60, y: s.foot - 34, r: 120, power: 1.5 }, { x: s.x, y: s.focus, r: s.a * 1.4, power: 1.35 }];
  },
  paint: (p, s, t) => {
    const f = s.foot;
    const { fire: x, boiler: q, r, wheel } = places(s);
    p.each(0, 0, s.W, f, 'iron', (i, y) => {
      const a = wrap(i, 34);
      const b = wrap(f - y, 26);
      if (a < 1 || b < 1) return 0.6;
      if ((a === 3 || a === 32) && wrap(b, 5) === 3) return 3.2;
      return 1.8 + (chance(Math.floor(i / 34), Math.floor((f - y) / 26)) - 0.5) * 0.6;
    });
    const win = tall(s, 45);
    for (let i = x + 52; i < s.x - 20; i += 42) windowAt(p, i, f, 14, win);
    for (let i = wheel.x - r - 20; i > s.x + 20; i -= 42) windowAt(p, i, f, 14, win);
    for (let i = x - 50; i > 12; i -= 42) windowAt(p, i, f, 14, win);
    for (let i = q + 50; i < s.W - 12; i += 42) windowAt(p, i, f, 14, win);
    pipeH(p, 0, s.W, 5, 3, 'copper', 1.7);
    pipeH(p, 0, s.W, 12, 1, 'brass', 1.6);
    plates(p, s, 2.1);
    carpet(p, s);
    // The furnace.
    p.block(x - 27, f - 46, 54, 50, 'iron', 2.8);
    for (let i = -24; i <= 24; i += 6) { p.put(x + i, f - 43, 'iron', 4.6); p.put(x + i, f, 'iron', 4.6); }
    p.disc(x, f - 20, 18, 'brass', (dx, dy, d) => (d > 14.5 ? 2.2 - (dx + dy) / 22 : null));
    p.disc(x, f - 20, 14.5, 'fire', (dx, dy, d) => (d > 13.4 ? 0 : 3.2 - d * 0.14 + dy * 0.1 + Math.sin(dx * 0.9 + t * 6.28) * 0.7 + Math.sin(dy * 0.8 - t * 6.28) * 0.5), true);
    p.each(x - 14, f - 35, x + 14, f - 5, 'iron', (i, j) => (Math.hypot(i - x, j - f + 20) < 14.5 && (wrap(i - x, 7) < 2 || wrap(j - f + 20, 11) < 2) ? 0.4 : null));
    for (const d of [-14, 14]) pipeV(p, x + d, 0, f - 46, 4, 'copper', 2.1);
    // The wheel turns behind the boiler.
    gear(p, wheel.x, wheel.y, r, 16, t, 'brass', 1.6, 6);
    p.each(q - 26, f - 52, q + 26, f + 4, 'copper', (i, j) => {
      const k = (i - q) / 26;
      if (j < f - 50 + 8 * k * k) return null;
      const hoop = wrap(j - f - 2, 18);
      return (Math.abs(k) > 0.96 ? 0 : 2.3 - Math.abs(k + 0.35) * 1.9) + (hoop < 3 ? (hoop === 1 && wrap(i - q, 5) === 0 ? 1.4 : 0.6) : hoop === 3 ? -0.7 : 0);
    });
    pipeV(p, q, 0, f - 50, 5, 'copper', 2.1);
    gauge(p, q, f - 27, 9, 5.1 + (t < 0.5 ? 0 : 0.22));
    for (const d of [-15, 15]) gauge(p, q + d, f - 9, 5, 3.9 - d * 0.02);
  },
  live: (s) => {
    const { fire, boiler, r, wheel } = places(s);
    const x = wheel.x - r - 1;
    const top = wheel.y - r - 1;
    return [
      { x: fire - 15, y: s.foot - 35, w: 30, h: 30, frames: 6, ms: 150 },
      { x, y: top, w: 2 * r + 3, h: 2 * r + 3, frames: 10, ms: 190 },
      { x: boiler - 7, y: s.foot - 34, w: 14, h: 14, frames: 2, ms: 900, jumpy: true },
    ];
  },
};

/** Green leather, quilted, in a rim of riveted brass. */
export const TABLE: TableLook = {
  cloth: ['#0f2221', '#17312e', '#1f423d', '#29544c', '#35685d', '#457d70'], weave: 'quilt', thread: '#b98a3a',
  rim: ['#2c170e', '#583316', '#8c591f', '#c08a30', '#e6b64c', '#fbdc88'], studs: ['#b5802a', '#ffe9a0'],
  room: boilerRoom,
};
