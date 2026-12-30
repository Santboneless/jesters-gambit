// The signs of the achievements (D-131), 18x18 like the suit icons and drawn the same way: shapes painted with the
// materials of kit32.py, an ink line around every part, light from the top left (kit.mjs). It runs
// without installing anything:   node tools/pixel-art/signs.mjs   writes apps/web/src/art/signs.ts
// With a file name it also writes a sheet to look at:   node tools/pixel-art/signs.mjs sheet.html
import { readFileSync, writeFileSync } from 'node:fs';
import { kit, svg } from './kit.mjs';

const N = 18;
const { each, el, re, po, ln, less, both, Art } = kit(N);

const hat = (a, x, y, s, mat) => { // a Sorcerer's hat with its brim at (x, y)
  a.p(po([x - 3.4 * s, y], [x - 1.2 * s, y - 6 * s], [x + 2.2 * s, y - 9 * s], [x + 1.6 * s, y - 5.5 * s], [x + 3.4 * s, y]), mat);
  a.p(el(x, y + 0.2 * s, 5.6 * s, 1.3 * s), mat, { dark: 1, light: 0 });
};
const card = (a, x0, y0, x1, y1) => a.p(re(x0, y0, x1, y1), 'bone', { dark: 1 });

const SIGNS = {
  // a game
  start: (a) => { card(a, 6, 2, 15, 15); a.p(re(3, 4, 11, 16), 'purple', { dark: 1 }); a.t(5, 6, '.F.F', 'F.F.', '.F.F', 'F.F.', '.F.F', 'F.F.', '.F.F', 'F.F.'); },
  win: (a) => { a.p(po([2, 13], [1.4, 4.5], [5.4, 8], [9, 2], [12.6, 8], [16.6, 4.5], [16, 13]), 'gold', { dark: 1 }); a.p(re(2, 13, 16, 16), 'gold', { dark: 1 }); a.t(8, 9, 'OR', 'Rr'); a.t(4, 10, 'uQ'); a.t(12, 10, 'uQ'); },
  comeback: (a) => { // a tortoise
    a.p(el(14.4, 8.4, 2.3, 2.2), 'green', { dark: 1 }); a.p(re(4, 12, 6, 15), 'green', { dark: 0 }); a.p(re(10, 12, 12, 15), 'green', { dark: 0 });
    a.p(less(el(7.8, 11.5, 6.4, 7.6), re(0, 12, 18, 18)), 'brown'); a.p(re(1, 12, 14, 13), 'bone', { dark: 0, light: 0 });
    a.t(5, 6, 'b.b', '.b.', 'b.b'); a.t(9, 8, 'b.b', '.b.'); a.t(3, 9, '.b', 'b.'); a.t(15, 7, 'K');
  },
  dice: (a) => { // the coin that decides a draw, crown up; its name is older than the coin (D-161)
    a.p(el(9, 9, 7.8, 7.8), 'gold', { dark: 2 }); a.p(el(9, 9, 5.6, 5.6), 'teal', { dark: 1, light: 0 });
    a.f(po([5.2, 12.4], [4.8, 6.6], [7.2, 8.8], [9, 5.4], [10.8, 8.8], [13.2, 6.6], [12.8, 12.4]), 'Y'); a.f(re(5, 11, 13, 12), 'F'); a.t(8, 9, 'RR');
  },
  hard: (a) => { // a bot that has had enough
    a.p(re(8, 1, 10, 4), 'metal', { dark: 0, light: 0 }); a.p(re(1, 8, 3, 13), 'metal', { dark: 1 }); a.p(re(15, 8, 17, 13), 'metal', { dark: 1 }); a.p(re(3, 4, 15, 16), 'metal', { dark: 1 });
    a.t(5, 7, 'K.K', '.K.', 'K.K'); a.t(10, 7, 'K.K', '.K.', 'K.K'); a.t(5, 12, '.KK.KK.', 'K..K..K'); a.t(12, 3, 'uQ', 'Qq'); a.t(13, 2, 'u');
  },
  // the bids
  clean: (a) => { a.p(re(4, 3, 14, 15), 'bone', { dark: 1 }); a.p(re(2, 2, 15, 4), 'bone', { dark: 1 }); a.p(re(3, 14, 16, 16), 'bone', { dark: 1 }); a.f(ln(1.9, [6.2, 9.2], [8.4, 11.6], [12.2, 6.4]), 'g'); },
  row: (a) => { // ten on the slate
    a.p(re(1, 2, 17, 16), 'brown', { dark: 1 }); a.f(re(2, 3, 16, 15), 'K'); a.f(re(3, 4, 15, 14), 'd');
    for (const y of [5, 10]) { for (const x of [4, 7, 10, 13]) a.f(re(x, y, x + 1, y + 3), 'W'); a.f(re(3, y + 1, 15, y + 2), 'Y'); }
  },
  zero: (a) => { // a ghost
    a.p(po([3, 16], [3, 7.4], [5, 3.4], [9, 1.6], [13, 3.4], [15, 7.4], [15, 16], [13, 14], [11, 16], [9, 14], [7, 16], [5, 14]), 'white', { dark: 1 });
    a.t(6, 6, 'KK..KK', 'KK..KK', 'KK..KK'); a.f(el(9, 11.4, 1.3, 1.3), 'K'); },
  five: (a) => { a.p(po([1, 2], [17, 2], [17, 12], [8.5, 12], [4, 16.6], [4.6, 12], [1, 12]), 'white', { dark: 1 }); a.t(7, 4, 'RRRR', 'R...', 'RRR.', '...R', '...R', 'RRR.'); },
  all: (a) => { a.p(re(2, 8, 16, 15), 'brown', { dark: 1 }); a.f(re(2, 11, 16, 12), 'H'); a.p(po([2, 5], [16, 5], [16, 9], [14.5, 10], [13, 8.6], [11, 10.4], [9, 8.6], [7, 10], [5, 8.6], [3.5, 9.6], [2, 8.6]), 'white', { dark: 1 }); a.p(el(9, 3.4, 1.8, 1.7), 'red', { dark: 1 }); a.p(re(1, 15, 17, 16), 'metal', { dark: 0, light: 0 }); },
  only: (a) => { a.p(re(7, 7, 12, 15), 'white', { dark: 2 }); a.t(9, 5, 'K', 'K'); a.p(po([9.6, 0.6], [11.6, 3.6], [9.6, 5.6], [7.6, 3.6]), 'fire', { dark: 1 }); a.p(re(4, 14, 15, 16), 'gold', { dark: 1 }); a.p(el(3.4, 13.4, 1.6, 1.6), 'gold', { dark: 0 }); },
  everyone: (a) => { a.p(po([9, 16.2], [2, 9], [1.4, 5.4], [3.4, 2.6], [6.6, 2.4], [9, 4.8], [11.4, 2.4], [14.6, 2.6], [16.6, 5.4], [16, 9]), 'red'); a.t(4, 5, 'WW', 'W'); },
  // the tricks
  last: (a) => { a.p(po([4, 3], [14, 3], [13.4, 6], [10.2, 9], [13.4, 12], [14, 15], [4, 15], [4.6, 12], [7.8, 9], [4.6, 6]), 'white', { dark: 1 }); a.f(po([6, 5.6], [12, 5.6], [9.6, 8.4], [8.4, 8.4]), 'Y'); a.f(re(9, 8, 10, 12), 'Y'); a.f(po([5.4, 14], [9, 11], [12.8, 14]), 'Y'); a.p(re(2, 1, 16, 3), 'brown', { dark: 1 }); a.p(re(2, 15, 16, 17), 'brown', { dark: 1 }); },
  one: (a) => { // a mouse
    a.f(ln(1.1, [3.4, 14.4], [1, 12.4], [1.4, 9], [3, 7.6]), 'K'); a.p(el(7, 11.4, 5.2, 4.4), 'stone'); a.p(po([8.6, 8.4], [12, 6.8], [17, 11.6], [15.6, 14], [9.6, 15.4]), 'stone', { dark: 1, light: 0 });
    a.f(re(8, 9, 10, 14), 'N'); a.p(el(9.6, 5.6, 2.8, 2.8), 'stone', { dark: 0 }); a.f(el(9.8, 5.8, 1.6, 1.6), 'k'); a.t(12, 9, 'KK', 'KK'); a.t(12, 9, 'W'); a.t(16, 11, 'R', 'R'); a.t(4, 15, 'kkk'); a.t(11, 15, 'kkk');
  },
  served: (a) => { a.p(less(el(9, 13, 7, 8.6), re(0, 13, 18, 18)), 'gold'); a.p(re(1, 13, 17, 16), 'brown', { dark: 1 }); a.p(re(8, 2, 10, 4), 'gold', { dark: 0, light: 0 }); a.p(el(9, 2, 1.8, 1), 'gold', { dark: 0, light: 0 }); a.f(ln(1.2, [4.6, 10], [6.6, 7]), 'W'); },
  jester: (a) => { a.p(po([3, 12], [5, 5], [2, 4.4], [5.4, 2.2], [9.4, 5.4], [9.4, 12]), 'purple', { dark: 1 }); a.p(po([15, 12], [13, 5], [16, 4.4], [12.6, 2.2], [8.6, 5.4], [8.6, 12]), 'gold', { dark: 1 }); a.p(re(3, 12, 15, 15), 'red', { dark: 1 }); a.p(el(1.9, 5.6, 1.4, 1.4), 'gold', { dark: 0 }); a.p(el(16.1, 5.6, 1.4, 1.4), 'gold', { dark: 0 }); a.t(5, 13, 'F..F..F'); },
  hats: (a) => { hat(a, 13, 8.6, 0.72, 'teal'); hat(a, 5, 8.6, 0.72, 'red'); hat(a, 9, 15.4, 0.95, 'purple'); a.t(8, 11, 'F'); },
  fools: (a) => { // three bells from three caps
    for (const [x, y, mat] of [[4.5, 5.5, 'purple'], [13.5, 5.5, 'red'], [9, 12.5, 'gold']]) { a.p(re(x - 1, y - 4.5, x + 1, y - 2), 'gold', { dark: 0, light: 0 }); a.p(el(x, y, 3.4, 3.2), mat, { dark: 1 }); a.f(re(x - 2, y + 0.5, x + 2, y + 1.5), 'K'); a.f(re(x - 0.5, y + 1.5, x + 0.5, y + 2.5), 'K'); }
  },
  giant: (a) => { // a sling, and the stone in it
    a.p(ln(2.4, [9, 17], [9, 10.6]), 'brown', { dark: 1 }); a.p(ln(2.2, [9, 11], [4, 6], [3.6, 2.6]), 'brown', { dark: 1 }); a.p(ln(2.2, [9, 11], [14, 6], [14.4, 2.6]), 'brown', { dark: 1 });
    a.f(ln(1.1, [4, 4], [9, 7]), 'R'); a.f(ln(1.1, [14, 4], [9, 7]), 'R'); a.p(el(9, 6.4, 2.3, 2.1), 'stone', { dark: 1 });
  },
  wedding: (a) => { // two rings
    const ring = (x, y) => less(el(x, y, 5, 5), el(x, y, 3, 3));
    a.p(ring(6.2, 11.4), 'gold', { dark: 1 }); a.p(ring(11.8, 11.4), 'metal', { dark: 1 }); a.f(both(ring(6.2, 11.4), re(6, 5, 12, 11)), 'Y');
    a.p(po([4, 5.2], [6.2, 7.6], [8.4, 5.2], [7.2, 3.2], [5.2, 3.2]), 'teal', { dark: 1 }); a.p(po([9.8, 5.2], [12, 7.6], [14.2, 5.2], [13, 3.2], [11, 3.2]), 'red', { dark: 1 });
  },
  // modes, story, daily deal, friends
  modes: (a) => {
    const wheel = el(9, 9, 7.6, 7.6);
    a.p(wheel, 'gold', { dark: 1 });
    ['R', 'W', 'Q', 'W', 'P', 'W', 'G', 'W'].forEach((c, i) => { const q = (k) => [9 + 12 * Math.cos((k * Math.PI) / 4 - 0.39), 9 + 12 * Math.sin((k * Math.PI) / 4 - 0.39)]; const slice = po([9, 9], q(i), q(i + 1)); const inner = el(9, 9, 6, 6); a.f(each((x, y) => slice[y][x] && inner[y][x]), c); });
    a.p(el(9, 9, 1.7, 1.7), 'gold', { dark: 0, light: 0 }); a.p(po([7.4, 0], [10.6, 0], [9, 3.6]), 'ink', { ink: false });
  },
  sealed: (a) => { a.p(po([5, 9], [2.4, 17], [5.4, 15.6], [7.6, 17.4], [9, 12]), 'gold', { dark: 1 }); a.p(po([13, 9], [15.6, 17], [12.6, 15.6], [10.4, 17.4], [9, 12]), 'gold', { dark: 1 }); a.p(el(9, 7, 6.4, 6), 'red'); a.f(less(el(9, 7, 4.3, 4), el(9, 7, 3.3, 3)), 'r'); a.t(8, 5, 'FF', 'FF', 'FF', 'FF'); a.t(7, 6, 'F..F', 'F..F'); },
  boss: (a) => { // two swords, laid down
    for (const m of [(x) => x, (x) => N - x]) { const q = (...p) => p.map(([x, y]) => [m(x), y]); a.p(ln(2.3, ...q([3, 3], [11.6, 11.6])), 'metal', { dark: 1 }); a.p(ln(1.9, ...q([12, 12], [15.2, 15.2])), 'brown', { dark: 0, light: 0 }); a.p(ln(1.7, ...q([9.6, 14], [14, 9.6])), 'gold', { dark: 0 }); } },
  nine: (a) => { a.f(re(1, 1, 17, 9), 'u'); a.f(re(1, 9, 17, 17), 'G'); a.p(po([1, 9], [5, 3.4], [9, 9]), 'stone', { dark: 1 }); a.p(po([7, 9], [12, 1.6], [17, 9]), 'stone', { dark: 1 }); a.t(11, 2, 'WW', 'WW'); a.f(re(1, 9, 17, 10), 'g'); a.f(po([5, 17], [13, 17], [8.6, 13], [11.4, 11], [10.6, 10], [8.8, 10], [9, 11], [5.4, 13]), 'E'); const box = re(1, 1, 17, 17); a.g = each((x, y) => (box[y][x] ? a.g[y][x] : '.')); a.set((x, y) => !box[y][x], 'K'); for (const [x, y] of [[0, 0], [17, 0], [0, 17], [17, 17]]) a.g[y][x] = '.'; },
  stars: (a) => { const star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 3.7 : 8.6; const w = (i * Math.PI) / 5 - Math.PI / 2; return [9 + r * Math.cos(w), 9.6 + r * Math.sin(w)]; }); a.p(po(...star), 'gold'); a.t(11, 9, 'K.', '.K', 'K.'); },
  secret: (a) => { hat(a, 9, 14.6, 1.45, 'purple'); a.f(re(4, 12, 14, 13), 'Y'); a.t(8, 7, '.F.', 'FFF', '.F.'); },
  run: (a) => { a.p(re(2, 3, 16, 15), 'bone', { dark: 1 }); for (const x of [4.6, 8.6, 12.6]) a.f(ln(1.9, [x + 0.8, 5.4], [x - 0.2, 12.8]), 'R'); a.p(re(1, 1, 17, 3), 'brown', { dark: 1 }); a.p(re(1, 15, 17, 17), 'brown', { dark: 1 }); },
  close: (a) => { const heart = po([9, 16.6], [1.6, 8.6], [2, 4], [5.6, 2], [9, 4.6], [12.4, 2], [16, 4], [16.4, 8.6]); a.p(heart, 'dark', { dark: 1 }); a.f(less(heart, re(0, 0, 18, 13)), 'R'); a.f(less(heart, re(0, 0, 18, 12), re(0, 13, 18, 18)), 'O'); a.t(4, 5, 'WW', 'W.'); },
  road: (a) => { a.p(po([5, 2], [11.6, 2], [11.4, 9], [16.4, 11.4], [16.6, 14.6], [4.4, 14.6]), 'brown'); a.p(re(3, 14, 17, 17), 'dark', { dark: 1 }); a.p(re(4, 1, 13, 4), 'gold', { dark: 1 }); a.t(9, 6, 'YY', '..', 'YY', '..', '.YY'); },
  walked: (a) => { // up the hill, and there is a flag
    a.p(less(el(9, 17, 8.6, 9), re(0, 17, 18, 18)), 'green', { dark: 1 }); a.f(po([5, 17], [10.6, 17], [9.4, 14], [11.4, 11.6], [9.6, 9], [8.6, 9], [8.8, 11.6], [6.4, 14]), 'E');
    a.p(re(8, 0, 10, 10), 'brown', { dark: 0, light: 0 }); a.p(po([10, 1], [16.6, 3.6], [10, 6.4]), 'red', { dark: 1 });
  },
  fifteen: (a) => { // a milestone
    a.p(re(1, 14, 17, 17), 'green', { dark: 1 }); a.p(po([3, 15], [3, 6], [5, 2.6], [9, 1], [13, 2.6], [15, 6], [15, 15]), 'stone', { dark: 1 });
    a.t(5, 5, '.F.FFF', 'FF.F..', '.F.FF.', '.F...F', '.F...F', 'FFFFF.');
  },
  daily: (a) => { for (let i = 0; i < 8; i++) { const w = (i * Math.PI) / 4; a.p(ln(1.5, [9 + 6 * Math.cos(w), 9 + 6 * Math.sin(w)], [9 + 7.4 * Math.cos(w), 9 + 7.4 * Math.sin(w)]), 'fire', { dark: 0, light: 0 }); } a.p(el(9, 9, 4.7, 4.7), 'gold', { dark: 1 }); a.t(7, 7, 'K..K', 'K..K', '....', 'K..K', '.KK.'); },
  week: (a) => { a.p(less(el(13.4, 10.4, 3.4, 3.8), el(13.4, 10.4, 1.7, 2)), 'brown', { dark: 0 }); a.p(re(3, 5, 13, 16), 'brown', { dark: 1 }); a.f(re(3, 13, 13, 14), 'M'); a.f(re(3, 8, 13, 9), 'M'); a.p(po([2.4, 7], [2.4, 4], [4.6, 2.2], [7, 3], [9.4, 1.6], [12, 2.6], [13.6, 4.4], [13.4, 6.6], [11.4, 6.4], [10, 8.8], [8.6, 6.6], [6, 6.8]), 'white', { dark: 1 }); },
  odd: (a) => { // three of a kind, and one that isn't
    for (const [x, y] of [[2, 2], [10, 2], [2, 10]]) a.p(re(x, y, x + 6, y + 6), 'teal', { dark: 1 });
    a.p(el(13, 13, 3.8, 3.8), 'gold', { dark: 1 }); a.t(11, 11, 'K..K', '....', 'K..K', '.KK.');
  },
  friends: (a) => { a.p(po([9, 16], [9.6, 11.4], [12.6, 10], [15.6, 11.4], [17, 16]), 'teal', { dark: 1 }); a.p(el(12.8, 6.6, 2.9, 3.1), 'skin', { dark: 1 }); a.p(po([1, 17], [1.8, 12], [5.4, 10.4], [9.2, 12], [10.2, 17]), 'red', { dark: 1 }); a.p(el(5.6, 6.6, 3.5, 3.7), 'skin', { dark: 1 }); a.f(less(el(5.6, 5.8, 3.6, 3.8), re(0, 5, 18, 18)), 'B'); a.f(less(el(12.8, 5.8, 3, 3.2), re(0, 5, 18, 18)), 'Y'); a.t(4, 6, 'K..K'); a.t(12, 6, 'K..K'); a.t(4, 8, 'KKK'); a.t(12, 8, 'KKK'); },
  rival: (a) => { a.p(re(6, 10, 12, 13), 'gold', { dark: 1 }); a.p(less(el(3.6, 5.6, 2.6, 3), el(3.6, 5.6, 1.2, 1.6)), 'gold', { dark: 0 }); a.p(less(el(14.4, 5.6, 2.6, 3), el(14.4, 5.6, 1.2, 1.6)), 'gold', { dark: 0 }); a.p(po([4, 2], [14, 2], [13.4, 7.6], [11, 10.6], [7, 10.6], [4.6, 7.6]), 'gold'); a.p(re(4, 14, 14, 16), 'brown', { dark: 1 }); a.t(7, 4, 'KKK', '..K', '.KK', '...', '.K.'); },
  // the easter eggs
  tickled: (a) => { // a feather
    a.p(po([4, 14], [4, 9], [8, 4], [15.6, 1.4], [15.4, 7], [11.4, 12], [7, 14]), 'teal', { dark: 1 }); a.f(ln(1.1, [2, 16.4], [13.4, 4.2]), 'W'); a.t(9, 11, 'K.', '.K'); a.t(6, 6, 'K'); a.p(ln(1.2, [1.6, 16.6], [3.4, 14.6]), 'bone', { dark: 0, light: 0 });
  },
  knock: (a) => { // a door with a knocker
    a.p(po([2, 17], [2, 7], [4.4, 2.8], [9, 1], [13.6, 2.8], [16, 7], [16, 17]), 'stone', { dark: 1 }); a.p(po([4, 17], [4, 7.6], [6, 4.4], [9, 3.2], [12, 4.4], [14, 7.6], [14, 17]), 'brown', { dark: 1 });
    a.f(re(7, 4, 8, 17), 'b'); a.f(re(11, 5, 12, 17), 'b'); a.p(less(el(9, 11, 2.6, 2.6), el(9, 11, 1.3, 1.3)), 'gold', { dark: 0 }); a.p(re(8, 7, 10, 9), 'gold', { dark: 0, light: 0 });
  },
  magic: (a) => { // a wand, and what comes out of it
    a.p(ln(2.4, [2.4, 15.6], [10, 8]), 'dark', { dark: 1 }); a.p(ln(2.4, [9, 9], [10.8, 7.2]), 'white', { dark: 0, light: 0 });
    a.t(11, 2, '..F..', '..F..', 'FFWFF', '..F..', '..F..'); a.t(5, 3, '.l.', 'lWl', '.l.'); a.t(14, 10, '.u.', 'uWu', '.u.'); a.t(9, 0, 'Y'); a.t(16, 8, 'Y'); a.t(3, 8, 'Y');
  },
  poke: (a) => { // a cat
    a.p(po([2.4, 9], [2.4, 1.6], [6.4, 4.4], [11.6, 4.4], [15.6, 1.6], [15.6, 9], [14.4, 13.6], [9, 16.4], [3.6, 13.6]), 'dark', { dark: 1 }); a.t(3, 4, 'h', 'hh'); a.t(13, 4, '.h', 'hh');
    a.t(4, 8, 'YYYY', 'YYKY', '.YY.'); a.t(10, 8, 'YYYY', 'YKYY', '.YY.'); a.t(8, 11, 'hh'); a.t(7, 13, 'W..W', '.WW.');
  },
  // not found yet
  hidden: (a) => { a.p(re(3, 1, 15, 17), 'purple', { dark: 1 }); a.t(7, 4, '.FF.', 'F..F', '...F', '..F.', '.F..', '....', '.F..'); },
};

const grids = Object.fromEntries(Object.entries(SIGNS).map(([id, draw]) => { const a = new Art(); draw(a); return [id, a.rows()]; }));
writeFileSync(new URL('../../apps/web/src/art/signs.ts', import.meta.url), `// GENERATED by tools/pixel-art/signs.mjs: the signs of the achievements (D-131). Letters: PALETTE in data.ts.
import type { AchievementId } from '@wizard/game-engine';
import type { Grid } from './data.ts';

export const SIGNS: Record<AchievementId | 'hidden', Grid> = {
${Object.entries(grids).map(([id, g]) => `  ${id}: ${JSON.stringify(g)},`).join('\n')}
};
`);

if (process.argv[2]) {
  const palette = JSON.parse(/PALETTE[^=]*= ({.*?});/.exec(readFileSync(new URL('../../apps/web/src/art/data.ts', import.meta.url), 'utf8'))[1]);
  writeFileSync(process.argv[2], `<body style="background:#f7ecd2;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:14px;width:1180px">${Object.entries(grids).map(([id, g]) => `<div>${svg(g, 108, palette)}${svg(g, 36, palette)}<br>${id}</div>`).join('')}`);
}
