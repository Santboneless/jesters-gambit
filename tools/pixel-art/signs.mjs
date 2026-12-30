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
  // modes, the story, the Road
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
  // new with the journey (D-199). More of cards, bids and modes
  crowd: (a) => { // seven around a table, from above
    a.p(el(9, 9, 5.4, 5.4), 'brown', { dark: 1 }); a.p(el(9, 9, 3.4, 3.4), 'green', { ink: false, dark: 1 });
    ['red', 'gold', 'teal', 'purple', 'white', 'fire', 'metal'].forEach((m, i) => { const w = (i * 2 * Math.PI) / 7 - Math.PI / 2; a.p(el(9 + 6.7 * Math.cos(w), 9 + 6.7 * Math.sin(w), 1.7, 1.7), m, { dark: 0 }); });
  },
  robbed: (a) => { // a big card with a mask, and the small one that has it now
    card(a, 2, 2, 11, 14); a.t(4, 4, 'K.KK', 'K..K', 'K.KK', 'K..K', 'K.KK'); a.f(re(3, 11, 10, 12), 'e');
    a.p(re(10, 8, 16, 17), 'gold', { dark: 1 }); a.t(12, 10, '.R', 'RR', '.R', '.R', '.R');
  },
  mix: (a) => { // everything into one pot
    a.p(less(el(9, 10, 7, 6.8), re(0, 0, 18, 8)), 'dark', { dark: 1 }); a.p(re(1, 7, 17, 9), 'metal', { dark: 1 });
    a.p(re(3, 1, 7, 5), 'white', { dark: 1 }); a.t(4, 2, 'K.', '.K'); a.p(el(13, 4, 2.2, 2.2), 'gold', { dark: 1 }); a.p(po([9, 0.6], [11, 6], [7.6, 6]), 'purple', { dark: 0 });
    a.t(4, 11, 'f', 'f');
  },
  bets: (a) => { // a crystal ball
    a.p(po([4, 17], [5.6, 13], [12.4, 13], [14, 17]), 'gold', { dark: 1 }); a.p(el(9, 7.6, 6.6, 6.6), 'purple', { dark: 2 });
    a.f(el(8.8, 8, 3.6, 3.6), 'P'); a.t(7, 5, '.FF.', 'F..F', '...F', '..F.', '....', '..F.'); a.t(4, 4, '.a', 'a');
  },
  // the story
  sixteen: (a) => { // a wall with every place taken
    a.p(re(2, 2, 16, 16), 'brown', { dark: 1 }); a.f(re(3, 3, 15, 15), 'd');
    const c = 'RYGQPOWGQRYPWOQR';
    for (let i = 0; i < 16; i++) { const [x, y] = [3 + 3 * (i % 4), 3 + 3 * Math.floor(i / 4)]; a.f(re(x, y, x + 2, y + 2), c[i]); a.f(re(x + 1, y + 1, x + 2, y + 2), { R: 'r', Y: 'y', G: 'g', Q: 'q', P: 'p', O: 'R', W: 'w' }[c[i]]); }
  },
  quick: (a) => { // a door that swings shut again
    a.p(re(3, 1, 14, 17), 'stone', { dark: 1 }); a.f(re(5, 3, 12, 17), 'K'); a.p(po([5, 3], [9.4, 4.6], [9.4, 17.4], [5, 16.4]), 'brown', { dark: 1 }); a.t(8, 10, 'F');
    for (const [y, n] of [[5, 2], [9, 3], [13, 2]]) a.f(re(15, y, 15 + n, y + 1), 'n');
  },
  promise: (a) => { // a hand on the heart: a scroll without a blot, sealed
    a.p(el(9, 9, 7.6, 7.6), 'red', { dark: 2 }); a.p(el(9, 9, 5.2, 5.2), 'red', { light: 0, dark: 0 }); a.f(el(9, 9, 5.2, 5.2), 'r');
    a.f(ln(1.9, [6, 9.2], [8.2, 11.6], [12.2, 6.2]), 'H');
  },
  thread: (a) => { // hanging by a thread
    a.p(re(9, 0, 10, 5), 'white', { dark: 0, light: 0 }); a.p(po([9, 16.8], [2.6, 10.4], [3, 6.8], [5.8, 5.2], [9, 7.4], [12.2, 5.2], [15, 6.8], [15.4, 10.4]), 'red', { dark: 1 });
    a.f(ln(0.9, [9.5, 7], [7.6, 10], [10.4, 11.4], [8.6, 15.6]), 'K'); a.t(4, 7, 'WW', 'W');
  },
  hundred: (a) => { // a hammer that has hit
    a.p(ln(2, [4, 15.4], [10.4, 8]), 'brown', { dark: 0, light: 0 }); a.p(po([6.6, 4.4], [10.6, 1], [16.8, 7.8], [13, 11.4]), 'metal', { dark: 2 });
    a.t(1, 3, 'F..F', '.F..', '....', 'FF..'); a.t(12, 13, 'F..F', '.F..', '...F');
  },
  revenge: (a) => { // five strokes on the wall, and a sixth
    a.p(re(1, 2, 17, 16), 'stone', { dark: 1 }); for (const x of [3, 5, 7, 9]) a.f(re(x, 5, x + 1, 13), 'K'); a.f(ln(1.2, [2.4, 12], [11, 5.6]), 'K'); a.f(re(13, 4, 15, 14), 'R'); a.f(re(14, 4, 15, 14), 'r');
  },
  gold: (a) => { // a telescope and three stars
    a.p(ln(3.6, [3, 14], [8, 9.6]), 'brown', { dark: 1 }); a.p(ln(4.8, [8.4, 9.4], [12.4, 5.8]), 'gold', { dark: 1 }); a.p(po([5, 17.4], [8, 12], [11, 17.4], [9.6, 17.4], [8, 14.6], [6.4, 17.4]), 'dark', { dark: 0, light: 0 });
    a.t(1, 2, '.F.', 'FFF', '.F.'); a.t(7, 0, '.F.', 'FFF', '.F.'); a.t(14, 11, '.F.', 'FFF', '.F.');
  },
  hardway: (a) => { // steps, and every one is higher
    a.p(po([1, 17], [1, 14], [5, 14], [5, 11], [9, 11], [9, 7], [13, 7], [13, 2], [17, 2], [17, 17]), 'stone', { dark: 1 });
    a.f(re(1, 14, 5, 15), 'H'); a.f(re(5, 11, 9, 12), 'H'); a.f(re(9, 7, 13, 8), 'H'); a.f(re(13, 2, 17, 3), 'H');
    a.t(2, 8, '.RRR', '..RR', '.R.R', 'R...');
  },
  broth: (a) => { // a full spoon
    a.p(ln(2, [9.4, 8.6], [15.6, 2.4]), 'brown', { dark: 0, light: 0 }); a.p(el(6.4, 11.4, 5.6, 4.6), 'metal', { dark: 1 }); a.f(el(6.4, 11, 3.9, 2.9), 'G'); a.f(el(6.4, 11.8, 3.6, 2), 'g');
    a.t(4, 9, 'i..', '..i', '.i.'); a.t(4, 2, '.I.', 'I..', '.I.', 'I..'); a.t(8, 14, '.G', '.G', '.g');
  },
  heads: (a) => { // three necks, three sore heads
    a.p(ln(2.6, [3.6, 9], [4.4, 13], [9, 16.4]), 'green', { dark: 0 }); a.p(ln(2.6, [14.4, 9], [13.6, 13], [9, 16.4]), 'green', { dark: 0 }); a.p(ln(3, [9, 6], [9, 17]), 'green', { dark: 1 });
    for (const [x, y] of [[3.5, 7.5], [14.5, 7.5], [9, 4]]) a.p(el(x, y, 3.1, 2.7), 'green', { dark: 1 });
    for (const [x, y] of [[1, 6], [12, 6], [7, 3]]) a.t(x, y, 'RK.KR', '.....', '.KKK.');
    a.t(8, 0, 'FF'); a.t(2, 4, 'FF'); a.t(14, 4, 'FF');
  },
  fire: (a) => { // a flame
    a.p(po([9, 0.6], [13.4, 5.6], [14.2, 3.8], [16, 9.6], [14, 15.4], [9, 17.2], [4, 15.4], [2, 9.6], [4.4, 5], [6, 7.4]), 'red', { dark: 1 });
    a.f(po([9.4, 5.6], [13, 10.6], [11.6, 15], [9, 16], [6, 15], [4.8, 10.6], [7, 11.4]), 'O'); a.f(po([9, 10], [11, 13], [10, 15.6], [8, 15.6], [7, 13]), 'F');
  },
  sword: (a) => { // a shield with a scratch
    a.p(po([9, 17], [3, 12], [2, 3], [9, 1.4], [16, 3], [15, 12]), 'teal', { dark: 2 }); a.f(re(8, 3, 10, 15), 'F'); a.f(re(4, 6, 14, 8), 'F');
    a.f(ln(1.3, [3.6, 13], [14.4, 3.4]), 'K'); a.f(ln(0.7, [4.4, 13], [15, 3.8]), 'W');
  },
  mates: (a) => { // two hats, one knot: two fists that touch
    a.p(po([0, 6], [5, 6], [8.6, 7], [8.6, 12], [5, 13], [0, 13]), 'skin', { dark: 1 }); a.p(po([18, 6], [13, 6], [9.6, 7], [9.6, 12], [13, 13], [18, 13]), 'skin', { dark: 1 });
    a.p(re(0, 5, 4, 14), 'red', { dark: 1 }); a.p(re(14, 5, 18, 14), 'teal', { dark: 1 }); a.t(5, 8, 'hhh', '...', 'hhh'); a.t(10, 8, 'hhh', '...', 'hhh');
    a.t(7, 1, 'F..F', '.FF.', '....'); a.t(8, 15, 'FF', 'FF');
  },
  guests: (a) => { // a bowl, upside down
    a.p(re(1, 14, 17, 16), 'white', { dark: 1 }); a.p(less(el(9, 13.6, 6.6, 7), re(0, 14, 18, 18)), 'metal', { dark: 2 }); a.p(re(7, 5, 11, 7), 'metal', { dark: 0 });
    a.t(3, 15, 'O.OOO.O.OO'); a.t(4, 2, 'K..K', '.KK.', 'K..K'); a.t(11, 1, 'K.K', '.K.', 'K.K');
  },
  dry: (a) => { // an empty goblet
    a.p(re(8, 10, 10, 15), 'gold', { dark: 0, light: 0 }); a.p(po([4, 17], [5.4, 14.6], [12.6, 14.6], [14, 17]), 'gold', { dark: 1 }); a.p(po([3, 2], [15, 2], [14, 8], [11, 11], [7, 11], [4, 8]), 'gold', { dark: 2 });
    a.f(el(9, 3, 5, 1.3), 'K'); a.f(re(5, 4, 13, 5), 'b'); a.t(8, 12, 'r'); a.t(12, 8, 'r');
  },
  encore: (a) => { // a stone with somebody under it who stays there
    a.p(re(1, 14, 17, 17), 'green', { dark: 1 }); a.p(po([4, 15], [4, 6], [6, 3], [9, 2], [12, 3], [14, 6], [14, 15]), 'stone', { dark: 1 });
    a.t(6, 6, 'KKKKKK', '.K..K.', '.K..K.', '.K..K.', '.K..K.', 'KKKKKK'); a.t(2, 12, '..i', 'i.G'); a.t(15, 12, 'i', 'G');
  },
  // the Road
  single: (a) => { // a fist, once
    a.p(po([4, 7], [6, 4.4], [13, 4.4], [14.6, 6.6], [14.6, 11], [11.6, 13], [6, 13], [4, 11]), 'skin', { dark: 1 }); for (const x of [7, 9, 11]) a.f(re(x, 5, x + 1, 8), 'h'); a.f(re(6, 9, 12, 10), 'h');
    a.p(re(6, 13, 12, 17), 'red', { dark: 1 }); a.t(0, 2, 'F..', '.F.', '...', 'FF.'); a.t(15, 2, '..F', '.F.', '...', '.FF'); a.t(8, 0, 'F', 'F');
  },
  endless: (a) => { // a road that lies on its side
    const ring = (x) => less(el(x, 9, 4.8, 4.6), el(x, 9, 1.9, 1.7));
    a.p(ring(5), 'gold', { dark: 1 }); a.p(ring(13), 'gold', { dark: 1 }); a.p(ln(2.4, [6.6, 6.6], [11.4, 11.4]), 'gold', { dark: 0, light: 0 }); a.f(ln(0.9, [6.4, 6.2], [11, 10.8]), 'F');
  },
  laurels: (a) => { // a wreath
    for (const s of [-1, 1]) for (const [x, y] of [[3, 14.4], [5.4, 11.8], [6.4, 8.4], [5.8, 5], [4, 2.4]]) a.p(el(9 + s * x, y, 1.7, 1.5), 'green', { dark: 1 });
    a.p(re(7, 15, 11, 17), 'red', { dark: 1 }); a.t(7, 6, '.F.', 'FFF', '.F.'); a.t(7, 10, '.Y.', 'YYY', '.Y.');
  },
  norest: (a) => { // a chair, crossed out
    a.p(re(4, 1, 6, 17), 'brown', { dark: 0 }); a.p(re(12, 9, 14, 17), 'brown', { dark: 0 }); a.p(re(4, 8, 14, 10), 'brown', { dark: 1 }); a.p(re(4, 3, 7, 5), 'brown', { dark: 0 });
    a.f(ln(3.4, [2.4, 15.6], [15.6, 2.4]), 'K'); a.f(ln(1.9, [2.4, 15.6], [15.6, 2.4]), 'R');
  },
  noshield: (a) => { // a coat that stays on its hook
    a.p(re(8, 0, 10, 3), 'metal', { dark: 0, light: 0 }); a.p(po([9, 2], [13, 4], [16.6, 11], [14, 12.6], [13, 10.4], [13.4, 17], [4.6, 17], [5, 10.4], [4, 12.6], [1.4, 11], [5, 4]), 'purple', { dark: 1 });
    a.f(re(9, 5, 10, 17), 'K'); a.t(7, 7, 'F', '.', '.', 'F', '.', '.', 'F');
  },
  candle: (a) => { // one that has nearly burnt down
    a.p(po([9, 1.4], [11.6, 5.6], [9, 8.4], [6.4, 5.6]), 'fire', { dark: 1 }); a.f(re(9, 7, 10, 10), 'K'); a.p(re(6, 10, 12, 14), 'white', { dark: 1 }); a.p(el(9, 14.6, 6.6, 2.2), 'gold', { dark: 1 }); a.t(5, 11, 'W', 'W', 'w'); a.t(12, 12, 'w');
  },
  coinsave: (a) => { // the coin with a heart
    a.p(el(9, 9, 7.8, 7.8), 'gold', { dark: 2 }); a.p(el(9, 9, 5.6, 5.6), 'gold', { light: 0, dark: 0 }); a.f(el(9, 9, 5.6, 5.6), 'y');
    a.f(po([9, 13.8], [4.6, 9], [5.4, 6], [7.4, 5.6], [9, 7], [10.6, 5.6], [12.6, 6], [13.4, 9]), 'R'); a.t(6, 7, 'W');
  },
  coinloss: (a) => { // the coin with a skull
    a.p(el(9, 9, 7.8, 7.8), 'metal', { dark: 2 }); a.f(el(9, 9, 5.8, 5.8), 'd'); a.f(el(9, 8, 3.8, 3.5), 'H'); a.f(re(7, 10, 11, 13), 'H'); a.t(6, 7, '.KK.KK', '.KK.KK'); a.t(8, 10, '.K'); a.t(7, 12, 'K.K');
  },
  times: (a) => { // a slate that says so
    a.p(re(1, 2, 17, 16), 'brown', { dark: 1 }); a.f(re(3, 4, 15, 14), 'd'); a.t(4, 7, 'Y..Y', '.YY.', '.YY.', 'Y..Y'); a.t(10, 5, 'WWWW', 'W...', 'WWW.', '...W', '...W', 'W..W', '.WW.');
  },
  thousand: (a) => { // a bang
    const star = Array.from({ length: 20 }, (_, i) => { const r = i % 2 ? 5 : i % 4 ? 7.4 : 9; const w = (i * Math.PI) / 10; return [9 + r * Math.cos(w), 9 + r * Math.sin(w)]; });
    a.p(po(...star), 'red', { dark: 1 }); a.f(el(9, 9, 4.6, 4.6), 'O'); a.f(el(9, 9, 3, 3), 'F'); a.f(el(9, 9, 1.4, 1.4), 'H');
  },
  alike: (a) => { // three hearts in a bag's mouth: all the same
    a.p(po([3, 7], [15, 7], [16.6, 15], [14, 17], [4, 17], [1.4, 15]), 'brown', { dark: 1 }); a.p(re(3, 6, 15, 8), 'gold', { dark: 0 });
    for (const x of [2, 7, 12]) { a.p(re(x, 1, x + 4, 5), 'teal', { dark: 1 }); }
    a.f(re(5, 11, 13, 13), 'b'); a.t(6, 11, 'Q..Q..Q');
  },
  found: (a) => { // a pocket, and all kinds of things in it
    a.p(po([6, 8], [3.6, 2.4], [6, 1.4], [8, 7]), 'metal', { dark: 0 }); a.p(el(10, 4.4, 2.2, 2.2), 'gold', { dark: 1 }); a.p(po([12, 8], [13, 1.6], [15.6, 3], [14.6, 8]), 'red', { dark: 1 });
    a.p(po([2, 8], [16, 8], [15.4, 14], [9, 17], [2.6, 14]), 'teal', { dark: 1 }); a.f(re(2, 10, 16, 11), 'q'); for (const x of [3, 6, 9, 12]) a.f(re(x, 12, x + 1, 13), 'u');
  },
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
