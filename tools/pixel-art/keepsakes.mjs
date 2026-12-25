// The keepsakes of the Road (D-157), 20x20, drawn like the signs of the achievements: shapes painted with the materials of
// kit32.py, an ink line around every part, light from the top left (kit.mjs). It runs without installing anything:
//   node tools/pixel-art/keepsakes.mjs   writes apps/web/src/art/keepsakes.ts, and the Crown alone in crownsign.ts: every page
//   with cards needs that one, and must not load the others for it (D-107)
// With a file name it also writes a sheet to look at:   node tools/pixel-art/keepsakes.mjs sheet.html
import { readFileSync, writeFileSync } from 'node:fs';
import { kit, svg } from './kit.mjs';

const N = 20;
const { el, re, po, ln, less, both, Art } = kit(N);
const heart = (cx, cy, s) => po([cx, cy + 7.4 * s], [cx - 7.4 * s, cy - 0.4 * s], [cx - 7 * s, cy - 5 * s], [cx - 3.4 * s, cy - 7 * s], [cx, cy - 4.4 * s], [cx + 3.4 * s, cy - 7 * s], [cx + 7 * s, cy - 5 * s], [cx + 7.4 * s, cy - 0.4 * s]);
const crown = (a, x, y, s = 1) => { // its foot in the middle at (x, y)
  a.p(po([x - 7 * s, y - 2 * s], [x - 7.8 * s, y - 10 * s], [x - 3.6 * s, y - 6.4 * s], [x, y - 13 * s], [x + 3.6 * s, y - 6.4 * s], [x + 7.8 * s, y - 10 * s], [x + 7 * s, y - 2 * s]), 'gold', { dark: 1 });
  a.p(re(x - 7 * s, y - 2.4 * s, x + 7 * s, y + 0.8 * s), 'gold', { dark: 1 });
};

const THINGS = {
  // blades
  purse: (a) => { a.p(po([5, 6], [15, 6], [18, 13], [16.6, 17.6], [3.4, 17.6], [2, 13]), 'brown'); a.p(po([5, 6], [3.6, 2], [7.4, 3.4], [10, 1.6], [12.6, 3.4], [16.4, 2], [15, 6]), 'brown', { dark: 1 }); a.p(re(4, 5, 16, 7), 'gold', { dark: 0, light: 0 }); a.f(re(6, 11, 14, 16), 'b'); a.t(8, 11, '.HH.', 'H..H', 'H..H', '.HH.'); },
  horn: (a) => { a.p(po([1, 5], [4.6, 2], [7, 7], [11.6, 10.6], [18, 11], [18.6, 13.6], [15, 16.4], [8.6, 15.6], [3.6, 11.6]), 'bone'); a.p(po([0.8, 5.2], [4.6, 1.6], [6.4, 5], [3, 8.4]), 'gold', { dark: 1 }); a.p(ln(1.7, [9.4, 9], [7.4, 15.4]), 'gold', { dark: 0, light: 0 }); a.p(ln(1.7, [14.6, 10.4], [13.4, 16.4]), 'gold', { dark: 0, light: 0 }); a.p(el(18, 12.2, 1.6, 1.8), 'gold', { dark: 0 }); a.f(re(2, 4, 4, 6), 'K'); },
  beads: (a) => { a.f(ln(1, [3, 5], [5, 13], [10, 16], [15, 13], [17, 5]), 'K'); const c = ['red', 'gold', 'teal', 'gold', 'purple', 'gold', 'teal', 'gold', 'red']; [[2.8, 3.6], [3.4, 8], [5.4, 12], [8.6, 14.8]].forEach(([x, y], i) => { a.p(el(x, y, 2.2, 2.2), c[i], { dark: 1 }); a.p(el(N - x, y, 2.2, 2.2), c[i], { dark: 1 }); }); a.p(el(10, 16.6, 2.8, 2.8), 'fire', { dark: 1 }); },
  paper: (a) => { a.p(po([18.4, 1.6], [17, 7], [8.6, 14.6], [5.4, 11.4], [13, 3]), 'white', { dark: 1 }); a.f(ln(1, [17.6, 2.4], [7.6, 12.6]), 'w'); a.p(po([3, 9], [5, 7.4], [12.6, 15], [11, 17]), 'gold', { dark: 1 }); a.p(ln(2.6, [5.6, 14.4], [2.6, 17.4]), 'red', { dark: 0 }); a.t(12, 5, '.wK', 'wK.', 'K..'); },
  magpie: (a) => { a.p(po([2, 18], [1, 14.6], [8, 9], [12, 13]), 'dark', { dark: 1 }); a.p(el(10.6, 9.6, 5.4, 4.8), 'dark'); a.p(el(11.6, 11.6, 3.4, 2.8), 'white', { ink: false, dark: 1, light: 0 }); a.p(el(13.6, 5.4, 3.4, 3.2), 'dark', { dark: 1 }); a.p(po([16, 4], [19.4, 5.8], [16, 6.6]), 'gold', { dark: 0 }); a.t(14, 4, 'WK'); a.f(po([5, 9], [10, 7], [9, 12]), 'Q'); a.p(el(17.4, 8.8, 1.9, 1.9), 'gold', { dark: 0 }); a.f(ln(1, [10, 14], [10, 18]), 'K'); a.f(ln(1, [13, 14], [13, 18]), 'K'); a.f(re(8, 18, 16, 19), 'K'); },
  word: (a) => { a.p(po([1, 2], [19, 2], [19, 13], [10, 13], [4.6, 18], [5.4, 13], [1, 13]), 'white', { dark: 1 }); a.f(re(9, 4, 11, 9), 'R'); a.f(re(9, 10, 11, 12), 'R'); a.t(4, 5, 'KK', '..', 'KK', '..', 'K.'); a.t(14, 5, 'KK', '..', 'KK', '..', '.K'); },
  folk: (a) => { for (const [x, c] of [[4.4, 'green'], [15.6, 'teal']]) { a.p(po([x - 3.4, 17], [x - 2.6, 12], [x + 2.6, 12], [x + 3.4, 17]), c, { dark: 1 }); a.p(el(x, 10.6, 2.6, 2.6), 'skin', { dark: 1 }); a.p(po([x - 2.8, 9.6], [x + 0.4, 3.6], [x + 2.8, 9.6]), c, { dark: 1 }); } a.p(po([5.6, 19], [6.6, 12.6], [13.4, 12.6], [14.4, 19]), 'red', { dark: 1 }); a.p(el(10, 10, 3.4, 3.4), 'skin', { dark: 1 }); a.p(po([6.2, 8.6], [10.6, 0.8], [13.8, 8.6]), 'red', { dark: 1 }); a.t(8, 10, 'K..K'); a.p(po([7.4, 12], [12.6, 12], [10, 17]), 'white', { dark: 0 }); },
  salt: (a) => { a.p(po([5, 7], [15, 7], [16.6, 17.6], [3.4, 17.6]), 'white'); a.p(po([5.4, 7], [6.6, 2.6], [13.4, 2.6], [14.6, 7]), 'metal', { dark: 1 }); a.t(8, 4, 'K.K', '.K.'); a.t(8, 10, 'uQQ', 'u..', 'uQQ', '..Q', 'uQQ'); a.f(re(1, 1, 2, 2), 'W'); a.f(re(3, 3, 4, 4), 'W'); a.f(re(17, 2, 18, 3), 'W'); a.f(re(18, 5, 19, 6), 'W'); },
  rattle: (a) => { a.p(ln(2.4, [6.4, 13.6], [2.4, 17.8]), 'brown', { dark: 0 }); a.p(el(10.6, 9.6, 5, 5), 'purple'); a.p(po([7, 7], [4.4, 1.6], [10.4, 4.8]), 'gold', { dark: 1 }); a.p(po([12.4, 4.8], [18, 3.4], [15.2, 9]), 'red', { dark: 1 }); a.p(el(4.2, 1.9, 1.5, 1.5), 'gold', { dark: 0 }); a.p(el(18, 3.4, 1.5, 1.5), 'gold', { dark: 0 }); a.t(8, 8, 'W..W', 'K..K', '....', 'R..R', '.RR.'); a.p(el(16.6, 14.4, 1.6, 1.6), 'gold', { dark: 0 }); },
  rat: (a) => { a.f(ln(1.4, [5, 15], [2, 16.6], [1.4, 12], [3.4, 9]), 'K'); a.p(el(8, 12.4, 5.4, 4.6), 'stone'); a.p(po([9, 9], [13, 6.4], [19, 11.8], [17.6, 14.6], [11, 16]), 'stone', { dark: 1, light: 0 }); a.p(el(10.6, 6.4, 2.7, 2.7), 'stone', { dark: 0 }); a.f(el(10.8, 6.6, 1.5, 1.5), 'k'); a.t(13, 9, 'RR', '.R'); a.t(18, 11, 'k', 'k'); a.t(15, 14, 'W.W', 'W.W'); a.t(4, 17, 'kkk'); a.t(11, 17, 'kkk'); a.f(ln(1, [2, 2], [5, 5]), 'R'); a.f(ln(1, [6.6, 1], [8, 4]), 'R'); a.f(ln(1, [1, 6], [3.6, 7]), 'R'); },
  mirror: (a) => { a.p(ln(3, [10, 13], [10, 18.4]), 'gold', { dark: 1 }); a.p(el(10, 7.6, 6.8, 7), 'gold', { dark: 1 }); a.p(el(10, 7.6, 4.8, 5), 'teal', { dark: 0, light: 0 }); a.f(ln(1.2, [7, 9], [10, 4.4]), 'V'); a.f(ln(1, [9, 11], [12.6, 5.4]), 'V'); a.p(el(10, 1.2, 1.4, 1.2), 'red', { dark: 0 }); },
  snowball: (a) => { a.p(po([0, 19], [0, 13], [20, 18], [20, 20], [0, 20]), 'white', { dark: 0 }); a.p(el(11, 9, 7.4, 7.4), 'white'); a.t(6, 6, 'W', '.'); a.f(ln(1, [8, 12.4], [11, 13.6], [14, 12]), 'u'); a.f(ln(1, [12, 5], [14, 6.4]), 'u'); a.f(ln(1, [1, 5], [3.6, 6.4]), 'u'); a.f(ln(1, [0.6, 9], [2.6, 10]), 'u'); a.p(po([13, 8], [17, 5], [16, 9]), 'brown', { dark: 0 }); },
  thumb: (a) => { a.p(po([6, 9], [7.4, 1.6], [11, 1], [12.6, 4], [11, 9], [17, 9.4], [18, 12], [17, 18.6], [7, 18.6], [5.4, 15]), 'skin'); a.f(ln(1, [12, 11.6], [17, 11.6]), 'h'); a.f(ln(1, [12, 14], [17.4, 14]), 'h'); a.f(ln(1, [12, 16.4], [17, 16.4]), 'h'); a.f(re(8, 2, 11, 5), 'a'); a.p(re(1, 9, 5, 19), 'teal', { dark: 1 }); a.f(re(2, 12, 4, 13), 'F'); },
  // shields
  net: (a) => { a.p(po([1.4, 4], [18.6, 4], [15.4, 14], [10, 17.4], [4.6, 14]), 'teal', { dark: 0, light: 0 }); for (const l of [[[1, 4], [10, 17]], [[6, 4], [13.4, 14.8]], [[11, 4], [16.2, 11.6]], [[19, 4], [10, 17]], [[14, 4], [6.6, 14.8]], [[9, 4], [3.8, 11.6]]]) a.f(ln(1, ...l), 'H'); a.p(re(0.6, 2, 19.4, 4.6), 'brown', { dark: 1 }); a.p(el(2, 3, 1.8, 1.8), 'gold', { dark: 0 }); a.p(el(18, 3, 1.8, 1.8), 'gold', { dark: 0 }); },
  hedgehog: (a) => { a.p(po([1, 14], [0.8, 10], [3, 10.6], [2.6, 6.4], [5.4, 8], [6.4, 3.6], [8.8, 6.4], [11.4, 3], [12.4, 7], [15, 5.4], [14.6, 10], [16, 16], [3, 16]), 'brown'); a.p(po([12, 10], [15, 9.4], [19.4, 14], [18.4, 16], [11, 16]), 'skin', { dark: 1 }); a.f(el(19, 13.8, 1.2, 1.2), 'K'); a.t(14, 11, 'WK', 'KK'); a.t(4, 9, 'x..x..x', '..x..x.', '.x..x..', '...x..x'); a.t(4, 17, 'hh...hh..hh'); },
  coat: (a) => { a.p(po([6, 2], [14, 2], [19, 7], [16.6, 11], [15, 9.6], [16, 18.6], [4, 18.6], [5, 9.6], [3.4, 11], [1, 7]), 'red'); a.p(po([6, 1.4], [14, 1.4], [13, 6.4], [10, 8.4], [7, 6.4]), 'white', { dark: 1 }); a.p(re(4, 16.6, 16, 19), 'white', { dark: 1 }); a.f(re(10, 9, 11, 16), 'r'); a.t(8, 10, 'Y', '.', '.', 'Y'); a.t(12, 10, 'Y', '.', '.', 'Y'); },
  coin: (a) => { a.p(el(7.4, 12, 6.2, 6.4), 'gold'); a.f(less(el(7.4, 12, 4.7, 4.9), el(7.4, 12, 3.8, 4)), 'y'); a.t(5, 10, '.KK.K', 'K..K.', '.KK..', 'K..K.', '.KK.K'); a.p(el(14.6, 5.4, 4.4, 4.4), 'metal', { dark: 1 }); a.t(13, 4, 'K.K', '...', 'KKK'); a.t(1, 2, 'F..', '.F.'); },
  steady: (a) => { a.p(re(3, 12, 17, 19), 'purple', { dark: 1 }); a.p(re(4, 11, 16, 13), 'white', { dark: 0 }); a.p(po([5, 11.4], [4.4, 7.4], [6, 6.6], [6.6, 3], [8.4, 2.6], [8.8, 5.4], [9.4, 1.6], [11.2, 1.6], [11.6, 5.4], [12.6, 2.6], [14.2, 3.2], [14, 7], [16.6, 7], [16.8, 8.6], [14.4, 11.4]), 'skin', { dark: 1 }); a.f(re(6, 14, 14, 15), 'F'); a.f(re(6, 16, 14, 17), 'F'); },
  hourglass: (a) => { a.p(po([4.4, 3], [15.6, 3], [15, 6.6], [11.4, 10], [15, 13.4], [15.6, 17], [4.4, 17], [5, 13.4], [8.6, 10], [5, 6.6]), 'teal', { dark: 1 }); a.f(po([6.6, 5.6], [13.4, 5.6], [10.6, 9.4], [9.4, 9.4]), 'Y'); a.f(re(10, 9, 11, 14), 'Y'); a.f(po([6, 16.2], [10.4, 12.4], [14.4, 16.2]), 'Y'); a.p(re(2, 1, 18, 3.4), 'brown', { dark: 1 }); a.p(re(2, 16.8, 18, 19), 'brown', { dark: 1 }); a.t(12, 4, 'W', 'KW', '.K', 'K.', '.K'); },
  // hearts
  heart: (a) => { a.p(heart(10, 10.6, 1.15), 'red'); a.t(5, 5, 'WW.', 'W..'); a.f(re(12, 8, 14, 14), 'W'); a.f(re(10, 10, 16, 12), 'W'); },
  soup: (a) => { a.f(ln(1.1, [7, 7], [6, 5], [7.4, 3], [6.6, 1]), 'W'); a.f(ln(1.1, [12.4, 7], [11.4, 5], [13, 3], [12, 1]), 'W'); a.p(po([1, 9], [19, 9], [17, 14.6], [13.4, 17.4], [6.6, 17.4], [3, 14.6]), 'brown'); a.p(el(10, 9.2, 8.8, 2.4), 'fire', { dark: 0, light: 0 }); a.t(6, 9, 'G..Y..G'); a.p(re(6, 17, 14, 19), 'brown', { dark: 0 }); },
  basket: (a) => { a.p(less(el(10, 10, 7.6, 8.6), el(10, 10, 5.8, 6.8), re(0, 10, 20, 20)), 'brown', { dark: 0 }); a.p(el(6.4, 9, 2.8, 2.8), 'red', { dark: 1 }); a.p(el(13.6, 9, 2.8, 2.8), 'green', { dark: 1 }); a.p(po([8, 10], [9.4, 4.4], [12, 5], [12, 10]), 'gold', { dark: 1 }); a.p(po([1, 10], [19, 10], [16.6, 18.6], [3.4, 18.6]), 'brown'); a.t(3, 12, 'b.b.b.b.b.b.b.', '..............', '.b.b.b.b.b.b..', '..............', '..b.b.b.b.b.b.'); },
  slippers: (a) => { a.p(po([1, 13], [2, 6], [7, 6.4], [11, 9.6], [15.4, 10], [17.6, 5.4], [19.2, 8], [18.4, 13.6], [15, 16.4], [1.4, 16.4]), 'purple'); a.p(re(1, 15.4, 16, 18), 'brown', { dark: 0 }); a.p(el(4.8, 6.6, 4.2, 2.5), 'white', { dark: 1 }); a.p(el(17.4, 4.2, 1.9, 1.9), 'gold', { dark: 0 }); a.t(8, 11, '.F..F.', '..F..F'); },
  candle: (a) => { a.p(re(3, 9, 8, 17), 'white', { dark: 1 }); a.p(po([5.4, 2], [7.6, 5.6], [5.4, 8], [3.4, 5.6]), 'fire', { dark: 1 }); a.p(re(12, 12, 17, 17), 'white', { dark: 1 }); a.f(re(14, 10, 15, 12), 'K'); a.f(ln(1, [14.6, 9], [13.6, 7], [15.4, 5], [14.4, 3]), 'n'); a.p(re(1, 16.6, 19, 19), 'gold', { dark: 1 }); a.t(3, 9, '.w', '.w.w'); },
  // eyes and hands
  chair: (a) => { a.p(re(4, 1, 7, 19), 'brown', { dark: 1 }); a.p(re(13, 11, 16, 19), 'brown', { dark: 1 }); a.p(po([4, 1], [8, 0.6], [8, 11], [4, 11]), 'brown', { dark: 1 }); a.p(re(3, 9.6, 17, 13), 'red', { dark: 1 }); a.p(el(13.4, 5, 4, 4), 'gold', { dark: 1 }); a.t(12, 3, 'KK.', 'K.K', 'K.K', 'KK.'); },
  hat: (a) => { a.p(po([5.6, 14.6], [8, 6], [14.6, 1], [13, 6.6], [15.2, 14.6]), 'purple'); a.p(el(10.2, 15.2, 8.8, 2.6), 'purple', { dark: 1, light: 0 }); a.f(re(5, 12, 15, 14), 'Y'); a.t(9, 7, '.F.', 'FFF', '.F.'); a.t(2, 3, '.F.', 'FFF', '.F.'); },
  spyglass: (a) => { a.p(ln(6.6, [4.8, 6.6], [8, 8.6]), 'gold', { dark: 1 }); a.p(ln(5.2, [9, 9.4], [12, 11.4]), 'brown', { dark: 1 }); a.p(ln(4, [13, 12.2], [16, 14.4]), 'gold', { dark: 1 }); a.p(ln(6.6, [3.4, 5.6], [3.8, 5.9]), 'gold', { dark: 1 }); a.p(el(2.6, 5, 2.2, 3.4), 'teal', { dark: 0 }); a.t(1, 3, '.W', 'W.'); a.p(el(17.2, 15.4, 1.4, 1.9), 'dark', { dark: 0 }); },
  sleeve: (a) => { a.p(po([11, 1.4], [18.6, 5], [13.4, 15.6], [6, 12]), 'white', { dark: 1 }); a.f(po([12.6, 5], [15.4, 6.4], [13.4, 10.4], [10.6, 9]), 'R'); a.p(po([0, 10.6], [6, 4.6], [15, 13.6], [9.6, 19.8], [0, 19.8]), 'teal'); a.p(ln(3, [6.2, 5.2], [14.4, 13.6]), 'gold', { dark: 1 }); a.f(ln(1, [2, 13], [6, 17]), 'q'); a.f(ln(1, [1, 17], [3, 19]), 'q'); },
  thoughts: (a) => { a.p(el(6, 7, 4.6, 4.2), 'white', { dark: 1, light: 0 }); a.p(el(13, 6, 5.2, 4.6), 'white', { dark: 1, light: 0 }); a.p(el(10, 10, 6, 3.8), 'white', { dark: 1, light: 0 }); a.f(el(6, 7, 4, 3.6), 'W'); a.f(el(12.6, 6, 4.6, 4), 'W'); a.p(el(5, 15.4, 1.9, 1.7), 'white', { dark: 0 }); a.p(el(2.4, 18, 1.2, 1.1), 'white', { dark: 0, light: 0 }); a.f(re(4, 6, 9, 8), 'R'); a.f(re(12, 6, 17, 8), 'g'); a.f(re(13.6, 4, 15.4, 10), 'g'); },
  sand: (a) => { a.p(po([0, 19.6], [4, 16], [7, 14.6], [10, 16], [14, 19.6]), 'gold', { dark: 1 }); a.f(re(6, 9, 7, 15), 'Y'); a.f(re(7, 9, 8, 14), 'F'); a.f(re(8, 9, 9, 15), 'y'); a.f(re(5, 11, 6, 14), 'y'); a.p(po([13, 1], [19.6, 0.4], [19.6, 9], [14, 9]), 'red', { dark: 1 }); a.p(re(12, 1.4, 14.4, 9), 'gold', { dark: 1 }); a.p(po([12, 1.6], [7, 1.2], [4, 3], [3.4, 7], [5, 9.6], [10, 9.8], [12, 8.6]), 'skin'); a.f(ln(1, [4.4, 5], [8, 5]), 'h'); a.f(ln(1, [4.4, 7], [8, 7]), 'h'); a.f(ln(1, [9, 3], [9, 8]), 'h'); a.t(1, 11, 'F'); a.t(11, 12, 'F'); a.t(12, 15, 'Y'); a.t(3, 13, 'Y'); },
  crown: (a) => { crown(a, 10, 14.6, 1); a.t(9, 9, 'OR', 'Rr'); a.t(4, 10, 'uQ', 'Q.'); a.t(14, 10, 'uQ', '.Q'); a.p(el(10, 1.8, 1.4, 1.4), 'red', { dark: 0 }); a.p(po([1, 16], [19, 16], [17.6, 19.4], [2.4, 19.4]), 'purple', { dark: 1 }); },
  fingers: (a) => { a.p(re(10, 2, 18, 13), 'white', { dark: 1 }); a.t(12, 4, 'QQ.', 'QQ.', '...', '.Q.'); a.p(po([1, 14], [5, 9.6], [12, 5.6], [13.4, 7], [9.6, 10], [14.4, 9], [15, 10.8], [10.4, 13], [14, 12.6], [14.2, 14.2], [8.6, 16.6], [4.4, 18.4]), 'dark'); a.p(po([0.6, 14], [3, 12], [6.4, 17.6], [3.4, 19.4]), 'red', { dark: 1 }); },
};
void both;

const grids = Object.fromEntries(Object.entries(THINGS).map(([id, draw]) => { const a = new Art(); draw(a); return [id, a.rows()]; }));
writeFileSync(new URL('../../apps/web/src/art/keepsakes.ts', import.meta.url), `// GENERATED by tools/pixel-art/keepsakes.mjs: the keepsakes of the Road (D-157). Letters: PALETTE in data.ts.
import type { KeepsakeId } from '@wizard/game-engine';
import type { Grid } from './data.ts';

export const THINGS: Record<KeepsakeId, Grid> = {
${Object.entries(grids).map(([id, g]) => `  ${id}: ${JSON.stringify(g)},`).join('\n')}
};
`);

writeFileSync(new URL('../../apps/web/src/art/crownsign.ts', import.meta.url), `// GENERATED by tools/pixel-art/keepsakes.mjs: the Crown, small, for the corner of its card (D-157).
import type { Grid } from './data.ts';

export const CROWN_SIGN: Grid = ${JSON.stringify(grids.crown)};
`);

if (process.argv[2]) {
  const palette = JSON.parse(/PALETTE[^=]*= ({.*?});/.exec(readFileSync(new URL('../../apps/web/src/art/data.ts', import.meta.url), 'utf8'))[1]);
  writeFileSync(process.argv[2], `<body style="margin:12px;background:#f7ecd2;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:12px;width:1240px">${Object.entries(grids).map(([id, g]) => `<div style="width:140px">${svg(g, 100, palette)}${svg(g, 40, palette)}<br>${id}</div>`).join('')}`);
}
