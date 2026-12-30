// The card backs and tablecloths that players earn (D-133): node tools/pixel-art/covers.mjs   writes apps/web/src/art/covers.ts
// With a file name it also writes a sheet to look at:   node tools/pixel-art/covers.mjs sheet.html
// A back is 48x70 like the pictures of the cards. Its field has colours of its own (0-9), everything else those of PALETTE.
// Of a cloth only the emblem in the middle is drawn here (32x32: K is pressed into the cloth, the rest stands out); its
// colours and its weave are in apps/web/src/covers.ts, and room.ts paints it.
import { readFileSync, writeFileSync } from 'node:fs';
import { kit, svg } from './kit.mjs';

const W = 48;
const H = 70;
const { each, el, re, po, ln, less, both, Art } = kit(W, H);
const CX = 24;
const CY = 35;
const wrap = (v, n) => ((v % n) + n) % n;
const turn = (r, w, cx = CX, cy = CY) => [cx + r * Math.cos((w * Math.PI) / 180), cy + r * Math.sin((w * Math.PI) / 180)];
/** Points of a curve, for po and ln. */
const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const flip = (m) => each((x, y) => m[y][W - 1 - x]);

/** Every back has the same rim: metal, then ink. */
const rim = (a, [light, main, dark] = 'FYy') => {
  const d = (x, y) => Math.min(x, y, W - 1 - x, H - 1 - y);
  a.set((x, y) => d(x, y) === 0, main);
  a.set((x, y) => d(x, y) === 1, dark);
  a.set((x, y) => (y === 0 && x > 0 && x < W - 1) || (x === 0 && y > 0 && y < H - 1), light);
  a.set((x, y) => d(x, y) === 2, 'K');
};
/** What lies behind: `f` says which of the first three colours. */
const field = (a, f) => { for (const k of [0, 1, 2]) a.set((x, y) => f(x, y) === k, String(k)); };
/** Diamonds with something small in each. */
const diamonds = (n, small) => (x, y) => {
  const u = wrap(x - CX + 0.5 + (y - CY + 0.5), n);
  const v = wrap(x - CX + 0.5 - (y - CY + 0.5), n);
  if (u < 1 || v < 1) return 1;
  return Math.abs(u - n / 2) + Math.abs(v - n / 2) <= small ? 2 : 0;
};
const sparkle = (a, x, y, big = false) => a.t(x - 2, y - 2, ...(big ? ['..F..', '..F..', 'FFWFF', '..F..', '..F..'] : ['.....', '..y..', '.yFy.', '..y..']));

const BACKS = {
  // A crown on a seal of dark velvet.
  crown: { colours: { 0: '#7c2230', 1: '#642029', 2: '#a3424a', 3: '#4c1520' }, draw: (a) => {
    field(a, diamonds(10, 2));
    a.p(el(CX, CY, 18, 20), 'gold', { dark: 1 });
    a.p(el(CX, CY, 16, 18), '333');
    for (let i = 0; i < 24; i++) { const [x, y] = turn(1, i * 15, 0, 0); a.f(el(CX + x * 14.4, CY + y * 16.4, 0.75), 'y'); }
    a.p(po([12, 41], [10.6, 27], [17.4, 33.6], [24, 21.6], [30.6, 33.6], [37.4, 27], [36, 41]), 'gold');
    a.p(re(12, 41, 36, 46), 'gold', { dark: 1 });
    for (const [x, y] of [[10.6, 25.6], [24, 20], [37.4, 25.6]]) a.p(el(x, y, 2.1), 'gold', { dark: 1 });
    a.p(el(24, 37.4, 2.5, 2.9), 'teal', { dark: 1 });
    for (const x of [16.6, 31.4]) a.p(el(x, 38, 1.5, 1.9), 'red', { dark: 0 });
    for (let x = 14; x < 36; x += 4) a.t(x, 43, 'RR');
  } },
  // Half a sun, half a moon: a deal for every day.
  days: { colours: { 0: '#22305e', 1: '#1b264c', 2: '#33457e', 3: '#f8e6a8', 4: '#cdd6ee', 5: '#8d9cc8' }, draw: (a) => {
    field(a, (x, y) => (Math.hypot(x + 0.5 - CX, (y + 0.5 - CY) * 0.92) % 9 < 1.1 ? 1 : 0));
    const left = re(0, 0, CX, H);
    const right = re(CX, 0, W, H);
    for (let i = 0; i < 12; i++) {
      const w = 97 + i * 15;
      if (w > 265) break;
      const long = i % 2 ? 16.6 : 20.4;
      a.p(po(turn(12, w - 6), turn(long, w), turn(12, w + 6)), 'gold', { dark: 1, light: 0 });
    }
    a.p(el(CX, CY, 12.6), 'gold', { dark: 0 });
    a.f(both(el(CX, CY, 12.6), right), '4');
    a.f(both(less(el(CX, CY, 12.6), el(CX - 2, CY - 1.4, 12.2)), right), '5');
    a.f(both(less(el(CX, CY, 12.6), el(CX + 2, CY - 1.2, 12.4)), left), 'y');
    // the face they share, asleep on one side
    a.t(16, 33, '.KKK.', 'K...K');
    a.t(27, 33, '.....', 'K...K', '.KKK.');
    a.t(23, 34, 'KK', '.K', '.K', 'KK');
    a.t(19, 41, 'K.......K', '.KK...KK.', '...KKK...');
    a.f(el(16.4, 39.6, 1.8, 1.2), 'O');
    a.f(el(31.6, 39.6, 1.8, 1.2), '5');
    for (const [x, y, b] of [[38, 17, 1], [41, 29], [35, 12], [40, 47], [33, 57, 1], [41, 60], [9, 9], [24, 7, 1], [8, 60, 1], [18, 62], [7, 20], [6, 47]]) sparkle(a, x, y, !!b);
  } },
  // Ten bids in a row: an arrow, right in the middle.
  target: { colours: { 0: '#24504c', 1: '#1c413f', 2: '#357067' }, draw: (a) => {
    field(a, (x, y) => { const k = wrap(y + Math.abs(wrap(x, 12) - 5.5) - 0.5, 8); return k < 1 ? 2 : k < 2 ? 1 : 0; });
    a.p(el(CX, CY, 18.4), 'brown', { dark: 1 });
    ['white', 'red', 'white', 'red'].forEach((m, i) => a.p(el(CX, CY, 16.6 - i * 4), m, { ink: i === 0, dark: 1, light: 0 }));
    a.f(el(CX, CY, 1.6), 'F');
    a.p(ln(1.9, [24.4, 34.6], [37, 15]), 'brown', { dark: 0 });
    a.p(po([34, 19], [32.8, 13], [36.6, 7.4], [37.6, 13.6]), 'purple', { dark: 1 });
    a.p(po([35, 19.8], [40.8, 17.8], [43.6, 11.6], [38, 14.4]), 'purple', { dark: 1 });
    a.f(ln(1, [35.2, 18], [38.4, 13]), 'x');
  } },
  // A bid of nothing: nobody is looking.
  asleep: { colours: { 0: '#57496f', 1: '#4b3e61', 2: '#6d5d88', 3: '#8572a3', 4: '#a797c0' }, draw: (a) => {
    field(a, (x, y) => { const row = Math.floor(y / 7); const k = wrap(x + (row % 2 ? 6 : 0), 12); const j = wrap(y, 7); return j === 3 && k > 3 && k < 8 ? 1 : (j === 2 && (k === 3 || k === 8)) ? 1 : 0; });
    const lid = po(...curve(20, (t) => [6 + 36 * t, 37 - 14 * Math.sin(Math.PI * t) ** 0.8]), ...curve(20, (t) => [42 - 36 * t, 37 + 9 * Math.sin(Math.PI * t) ** 0.9]));
    a.p(lid, '432');
    a.f(ln(1.1, ...curve(14, (t) => [11 + 26 * t, 32.4 - 6 * Math.sin(Math.PI * t)])), '2');
    const edge = (t) => [6 + 36 * t, 37 + 9 * Math.sin(Math.PI * t) ** 0.9];
    for (const [t, dx] of [[0.13, -3.4], [0.27, -2.4], [0.42, -1], [0.58, 1], [0.73, 2.4], [0.87, 3.4]]) { const [x, y] = edge(t); a.f(ln(1.9, [x, y], [x + dx, y + 6.4 - Math.abs(dx) * 0.5]), 'K'); }
    a.f(ln(2.2, ...curve(20, edge)), 'K');
    const brow = ln(2.6, ...curve(14, (t) => [9 + 30 * t, 20 - 5 * Math.sin(Math.PI * t)]));
    a.p(brow, 'dark', { dark: 0 });
    a.t(33, 6, 'FFFF', '..F.', '.F..', 'FFFF');
    a.t(39, 12, 'yyy', '.y.', 'yyy');
    a.t(8, 57, 'yyy', '.y.', 'yyy');
    a.t(11, 62, 'FFFF', '..F.', '.F..', 'FFFF');
  } },
  // A moth that comes to the witch's candle.
  moth: { colours: { 0: '#263f33', 1: '#1e3329', 2: '#36584a', 3: '#d9b98a', 4: '#a77e52', 5: '#6f4c31', 6: '#efdcb4' }, draw: (a) => {
    field(a, (x, y) => { const s = Math.abs(x + 0.5 - CX); const k = wrap(y - s * 0.8, 11); return k < 1 ? 2 : k < 2 && wrap(s, 5) < 2.5 ? 1 : 0; });
    a.p(less(el(CX, 13.4, 6), el(CX + 2.4, 12, 5)), 'gold', { dark: 1 });
    const low = po([25, 38], [35, 39.6], [40, 46], [38.6, 55], [33.6, 60], [30.4, 53.6], [26, 48]);
    const top = po([25, 31], [31, 24.4], [39, 21], [44, 22], [43.4, 31], [39.6, 39], [32, 42], [25, 40]);
    for (const m of [low, flip(low)]) a.p(m, '345', { dark: 1 });
    for (const m of [top, flip(top)]) a.p(m, '634');
    const vein = both(top, ln(1.4, [27, 40], [36, 35.6], [42.6, 27]));
    for (const m of [vein, flip(vein)]) a.f(m, '5');
    for (const s of [1, -1]) {
      const X = (d) => CX + s * d;
      a.p(el(X(12), 30.4, 3.6), 'purple', { dark: 0, light: 0 });
      a.f(el(X(12), 30.4, 1.9), 'K');
      a.f(el(X(11.5), 29.7, 0.75), 'W');
      a.p(el(X(10.4), 48.6, 2.4), 'teal', { dark: 0, light: 0 });
      a.f(el(X(10.4), 48.6, 1), 'K');
      a.f(ln(1.1, [X(1), 27], [X(3), 23], [X(7), 20.6]), '6');
    }
    a.p(el(CX, 40, 2.8, 9), 'brown', { dark: 1 });
    a.p(el(CX, 31, 3.4, 3.6), '634', { dark: 1 });
    a.p(el(CX, 27, 2.6, 2.2), 'brown', { dark: 0 });
    a.t(22, 26, 'F..F');
    for (const y of [38, 41, 44]) a.t(22, y, 'bbbb');
  } },
  // Something big, awake, with a lot of scales.
  scales: { colours: { 0: '#7a2f22', 1: '#4f1d18', 2: '#a04a30', 3: '#5f251c', 4: '#ffd447', 5: '#f08a24', 6: '#b9481c' }, draw: (a) => {
    a.set(() => true, '1');
    for (let r = 14; r >= -1; r--) for (let i = -1; i < 7; i++) {
      const x = i * 8 + (r % 2 ? 4 : 0);
      const y = r * 5.4;
      const s = po([x - 4, y], [x + 4, y], [x + 3.4, y + 4.4], [x, y + 8.4], [x - 3.4, y + 4.4]);
      a.f(s, '0');
      a.f(both(s, ln(1.2, [x - 3.6, y + 3.4], [x, y + 7.6], [x + 3.6, y + 3.4])), '1');
      a.f(both(s, ln(1.1, [x - 1.6, y + 3], [x, y + 5])), '2');
    }
    const lens = (rx, up, down) => po(...curve(24, (t) => [CX - rx + 2 * rx * t, CY - up * Math.sin(Math.PI * t) ** 0.9]), ...curve(24, (t) => [CX + rx - 2 * rx * t, CY + down * Math.sin(Math.PI * t) ** 0.9]));
    a.p(lens(20.4, 15, 14), '203');
    a.p(lens(17.6, 11.6, 10.8), '666', { dark: 0, light: 0 });
    const eye = lens(17.6, 11.6, 10.8);
    a.f(both(eye, el(CX, CY, 12.6)), '5');
    a.f(both(eye, el(CX, CY, 8.6, 10)), '4');
    for (let i = 0; i < 18; i++) a.f(both(eye, less(ln(0.9, turn(7.4, i * 20 + 8), turn(11.6, i * 20 + 8)), el(CX, CY, 6))), '4');
    a.p(both(eye, po([CX, CY - 11], [CX + 2.7, CY - 3], [CX + 2.7, CY + 3], [CX, CY + 10.4], [CX - 2.7, CY + 3], [CX - 2.7, CY - 3])), 'ink');
    a.f(re(18, 29, 20, 32), 'H');
  } },
  // New with the journey (D-200). Signposts and hills, the sun low: the way goes on.
  path: { colours: { 0: '#d98a4e', 1: '#c2703f', 2: '#ecb067', 3: '#56714a', 4: '#3e5739', 5: '#74905a', 6: '#caa673', 7: '#96754c', 8: '#7d4d57', 9: '#64394a' }, draw: (a) => {
    a.set((x, y) => y < 14 || (y < 17 && (x + y) % 2 === 0), '1');
    a.set((x, y) => a.g[y][x] !== '1', '0');
    a.set((x, y) => y > 24 && y < 40 && (y > 27 || (x + y) % 2 === 0), '2');
    a.p(el(33, 25, 7.4), 'gold', { ink: false, dark: 0, light: 0 }); a.f(el(33, 25, 5.4), 'F');
    a.p(po([0, 44], [6, 33], [11, 37], [19, 24], [27, 36], [33, 31], [41, 39], [48, 34], [48, 48], [0, 48]), '988', { ink: false, light: 1, dark: 0 });
    a.p(less(el(12, 58, 26, 18), re(0, 71, 48, 90)), '534', { dark: 0 }); a.p(less(el(42, 66, 24, 18), re(0, 80, 48, 90)), '534', { dark: 0 });
    const way = po([16, 71], [38, 71], [31, 62], [23, 57], [25, 53], [33, 50], [31, 48.4], [19, 52], [15, 57], [19, 63]);
    a.f(way, '6'); a.f(less(way, po([17, 71], [30, 71], [26, 63], [17, 57], [21, 52], [31, 48.4], [19, 50], [12, 57], [14, 63])), '7');
    a.p(re(9, 34, 12, 60), 'brown', { dark: 0 }); a.p(po([4, 36], [18, 36], [22, 39.5], [18, 43], [4, 43]), 'brown', { dark: 1 }); a.p(po([20, 46], [7, 46], [3, 49], [7, 52], [20, 52]), 'brown', { dark: 1 });
    a.t(7, 39, 'KKKKKKKK'); a.t(9, 49, 'KKKKKKK');
    for (const [x, y] of [[13, 9], [20, 12], [8, 14]]) a.t(x, y, 'K.K', '.K.');
    for (const [x, y] of [[5, 62], [40, 56], [43, 63], [7, 66]]) a.t(x, y, '.5', '5.5');
  } },
  // Eight arms, and an eye on you.
  arms: { colours: { 0: '#1b3a4c', 1: '#152f3f', 2: '#27516a', 3: '#c9745f', 4: '#97463f', 5: '#e9a184', 6: '#f3cdb0' }, draw: (a) => {
    field(a, (x, y) => { const k = wrap(y + Math.round(1.6 * Math.sin(x / 4)), 9); return k < 1 ? 2 : k < 2 ? 1 : 0; });
    const arm = (sx, sy) => curve(26, (t) => { const w = (t * 330 * Math.PI) / 180; const r = 9.4 * (1 - 0.82 * t); return [CX + sx * (13.2 + r * Math.cos(w + 2.6)), CY + sy * (21 + r * Math.sin(w + 2.6))]; });
    const side = (sx, sy) => curve(20, (t) => { const w = (t * 300 * Math.PI) / 180; const r = 6.6 * (1 - 0.8 * t); return [CX + sx * (15 + r * Math.cos(w + 3.1)), CY + sy * (6.4 + r * Math.sin(w + 3.1))]; });
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      a.p(ln(3.6, [CX + sx * 5, CY + sy * 8], ...arm(sx, sy)), '534', { dark: 1 });
      a.p(ln(2.8, [CX + sx * 7, CY + sy * 3], ...side(sx, sy)), '534', { dark: 1 });
      arm(sx, sy).forEach(([x, y], i) => { if (i % 4 === 2 && i < 22) a.f(el(x, y, 0.8), '6'); });
    }
    a.p(el(CX, CY, 9.6, 11.6), '534'); a.p(el(CX, CY, 6, 6.4), 'gold', { dark: 1 }); a.p(re(CX - 4, CY - 1, CX + 4, CY + 1), 'ink'); a.f(re(CX - 4, CY - 2, CX - 2, CY - 1), 'H');
  } },
  // It has burnt, and there it is again.
  phoenix: { colours: { 0: '#3b1f3d', 1: '#2f1831', 2: '#552e52', 3: '#ffcf5c', 4: '#f08a2c', 5: '#c8402a', 6: '#8c2433' }, draw: (a) => {
    field(a, diamonds(12, 1.5));
    const wing = [[24, 40], [17, 33], [13, 24], [13, 13], [9, 18], [8, 23], [5.6, 24], [6, 31], [4.6, 34], [8, 41], [8, 45], [15, 49], [24, 50]];
    const m = po(...wing);
    for (const q of [m, flip(m)]) a.p(q, '456', { dark: 2 });
    for (const l of [[[22, 44], [13, 34], [10.6, 21]], [[22, 46], [12, 41], [7.6, 31]]]) { const q = ln(1.3, ...l); a.f(q, '3'); a.f(flip(q), '3'); }
    for (const [x, y] of [[15, 63], [33, 63], [24, 66]]) { a.p(ln(3, [24, 48], [(24 + x) / 2, 56], [x, y]), '456', { dark: 0 }); a.p(el(x, y - 1, 2.6), '345', { dark: 1 }); a.f(el(x, y - 1, 0.9), 'K'); }
    a.p(el(24, 42, 5, 9.6), '345', { dark: 1 }); a.p(ln(4, [24, 36], [24, 27]), '345', { dark: 0 }); a.p(el(24, 24, 4.2, 4), '345', { dark: 1 });
    a.p(po([20.4, 24], [15.6, 26], [20.6, 26.6]), 'metal', { dark: 0 }); a.t(21, 23, 'KK');
    for (const [x, y] of [[22, 19], [25, 18], [28, 19.6]]) a.p(ln(1.4, [24.6, 22], [x, y - 3]), '345', { dark: 0, light: 0 });
    for (const [x, y] of [[24, 8], [9, 60], [39, 60], [39, 8], [9, 8]]) sparkle(a, x, y);
  } },
  // A window for everybody who sat along the way: sixteen panes and a rose.
  window: { colours: { 0: '#2a2438', 1: '#1f1a2c', 2: '#3b3350', 3: '#c8453a', 4: '#3f8fb0', 5: '#e0b64a', 6: '#5d9a57', 7: '#8d62b8', 8: '#f3e2ae' }, draw: (a) => {
    field(a, (x, y) => (wrap(y, 8) === 0 || wrap(x + (Math.floor(y / 8) % 2 ? 6 : 0), 12) === 0 ? 1 : 0));
    a.p(el(CX, CY, 20.4, 20.4), 'stone', { dark: 1 });
    a.f(el(CX, CY, 18.4, 18.4), 'K');
    const pane = (r0, r1, w, half, c, l) => { const p = po(turn(r0, w - half), turn(r1, w - half * 0.9), turn(r1 + 0.8, w), turn(r1, w + half * 0.9), turn(r0, w + half)); a.f(p, c); a.f(both(p, el(...turn((r0 + r1) / 2 + 1.4, w - 3), 1.6)), l); };
    for (let i = 0; i < 16; i++) pane(12, 17, i * 22.5 + 11.25, 9.2, '34567'[i % 5], '8');
    for (let i = 0; i < 8; i++) pane(5.6, 10.6, i * 45, 18, '47536'[(i * 3) % 5], '8');
    a.p(el(CX, CY, 4), 'gold', { dark: 1 }); a.f(el(CX, CY, 1.4), '3');
    for (const y of [8, 62]) { a.p(el(CX, y, 3.4), 'stone', { dark: 0 }); a.f(el(CX, y, 2), y < 30 ? '4' : '3'); for (const x of [9, 39]) { a.p(el(x, y, 3.4), 'stone', { dark: 0 }); a.f(el(x, y, 2), y < 30 ? '5' : '7'); } }
  } },
};

const S = kit(32);
const T = (m) => S.each((x, y) => m[y][31 - x]);
const EMBLEMS = {
  night: (a) => { a.p(S.less(S.el(15, 16.6, 12.4), S.el(20.6, 13, 10.4)), 'gold'); const star = (x, y, r) => S.po(...Array.from({ length: 8 }, (_, i) => { const q = i % 2 ? r * 0.36 : r; const w = (i * Math.PI) / 4; return [x + q * Math.sin(w), y - q * Math.cos(w)]; })); a.p(star(22, 12.6, 6.4), 'gold', { dark: 0 }); },
  // a shell
  water: (a) => {
    a.p(S.po([12, 24], [20, 24], [23, 28.6], [9, 28.6]), 'gold');
    const fan = S.po([14.6, 26], ...curve(18, (t) => { const w = Math.PI * (1.06 - 1.12 * t); return [16 + 13.4 * Math.cos(w), 16.6 - 12.4 * Math.sin(w)]; }), [17.4, 26]);
    a.p(fan, 'gold');
    for (const w of [152, 121, 90, 59, 28]) a.f(S.both(fan, S.ln(1.3, [16, 26], [16 + 13.6 * Math.cos((w * Math.PI) / 180), 16.6 - 12.6 * Math.sin((w * Math.PI) / 180)])), 'K');
  },
  // a buckle
  leather: (a) => { const d = (r) => S.po([16, 16 - r], [16 + r, 16], [16, 16 + r], [16 - r, 16]); a.p(S.less(d(14.6), d(10.4)), 'gold'); a.p(S.less(S.el(16, 16, 7.4), S.el(16, 16, 4.4)), 'gold'); a.p(S.el(16, 16, 1.9), 'gold', { dark: 0 }); for (const [x, y] of [[16, 3.4], [28.6, 16], [16, 28.6], [3.4, 16]]) a.p(S.el(x, y, 2.3), 'gold', { dark: 0 }); },
  // a hand with its palm open: nothing in it
  slate: (a) => { a.p(S.po([10, 29], [10, 23], [5, 18], [4, 14.4], [6.4, 13.8], [10, 17], [10, 6], [12.6, 5.4], [13.8, 14], [14.4, 3.6], [17, 3.4], [17.8, 14], [19.4, 5], [22, 5.4], [21.4, 15], [23.6, 9.4], [26, 10], [24.4, 20], [22, 25], [22, 29]), 'gold', { dark: 1 }); a.f(S.ln(1.1, [11.6, 20], [16, 18.6], [21.4, 20.4]), 'K'); a.f(S.ln(1.1, [13, 25.4], [14.4, 21.6], [18, 19.6]), 'K'); },
  // an oak leaf
  moss: (a) => { const leaf = S.po([16, 2], [19.6, 5.4], [18.8, 8], [23.4, 8.6], [23.6, 12.4], [21, 13.8], [26, 16.6], [25, 20.6], [20.6, 20.4], [22, 24.4], [17.4, 25.4], [16.8, 30], [15.2, 30], [14.6, 25.4], [10, 24.4], [11.4, 20.4], [7, 20.6], [6, 16.6], [11, 13.8], [8.4, 12.4], [8.6, 8.6], [13.2, 8], [12.4, 5.4]); a.p(leaf, 'gold'); a.f(S.ln(1.2, [16, 5], [16, 27]), 'K'); for (const [y, d] of [[10, 5], [15, 6.6], [20.4, 5]]) { a.f(S.ln(1.1, [16, y + 3], [16 + d, y]), 'K'); a.f(S.ln(1.1, [16, y + 3], [16 - d, y]), 'K'); } },
  // the sun behind a pyramid
  sand: (a) => { for (let i = 0; i < 7; i++) { const w = Math.PI * (1 + i / 6); a.p(S.ln(1.8, [16 + 9.6 * Math.cos(w), 14.4 + 9.6 * Math.sin(w)], [16 + 13.4 * Math.cos(w), 14.4 + 13.4 * Math.sin(w)]), 'gold', { dark: 0, light: 0 }); } a.p(S.less(S.el(16, 14.4, 7), S.re(0, 16, 32, 32)), 'gold'); a.p(S.po([16, 9.6], [30, 28.6], [2, 28.6]), 'gold'); a.f(S.po([16, 9.6], [30, 28.6], [20, 28.6]), 'y'); a.f(S.ln(1.1, [16, 10], [20, 28.4]), 'K'); for (const y of [16.4, 22.4]) a.f(S.ln(1, [16 - (y - 9.6) * 0.72, y], [16 + (y - 9.6) * 0.72, y]), 'K'); },
  // a fool's cap with three bells
  cap: (a) => { const horn = S.po([13, 22], [12.4, 13], [8.4, 9.4], [5.4, 11.4], [4.4, 16], [2.4, 15.4], [2.6, 8.4], [7, 4.4], [13, 5.6], [18, 12], [18, 22]); a.p(horn, 'gold'); a.p(T(horn), 'gold'); a.p(S.po([12, 22], [13, 12], [16, 3.4], [19, 12], [20, 22]), 'gold'); a.p(S.re(7, 22, 25, 27), 'gold', { dark: 1 }); for (const [x, y] of [[3.6, 17.6], [28.4, 17.6], [16, 3]]) a.p(S.el(x, y, 2.3), 'gold', { dark: 1 }); for (const x of [9, 13, 17, 21]) a.f(S.re(x, 24, x + 2, 26), 'K'); },
  // a lily
  royal: (a) => { const side = S.po([15, 20], [12.4, 13], [8, 9.6], [3.6, 11.6], [2.6, 16.4], [5.4, 19.4], [8, 17.4], [7.4, 14.8], [9.6, 16], [10.6, 20]); for (const m of [side, T(side)]) a.p(m, 'gold'); a.p(S.po([16, 1.6], [20.4, 9], [19.6, 15], [17.6, 20.4], [14.4, 20.4], [12.4, 15], [11.6, 9]), 'gold'); const tail = S.po([13, 22], [11, 27], [7.6, 28.4], [12.6, 29], [16, 24]); for (const m of [tail, T(tail)]) a.p(m, 'gold', { dark: 1 }); a.p(S.po([16, 22], [18.4, 27], [16, 30.8], [13.6, 27]), 'gold', { dark: 1 }); a.p(S.re(8.6, 19.6, 23.4, 22.6), 'gold', { dark: 1 }); },
};

const backs = Object.fromEntries(Object.entries(BACKS).map(([id, { colours, draw }]) => { const a = new Art(); draw(a); rim(a); return [id, { colours, rows: a.rows() }]; }));
const emblems = Object.fromEntries(Object.entries(EMBLEMS).map(([id, draw]) => { const a = new S.Art(); draw(a); return [id, a.rows()]; }));
writeFileSync(new URL('../../apps/web/src/art/covers.ts', import.meta.url), `// GENERATED by tools/pixel-art/covers.mjs: card backs and the emblems of tablecloths (D-133). Letters: PALETTE in data.ts, and a back's own colours.
import type { Grid } from './data.ts';

export const BACK_ART = {
${Object.entries(backs).map(([id, b]) => `  ${id}: { colours: ${JSON.stringify(b.colours)}, rows: ${JSON.stringify(b.rows)} },`).join('\n')}
} satisfies Record<string, { colours: Record<string, string>; rows: Grid }>;

export const CLOTH_EMBLEMS = {
${Object.entries(emblems).map(([id, g]) => `  ${id}: ${JSON.stringify(g)},`).join('\n')}
} satisfies Record<string, Grid>;
`);

if (process.argv[2]) {
  const palette = JSON.parse(/PALETTE[^=]*= ({.*?});/.exec(readFileSync(new URL('../../apps/web/src/art/data.ts', import.meta.url), 'utf8'))[1]);
  writeFileSync(process.argv[2], `<body style="margin:0;padding:10px;background:#2b4a3a;color:#fff;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:14px;width:1180px">${Object.entries(backs).map(([id, b]) => `<div>${svg(b.rows, 144, { ...palette, ...b.colours })} ${svg(b.rows, 40, { ...palette, ...b.colours })}<br>${id}</div>`).join('')}${Object.entries(emblems).map(([id, g]) => `<div>${svg(g, 128, palette)}<br>${id}</div>`).join('')}`);
}
