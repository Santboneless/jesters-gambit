// The Old Kingdom's room (D-090): the castle's hall at night, with a big hearth on one side and the moon in the windows on
// the other, banners between them, and a blue rug on the boards.
import { chance, ground, masonry, round, tall, wrap } from './room.ts';
import type { Pix, Room, Stage, TableLook } from './room.ts';

const RAMPS = {
  stone: ['#120f1a', '#1c1826', '#282333', '#353042', '#443d51', '#565062', '#6c6474'],
  wood: ['#130d0e', '#201514', '#30201b', '#432c22', '#583b2b', '#704c36', '#8a6145'],
  red: ['#1c0b13', '#33111b', '#4d1a22', '#672529', '#813533', '#9b4b40'],
  blue: ['#0f1326', '#182040', '#232f58', '#314170', '#445689', '#5d6fa0'],
  gold: ['#2c1b12', '#54361b', '#805527', '#ab7a35', '#d2a24c', '#efcd7c'],
  iron: ['#0d0c13', '#191822', '#282733', '#3b3a48', '#555463'],
  sky: ['#0e1230', '#151b40', '#1f2753', '#2d3868', '#41507f', '#c9d2ea'],
  fire: ['#6a1a16', '#b63a1a', '#e87722', '#f9b93e', '#ffedA0'],
};
const arch = (dx: number, dy: number, hw: number) => dy >= 0 || dx * dx + dy * dy * 1.1 < hw * hw;

function windowAt(p: Pix, cx: number, foot: number, hw: number, top: number, sill: number) {
  const y0 = foot - top + hw; // where the arch springs
  p.each(cx - hw - 4, y0 - hw - 5, cx + hw + 5, foot - sill + 4, 'stone', (x, y) => {
    const dx = x + 0.5 - cx;
    const dy = y - y0;
    if (y >= foot - sill) return y >= foot - sill + 3 || Math.abs(dx) > hw + 4 ? null : y === foot - sill ? 3.2 : 1.6;
    if (!arch(dx, dy, hw + 3.4) || Math.abs(dx) > hw + 3) return null;
    if (arch(dx, dy, hw) && Math.abs(dx) < hw) return null;
    return (dy < 0 ? wrap(Math.atan2(dy, dx) * 4.2, 1) : wrap(y, 6) / 6) < 0.17 ? 0.6 : dx < 0 ? 2.3 : 3;
  });
  p.each(cx - hw, y0 - hw - 1, cx + hw, foot - sill, 'sky', (x, y) => {
    const dx = x + 0.5 - cx;
    const dy = y - y0;
    if (!arch(dx, dy, hw) || Math.abs(dx) >= hw) return null;
    if (Math.abs(dx) < 1 || wrap(y - y0, 10) < 1) { p.put(x, y, 'iron', 0.6); return null; }
    if (Math.abs(dx) > hw - 1.6 || !arch(dx, dy - 1, hw - 1.2)) { p.put(x, y, 'iron', 0.2); return null; }
    if (chance(x * 1.7 + cx, y * 2.3) > 0.985) return 5;
    return 0.4 + ((y - y0 + hw) / (top - sill)) * 3;
  }, true);
}
function moonAt(p: Pix, cx: number, cy: number) {
  p.disc(cx, cy, 4.4, 'sky', (dx, dy) => (Math.hypot(dx - 1.9, dy + 1.4) < 3.7 ? null : 5), true);
}
function bannerAt(p: Pix, cx: number, top: number, w: number, h: number, m: 'red' | 'blue') {
  p.rect(cx - w / 2 - 2, top, w + 4, 2, 'wood', 3.4);
  p.each(cx - w / 2, top + 2, cx + w / 2, top + h, m, (x, y) => {
    const dx = x + 0.5 - cx;
    const tail = top + h - (w / 2 - Math.abs(dx)) * 0.9;
    if (y > tail) return null;
    const fold = Math.sin((dx / w) * 9 + 1) * 0.7;
    if (Math.abs(dx) > w / 2 - 2.2 && Math.abs(dx) < w / 2 - 1) { p.put(x, y, 'gold', 1.6 + fold); return null; }
    return 1.9 + fold;
  });
  const y = top + Math.min(h * 0.42, 17);
  p.stamp(cx - 4, y - 4, ['g..gg..g', 'g..gg..g', 'gg.gg.gg', 'gggggggg', 'gggggggg', '.dddddd.', 'gggggggg'], { g: ['gold', 2.4], d: ['gold', 0.8] });
}
function flame(p: Pix, x: number, y: number, t: number, big = 1) {
  const lean = Math.sin(t * 6.283) * 1.2;
  const h = (9 + 2.4 * Math.sin(t * 12.566 + 1)) * big;
  for (let j = 0; j < h; j++) {
    const k = j / h;
    const w = (3.1 * big) * Math.sqrt(Math.max(0, 1 - k)) * (0.55 + 0.45 * Math.min(1, k * 4 + 0.4));
    const c = x + lean * k * k * 1.6;
    for (let i = Math.floor(-w); i <= w; i++) p.put(Math.round(c + i), y - j, 'fire', 4.2 - k * 2.4 - (Math.abs(i) / (w + 0.3)) * 1.9, true);
  }
}
function rug(p: Pix, s: Stage, size: number, m: 'red' | 'blue') {
  p.each(0, s.y - s.b * size, s.W, s.H, m, (x, y) => {
    const r = round(s, x, y, size, s.b * 0.05);
    if (r > 1 || y < s.foot + 2) return null;
    const turn = Math.atan2((y - s.y) / s.b, (x - s.x) / s.a);
    if (r > 0.985) return wrap(turn * 60, 1) < 0.5 ? 1.2 : null;
    if (Math.abs(r - 0.955) < 0.011 || Math.abs(r - 0.865) < 0.009) { p.put(x, y, 'gold', 1.7); return null; }
    if (r > 0.865 && r < 0.955) return wrap(turn * 11, 1) < 0.5 === r < 0.91 ? 2.5 : 1.7;
    return 2;
  });
}
const planks = (p: Pix, s: Stage, tone: number) => ground(p, s, 'wood', (u, v, _x, y) => {
  const row = Math.floor(u / 1.15);
  const joint = v + chance(row, 3) * 9;
  if (wrap(u, 1.15) < 0.07 || wrap(joint, 6) < 0.08) return tone - 1.6;
  return tone + (chance(row, Math.floor(joint / 6)) - 0.5) * 0.8 + (chance(Math.floor(u * 6), Math.floor(v * 0.9)) > 0.8 ? -0.35 : 0) - (y < s.foot + 5 ? 0.9 : 0);
});
/** One big hearth as the light, the moon in a window on the other side. */
const hearthX = (s: Stage) => Math.round(Math.max(24, s.x - s.a * 0.86));
const hearth: Room = {
  ramps: RAMPS, ambient: -0.75, warm: [1.38, 0.96, 0.66],
  lamps: (s) => [{ x: hearthX(s), y: s.foot - 8, r: Math.max(150, s.W * 0.5), power: 3.1 }, { x: s.W - hearthX(s), y: s.foot - 20, r: 110, power: 1.5, cool: true }, { x: s.x, y: s.focus, r: s.a * 1.4, power: 1.2 }],
  paint: (p, s, t) => {
    masonry(p, 0, 0, s.W, s.foot, 'stone', 15, 7, 2.1);
    const rx = s.W - hearthX(s);
    const win = tall(s, 52);
    for (let x = rx + 46 * Math.floor((s.W - rx - 14) / 46); x > s.x + 30; x -= 46) windowAt(p, x, s.foot, 11, win, 14);
    moonAt(p, rx + 3, s.foot - Math.round(win * 0.66));
    const cloth = tall(s, 38);
    for (let x = hearthX(s) + 56; x < s.x + 20; x += 40) bannerAt(p, x, s.foot - cloth - 12, 15, cloth, 'red');
    for (let x = hearthX(s) - 50; x > 9; x -= 40) bannerAt(p, x, s.foot - cloth - 12, 15, cloth, 'red');
    planks(p, s, 2.3);
    rug(p, s, 1.22, 'blue');
    const x = hearthX(s);
    const f = s.foot;
    p.block(x - 25, -4, 50, f - 26, 'stone', 3);
    masonry(p, x - 23, 0, x + 23, f - 34, 'stone', 12, 6, 2.6);
    p.block(x - 29, f - 36, 58, 6, 'wood', 3.6);
    p.block(x - 25, f - 30, 9, 33, 'stone', 3.4); p.block(x + 16, f - 30, 9, 33, 'stone', 3.4);
    p.each(x - 16, f - 30, x + 16, f + 1, 'stone', (i, j) => (j < f - 27 ? 1 : -1 + (i + j) * 0));
    for (const [dx, big, ph] of [[-8, 1.3, 0.3], [0, 2, 0], [8, 1.4, 0.6]] as const) flame(p, x + dx, f - 5, (t + ph) % 1, big);
    p.block(x - 12, f - 5, 24, 4, 'wood', 2); p.rect(x - 10, f - 2, 20, 3, 'fire', 1.2, true);
    p.block(x - 30, f, 60, 4, 'stone', 3.4);
  },
  live: (s) => [{ x: hearthX(s) - 16, y: s.foot - 30, w: 32, h: 30, frames: 6, ms: 130, jumpy: true }],
};
export const OLD_TABLE: TableLook = {
  cloth: ['#16281f', '#20382c', '#2b4a3a', '#375c47', '#447056', '#548465'], weave: 'felt', thread: '#a09350',
  rim: ['#24150e', '#432817', '#673f20', '#8b592c', '#b07c40', '#cfa05c'], studs: ['#a87428', '#f7d46a'],
  room: hearth,
};
